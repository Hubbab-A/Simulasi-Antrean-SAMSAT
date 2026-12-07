import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject, type ReactElement } from 'react';
import * as THREE from 'three';
import {
  assetManager,
  createPerson,
  createProceduralNeutralPerson,
  type AnimationRole,
  type MaterialRole,
  type MaterialTextureSet,
  type PersonInstance,
} from '../assets';
import type { LiveSimStats } from '../sim';
import type { SceneActorStore } from './actorStore';
import {
  MAX_COUNTERS_PER_ZONE,
  ROOM_DEPTH,
  ZONE_CENTERS,
  ZONE_LABELS,
  ZONE_WIDTH,
  getCounterPosition,
} from './layout';
import {
  BackOfficeProps,
  CeilingAndLights,
  HallDecorations,
  KioskAndWaitingHall,
  QueueStanchionsAndStrips,
} from './SamsatInteriorProps';
import { FootGroundDebugMarker } from './FootGroundDebugMarker';
import { ModelSlot, PersonSlot } from './SceneAssetPrimitives';
import {
  BUILDING_WALL_SEGMENTS,
  SITE_CONFIG,
  getGroundHeightAt,
  type DoorSpec,
  type WindowOpeningSpec,
} from './siteConfig';
import {
  createBottleneckBadgeTexture,
  createCounterBadgeTexture,
  createGenericEmblemTexture,
  createPorchSignboardTexture,
  createProceduralSurfaceTexture,
  createSignTexture,
  createStonePanelTexture,
  createZoneSignTexture,
  drawPeakUtilCanvas,
  drawQueueScreenCanvas,
} from './textures';

function usePbrOrFallbackSet(
  role: MaterialRole,
  repeatX: number,
  repeatY: number,
  assetRevision: number,
  maxAnisotropy: number,
): {
  map: THREE.Texture;
  normalMap: THREE.Texture | null;
  roughnessMap: THREE.Texture | null;
  isProceduralFallback: boolean;
} {
  const fallbackTex = useMemo(
    () => createProceduralSurfaceTexture(role, repeatX, repeatY, maxAnisotropy),
    [role, repeatX, repeatY, maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      fallbackTex.dispose();
    };
  }, [fallbackTex]);

  const pbrSet: MaterialTextureSet | null = useMemo(() => {
    void assetRevision;
    const set = assetManager.getMaterialSet(role);
    if (!set) return null;
    for (const tex of [set.map, set.normalMap, set.roughnessMap, set.aoMap]) {
      if (tex) {
        tex.repeat.set(repeatX, repeatY);
        tex.needsUpdate = true;
      }
    }
    return set;
  }, [role, repeatX, repeatY, assetRevision]);

  return {
    map: pbrSet?.map ?? fallbackTex,
    normalMap: pbrSet?.normalMap ?? null,
    roughnessMap: pbrSet?.roughnessMap ?? null,
    isProceduralFallback: !pbrSet?.map,
  };
}

/**
 * Pintu kaca ganda berbingkai hitam otomatis (MASUK x=-4.8, KELUAR x=+4.8 di z=12.88).
 */
function SlidingGlassDoor({
  door,
  actorStore,
  signTexture,
}: {
  door: DoorSpec;
  actorStore: SceneActorStore;
  signTexture: THREE.CanvasTexture;
}) {
  const leftLeafRef = useRef<THREE.Group>(null);
  const rightLeafRef = useRef<THREE.Group>(null);
  const openRatioRef = useRef(0);

  const leafW = door.width / 2 + 0.04;
  const slideOffset = door.width * 0.46;
  const radiusSq = door.autoOpenRadius * door.autoOpenRadius;

  useFrame(({ camera }, delta) => {
    let shouldOpen = false;

    const camDx = camera.position.x - door.x;
    const camDz = camera.position.z - door.z;
    if (camDx * camDx + camDz * camDz <= radiusSq && camera.position.y <= 3.5) {
      shouldOpen = true;
    }

    if (!shouldOpen && actorStore.guardPos) {
      const gdx = actorStore.guardPos.x - door.x;
      const gdz = actorStore.guardPos.z - door.z;
      if (gdx * gdx + gdz * gdz <= radiusSq) {
        shouldOpen = true;
      }
    }

    if (!shouldOpen) {
      for (const actor of actorStore.actors.values()) {
        const dx = actor.x - door.x;
        const dz = actor.z - door.z;
        if (dx * dx + dz * dz <= radiusSq) {
          shouldOpen = true;
          break;
        }
      }
    }

    const dt = Math.min(delta, 0.1);
    const target = shouldOpen ? 1 : 0;
    openRatioRef.current = THREE.MathUtils.damp(openRatioRef.current, target, 7.5, dt);

    if (leftLeafRef.current) {
      leftLeafRef.current.position.x = -door.width / 4 - openRatioRef.current * slideOffset;
    }
    if (rightLeafRef.current) {
      rightLeafRef.current.position.x = door.width / 4 + openRatioRef.current * slideOffset;
    }
  });

  return (
    <group position={[door.x, 0, door.z]}>
      {/* Kusen hitam aluminium bukaan pintu */}
      <mesh position={[-door.width / 2 - 0.04, door.height / 2, 0]} castShadow>
        <boxGeometry args={[0.08, door.height, 0.28]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh position={[door.width / 2 + 0.04, door.height / 2, 0]} castShadow>
        <boxGeometry args={[0.08, door.height, 0.28]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      {/* Rel & sensor gerak pintu */}
      <mesh position={[0, door.height + 0.06, 0]} castShadow>
        <boxGeometry args={[door.width + 0.35, 0.12, 0.32]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, door.height + 0.07, 0.18]}>
        <boxGeometry args={[0.28, 0.06, 0.04]} />
        <meshStandardMaterial color="#0f172a" emissive="#22c55e" emissiveIntensity={0.45} />
      </mesh>

      {/* Papan penanda MASUK / KELUAR tepat di atas bingkai pintu */}
      <mesh position={[0, door.height + 0.38, 0.16]}>
        <planeGeometry args={[1.45, 0.4]} />
        <meshStandardMaterial map={signTexture} roughness={0.45} />
      </mesh>

      {/* Daun pintu kaca kiri */}
      <group ref={leftLeafRef} position={[-door.width / 4, 0, -0.02]}>
        <mesh position={[0, door.height / 2, 0]}>
          <boxGeometry args={[leafW - 0.08, door.height - 0.12, 0.04]} />
          <meshStandardMaterial
            color={SITE_CONFIG.colors.glassTint}
            transparent
            opacity={0.42}
            roughness={0.08}
            metalness={0.2}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[-leafW / 2 + 0.03, door.height / 2, 0]}>
          <boxGeometry args={[0.06, door.height, 0.06]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[leafW / 2 - 0.03, door.height / 2, 0]}>
          <boxGeometry args={[0.06, door.height, 0.06]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, door.height - 0.04, 0]}>
          <boxGeometry args={[leafW, 0.08, 0.06]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.05, 0]}>
          <boxGeometry args={[leafW, 0.06, 0.065]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.45} />
        </mesh>
      </group>

      {/* Daun pintu kaca kanan */}
      <group ref={rightLeafRef} position={[door.width / 4, 0, 0.02]}>
        <mesh position={[0, door.height / 2, 0]}>
          <boxGeometry args={[leafW - 0.08, door.height - 0.12, 0.04]} />
          <meshStandardMaterial
            color={SITE_CONFIG.colors.glassTint}
            transparent
            opacity={0.42}
            roughness={0.08}
            metalness={0.2}
            depthWrite={false}
          />
        </mesh>
        <mesh position={[-leafW / 2 + 0.03, door.height / 2, 0]}>
          <boxGeometry args={[0.06, door.height, 0.06]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[leafW / 2 - 0.03, door.height / 2, 0]}>
          <boxGeometry args={[0.06, door.height, 0.06]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, door.height - 0.04, 0]}>
          <boxGeometry args={[leafW, 0.08, 0.06]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.05, 0]}>
          <boxGeometry args={[leafW, 0.06, 0.065]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.45} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Pintu kaca ganda cadangan di tengah tonjolan (x=0, z=12.88) yang selalu tertutup.
 */
function ClosedCenterGlassDoor({
  x,
  z,
  width,
  height,
}: {
  x: number;
  z: number;
  width: number;
  height: number;
}) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[width - 0.08, height - 0.08, 0.045]} />
        <meshStandardMaterial
          color={SITE_CONFIG.colors.glassTint}
          transparent
          opacity={0.52}
          roughness={0.08}
          metalness={0.25}
        />
      </mesh>
      {/* Kusen hitam sekeliling & tiang tengah + gagang */}
      {[-width / 2 + 0.04, 0, width / 2 - 0.04].map((mx, i) => (
        <mesh key={i} position={[mx, height / 2, 0]} castShadow>
          <boxGeometry args={[0.08, height, 0.2]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
        </mesh>
      ))}
      <mesh position={[0, height - 0.04, 0]}>
        <boxGeometry args={[width, 0.08, 0.2]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[width, 0.08, 0.2]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      {[-0.14, 0.14].map((hx, i) => (
        <mesh key={i} position={[hx, 1.08, 0.08]}>
          <boxGeometry args={[0.04, 0.42, 0.08]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.22} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Jendela kaca berbingkai aluminium hitam dengan pilihan 2/4 kaca, kanopi kecil merah, & tirai tertutup.
 */
function GlazedWindow({
  x,
  yBottom,
  z,
  width,
  height,
  panes = 2,
  rotY = 0,
  hasSmallRedCanopy = false,
  hasClosedBlinds = false,
}: {
  x: number;
  yBottom: number;
  z: number;
  width: number;
  height: number;
  panes?: number;
  rotY?: number;
  hasSmallRedCanopy?: boolean;
  hasClosedBlinds?: boolean;
}) {
  const cy = yBottom + height / 2;
  const mullionXs: number[] = [];
  if (panes > 1) {
    for (let i = 1; i < panes; i++) {
      mullionXs.push(-width / 2 + (i / panes) * width);
    }
  }

  return (
    <group position={[x, cy, z]} rotation={[0, rotY, 0]}>
      {/* Kaca abu-biru gelap berpantulan lembut */}
      <mesh>
        <boxGeometry args={[width - 0.08, height - 0.08, 0.04]} />
        <meshStandardMaterial
          color={SITE_CONFIG.colors.glassTint}
          transparent
          opacity={hasClosedBlinds ? 0.62 : 0.48}
          roughness={0.07}
          metalness={0.28}
          depthWrite={!hasClosedBlinds}
        />
      </mesh>

      {/* Tirai/gorden tertutup tembus cahaya di sisi dalam (untuk sayap kanan) */}
      {hasClosedBlinds && (
        <mesh position={[0, 0, -0.05]}>
          <boxGeometry args={[width - 0.14, height - 0.14, 0.02]} />
          <meshStandardMaterial color="#e2e8f0" transparent opacity={0.88} roughness={0.78} />
        </mesh>
      )}

      {/* Kusen hitam */}
      <mesh position={[0, height / 2 - 0.035, 0]}>
        <boxGeometry args={[width, 0.07, 0.18]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh position={[0, -height / 2 + 0.035, 0]}>
        <boxGeometry args={[width, 0.07, 0.2]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh position={[-width / 2 + 0.035, 0, 0]}>
        <boxGeometry args={[0.07, height, 0.18]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>
      <mesh position={[width / 2 - 0.035, 0, 0]}>
        <boxGeometry args={[0.07, height, 0.18]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
      </mesh>

      {/* Tiang pembagi mullion */}
      {mullionXs.map((mx, i) => (
        <mesh key={i} position={[mx, 0, 0]}>
          <boxGeometry args={[0.055, height - 0.08, 0.14]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.55} roughness={0.38} />
        </mesh>
      ))}

      {/* Kanopi kecil merah (0.8 m) di atas jendela lantai 1 */}
      {hasSmallRedCanopy && (
        <group position={[0, height / 2 + 0.1, 0.44]}>
          <mesh rotation={[0.14, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[width + 0.3, 0.07, 0.85]} />
            <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.48} metalness={0.25} />
          </mesh>
          {[-width * 0.42, width * 0.42].map((bx, bi) => (
            <mesh key={bi} position={[bx, 0.18, -0.05]} rotation={[-0.65, 0, 0]} castShadow>
              <cylinderGeometry args={[0.014, 0.014, 0.65, 8]} />
              <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.65} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

/**
 * Unit AC luar & kamera CCTV.
 */
function OutdoorAcUnit({
  position,
  rotY = 0,
}: {
  position: [number, number, number];
  rotY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh castShadow>
        <boxGeometry args={[0.88, 0.62, 0.34]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[-0.14, 0, 0.175]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.22, 0.22, 0.03, 16]} />
        <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.5} />
      </mesh>
      <mesh position={[-0.32, -0.38, -0.05]}>
        <boxGeometry args={[0.06, 0.18, 0.36]} />
        <meshStandardMaterial color="#64748b" metalness={0.6} />
      </mesh>
      <mesh position={[0.32, -0.38, -0.05]}>
        <boxGeometry args={[0.06, 0.18, 0.36]} />
        <meshStandardMaterial color="#64748b" metalness={0.6} />
      </mesh>
    </group>
  );
}

function CctvCamera({
  position,
  rotY = 0,
}: {
  position: [number, number, number];
  rotY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0, -0.1]}>
        <boxGeometry args={[0.06, 0.06, 0.22]} />
        <meshStandardMaterial color="#475569" metalness={0.5} />
      </mesh>
      <mesh position={[0, -0.04, 0.08]} rotation={[0.45, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.06, 0.2, 10]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </mesh>
      <mesh position={[0, -0.09, 0.15]} rotation={[0.45, 0, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.03, 10]} />
        <meshStandardMaterial color="#0f172a" roughness={0.2} />
      </mesh>
    </group>
  );
}

/**
 * Atap perisai (hip) blok utama pada y = 8.5 dengan kemiringan ~22 derajat,
 * overhang 1.0 m, genteng merah-bata (#B4533A), lisplang, nok, dan talang.
 * Terletak dalam group terpisah agar dapat disembunyikan pada mode "Potong atap".
 */
function PitchedTileRoof({
  roofMap,
  roofNormal,
  roofRoughness,
}: {
  roofMap: THREE.Texture;
  roofNormal: THREE.Texture | null;
  roofRoughness: THREE.Texture | null;
}) {
  const { building } = SITE_CONFIG;
  const roofBaseY = building.wallHeight; // y = 8.5
  const peakH = building.roofPeakExtraHeight; // ~5.85 m -> ~22 deg
  const minX = building.minX - building.roofOverhang; // -15.5
  const maxX = building.maxX + building.roofOverhang; // +15.5
  const minZ = building.minZ - building.roofOverhang; // -17.5
  const maxZ = building.maxZ + building.roofOverhang; // +11.5
  const ridgeHalfX = building.roofRidgeHalfX; // 5.5
  const ridgeZ = (minZ + maxZ) / 2; // -3.0

  const hipGeometry = useMemo(() => {
    const ridgeY = peakH;
    const positions = new Float32Array([
      // Sisi depan (+Z)
      minX, 0, maxZ, maxX, 0, maxZ, ridgeHalfX, ridgeY, ridgeZ,
      minX, 0, maxZ, ridgeHalfX, ridgeY, ridgeZ, -ridgeHalfX, ridgeY, ridgeZ,
      // Sisi belakang (-Z)
      maxX, 0, minZ, minX, 0, minZ, -ridgeHalfX, ridgeY, ridgeZ,
      maxX, 0, minZ, -ridgeHalfX, ridgeY, ridgeZ, ridgeHalfX, ridgeY, ridgeZ,
      // Sisi barat (-X)
      minX, 0, minZ, minX, 0, maxZ, -ridgeHalfX, ridgeY, ridgeZ,
      // Sisi timur (+X)
      maxX, 0, maxZ, maxX, 0, minZ, ridgeHalfX, ridgeY, ridgeZ,
    ]);
    const uvs = new Float32Array([
      0, 0, 1, 0, 0.72, 1,
      0, 0, 0.72, 1, 0.28, 1,
      0, 0, 1, 0, 0.28, 1,
      0, 0, 0.28, 1, 0.72, 1,
      0, 0, 1, 0, 0.5, 1,
      0, 0, 1, 0, 0.5, 1,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }, [minX, maxX, minZ, maxZ, peakH, ridgeHalfX, ridgeZ]);

  useEffect(() => () => hipGeometry.dispose(), [hipGeometry]);

  const spanW = maxX - minX;
  const spanD = maxZ - minZ;

  return (
    <group position={[0, roofBaseY, 0]}>
      {/* Lisplang & ring balok tepi atap */}
      <mesh position={[0, -0.06, maxZ]} castShadow>
        <boxGeometry args={[spanW, 0.22, 0.08]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.65} />
      </mesh>
      <mesh position={[0, -0.06, minZ]} castShadow>
        <boxGeometry args={[spanW, 0.22, 0.08]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.65} />
      </mesh>
      <mesh position={[minX, -0.06, ridgeZ]} castShadow>
        <boxGeometry args={[0.08, 0.22, spanD]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.65} />
      </mesh>
      <mesh position={[maxX, -0.06, ridgeZ]} castShadow>
        <boxGeometry args={[0.08, 0.22, spanD]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.65} />
      </mesh>

      {/* Bidang genteng perisai utama */}
      <mesh geometry={hipGeometry} castShadow receiveShadow>
        <meshStandardMaterial
          map={roofMap}
          normalMap={roofNormal}
          roughnessMap={roofRoughness}
          color="#ffffff"
          roughness={0.72}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Plafon tutup bawah overhang atap */}
      <mesh position={[0, -0.04, ridgeZ]}>
        <boxGeometry args={[spanW - 0.12, 0.06, spanD - 0.12]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
      </mesh>

      {/* Nok genteng bubungan utama sejajar fasad */}
      <mesh position={[0, peakH + 0.06, ridgeZ]} castShadow>
        <boxGeometry args={[ridgeHalfX * 2 + 0.35, 0.22, 0.32]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.roofRidge} roughness={0.65} />
      </mesh>

      {/* Talang hujan keliling */}
      <mesh position={[0, -0.14, maxZ + 0.06]} castShadow>
        <boxGeometry args={[spanW + 0.1, 0.1, 0.14]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.gutter} metalness={0.4} roughness={0.45} />
      </mesh>
      <mesh position={[0, -0.14, minZ - 0.06]} castShadow>
        <boxGeometry args={[spanW + 0.1, 0.1, 0.14]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.gutter} metalness={0.4} roughness={0.45} />
      </mesh>
      <mesh position={[minX - 0.06, -0.14, ridgeZ]} castShadow>
        <boxGeometry args={[0.14, 0.1, spanD + 0.1]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.gutter} metalness={0.4} roughness={0.45} />
      </mesh>
      <mesh position={[maxX + 0.06, -0.14, ridgeZ]} castShadow>
        <boxGeometry args={[0.14, 0.1, spanD + 0.1]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.gutter} metalness={0.4} roughness={0.45} />
      </mesh>

      {/* Pipa talang vertikal di 4 sudut luar blok utama */}
      {[
        [building.minX - 0.1, building.maxZ - 0.1],
        [building.maxX + 0.1, building.maxZ - 0.1],
        [building.minX - 0.1, building.minZ + 0.1],
        [building.maxX + 0.1, building.minZ + 0.1],
      ].map(([px, pz], idx) => (
        <mesh key={idx} position={[px, -roofBaseY / 2, pz]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, roofBaseY, 10]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.gutter} metalness={0.45} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Interior Lantai 2 (y = 4.9..8.5): pelat lantai, sekat ruangan, koridor tengah,
 * serta deretan meja kerja, kursi, monitor, dan lemari arsip yang terlihat saat mode "Potong atap".
 */
function FloorTwoOfficeInterior({ floorMap }: { floorMap: THREE.Texture }) {
  const { building } = SITE_CONFIG;
  const floorY = building.floor2FloorY; // 4.9
  const slabH = building.slabThickness; // 0.4 -> 4.5..4.9
  const wallH = 2.9;

  const desks = [
    { x: -10.5, z: -12.5, rotY: 0 },
    { x: -7.5, z: -12.5, rotY: 0 },
    { x: -10.5, z: -9.5, rotY: Math.PI },
    { x: -7.5, z: -9.5, rotY: Math.PI },
    { x: -1.5, z: -12.5, rotY: 0 },
    { x: 1.5, z: -12.5, rotY: 0 },
    { x: -1.5, z: -9.5, rotY: Math.PI },
    { x: 1.5, z: -9.5, rotY: Math.PI },
    { x: 7.5, z: -12.5, rotY: 0 },
    { x: 10.5, z: -12.5, rotY: 0 },
    { x: 7.5, z: -9.5, rotY: Math.PI },
    { x: 10.5, z: -9.5, rotY: Math.PI },
    // Baris meja staf sisi depan koridor Lantai 2 (z = 2..7)
    { x: -10.0, z: 3.5, rotY: 0 },
    { x: -7.2, z: 3.5, rotY: 0 },
    { x: -10.0, z: 6.4, rotY: Math.PI },
    { x: -7.2, z: 6.4, rotY: Math.PI },
    { x: 7.2, z: 3.5, rotY: 0 },
    { x: 10.0, z: 3.5, rotY: 0 },
    { x: 7.2, z: 6.4, rotY: Math.PI },
    { x: 10.0, z: 6.4, rotY: Math.PI },
  ];

  return (
    <group>
      {/* Pelat lantai beton Lantai 2 (y = 4.5..4.9) */}
      <mesh position={[0, floorY - slabH / 2, (building.minZ + building.maxZ) / 2]} receiveShadow>
        <boxGeometry args={[building.maxX - building.minX - 0.1, slabH, building.maxZ - building.minZ - 0.1]} />
        <meshStandardMaterial map={floorMap} color="#e2e8f0" roughness={0.45} />
      </mesh>

      {/* Sekat-sekat ruangan Lantai 2 */}
      {/* Sekat koridor panjang E-W dengan bukaan pintu ke ruang kerja */}
      {[
        { x: -9.8, z: -3.2, w: 8.6, d: 0.16 },
        { x: 0, z: -3.2, w: 6.4, d: 0.16 },
        { x: 9.8, z: -3.2, w: 8.6, d: 0.16 },
        { x: -9.8, z: 0.8, w: 8.6, d: 0.16 },
        { x: 9.8, z: 0.8, w: 8.6, d: 0.16 },
        // Sekat antar divisi (utara & selatan koridor)
        { x: -4.5, z: -9.7, w: 0.16, d: 12.8 },
        { x: 4.5, z: -9.7, w: 0.16, d: 12.8 },
        { x: -4.5, z: 5.5, w: 0.16, d: 9.2 },
        { x: 4.5, z: 5.5, w: 0.16, d: 9.2 },
      ].map((p, idx) => (
        <mesh key={`f2-part-${idx}`} position={[p.x, floorY + wallH / 2, p.z]} castShadow receiveShadow>
          <boxGeometry args={[p.w, wallH, p.d]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.78} />
        </mesh>
      ))}

      {/* Meja rapat panjang di aula tengah Lantai 2 (x = 0, z = 5.2) */}
      <group position={[0, floorY, 5.2]}>
        <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.4, 0.76, 4.6]} />
          <meshStandardMaterial color="#78350f" roughness={0.48} />
        </mesh>
        {[-1.5, -0.5, 0.5, 1.5].map((cz, ci) => (
          <group key={ci}>
            <mesh position={[-1.5, 0.45, cz]} castShadow>
              <boxGeometry args={[0.45, 0.85, 0.45]} />
              <meshStandardMaterial color="#1e293b" roughness={0.6} />
            </mesh>
            <mesh position={[1.5, 0.45, cz]} castShadow>
              <boxGeometry args={[0.45, 0.85, 0.45]} />
              <meshStandardMaterial color="#1e293b" roughness={0.6} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Deretan meja kerja, kursi & monitor di Lantai 2 */}
      {desks.map((d, idx) => (
        <group key={`f2-desk-${idx}`} position={[d.x, floorY, d.z]} rotation={[0, d.rotY, 0]}>
          <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.45, 0.05, 0.72]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.55} />
          </mesh>
          <mesh position={[-0.64, 0.37, 0]} castShadow>
            <boxGeometry args={[0.06, 0.74, 0.64]} />
            <meshStandardMaterial color="#475569" roughness={0.5} />
          </mesh>
          <mesh position={[0.64, 0.37, 0]} castShadow>
            <boxGeometry args={[0.06, 0.74, 0.64]} />
            <meshStandardMaterial color="#475569" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.96, -0.14]} castShadow>
            <boxGeometry args={[0.52, 0.32, 0.04]} />
            <meshStandardMaterial color="#0f172a" emissive="#0284c7" emissiveIntensity={0.35} />
          </mesh>
          <mesh position={[0, 0.44, 0.55]} castShadow>
            <boxGeometry args={[0.46, 0.08, 0.46]} />
            <meshStandardMaterial color="#1e293b" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.72, 0.74]} castShadow>
            <boxGeometry args={[0.44, 0.48, 0.06]} />
            <meshStandardMaterial color="#0f172a" roughness={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Sayap kanan satu lantai (x = 14.5..34.0, z = -6.0..10.5, tinggi 4.2 m),
 * non-masuki, beratap datar berparapet dengan pita merah & 6 jendela depan bertirai tertutup.
 */
function RightWingSection({
  wallTex,
}: {
  wallTex: { map: THREE.Texture; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null };
}) {
  const { rightWing, colors } = SITE_CONFIG;
  const w = rightWing.maxX - rightWing.minX; // 19.5
  const d = rightWing.maxZ - rightWing.minZ; // 16.5
  const cx = (rightWing.minX + rightWing.maxX) / 2; // 24.25
  const cz = (rightWing.minZ + rightWing.maxZ) / 2; // 2.25
  const h = rightWing.height; // 4.2
  const t = 0.3;

  // Segmen fasad depan sayap kanan dengan 6 lubang jendela
  const sortedWinXs = [...rightWing.windowXs].sort((a, b) => a - b);
  const frontZ = rightWing.maxZ - t / 2;

  return (
    <group>
      {/* Plat pondasi sayap kanan */}
      <mesh position={[cx, -0.16, cz]} receiveShadow>
        <boxGeometry args={[w, 0.32, d]} />
        <meshStandardMaterial color="#d6d3cb" roughness={0.88} />
      </mesh>

      {/* Dinding belakang & sisi timur sayap kanan */}
      <mesh position={[cx, (h - 0.3) / 2, rightWing.minZ + t / 2]} castShadow receiveShadow>
        <boxGeometry args={[w, h + 0.3, t]} />
        <meshStandardMaterial
          map={wallTex.map}
          normalMap={wallTex.normalMap}
          roughnessMap={wallTex.roughnessMap}
          color={colors.wallMain}
          roughness={0.82}
        />
      </mesh>
      <mesh position={[rightWing.maxX - t / 2, (h - 0.3) / 2, cz]} castShadow receiveShadow>
        <boxGeometry args={[t, h + 0.3, d]} />
        <meshStandardMaterial
          map={wallTex.map}
          normalMap={wallTex.normalMap}
          roughnessMap={wallTex.roughnessMap}
          color={colors.wallMain}
          roughness={0.82}
        />
      </mesh>

      {/* Fasad depan sayap kanan berlubang 6 jendela */}
      {(() => {
        const elems: ReactElement[] = [];
        let cursor: number = rightWing.minX;
        sortedWinXs.forEach((wx, wi) => {
          const wMin = wx - rightWing.windowWidth / 2;
          const wMax = wx + rightWing.windowWidth / 2;
          if (wMin > cursor + 0.02) {
            elems.push(
              <mesh
                key={`rw-pier-${wi}`}
                position={[(cursor + wMin) / 2, (h - 0.3) / 2, frontZ]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[wMin - cursor, h + 0.3, t]} />
                <meshStandardMaterial
                  map={wallTex.map}
                  normalMap={wallTex.normalMap}
                  color={colors.wallMain}
                  roughness={0.82}
                />
              </mesh>,
            );
          }
          elems.push(
            <mesh
              key={`rw-sill-${wi}`}
              position={[wx, (-0.3 + rightWing.windowSillY) / 2, frontZ]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[rightWing.windowWidth, rightWing.windowSillY + 0.3, t]} />
              <meshStandardMaterial map={wallTex.map} color={colors.wallMain} roughness={0.82} />
            </mesh>,
            <mesh
              key={`rw-hdr-${wi}`}
              position={[
                wx,
                (rightWing.windowSillY + rightWing.windowHeight + h) / 2,
                frontZ,
              ]}
              castShadow
              receiveShadow
            >
              <boxGeometry
                args={[
                  rightWing.windowWidth,
                  h - (rightWing.windowSillY + rightWing.windowHeight),
                  t,
                ]}
              />
              <meshStandardMaterial map={wallTex.map} color={colors.wallMain} roughness={0.82} />
            </mesh>,
          );
          cursor = wMax;
        });
        if (rightWing.maxX > cursor + 0.02) {
          elems.push(
            <mesh
              key="rw-pier-end"
              position={[(cursor + rightWing.maxX) / 2, (h - 0.3) / 2, frontZ]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[rightWing.maxX - cursor, h + 0.3, t]} />
              <meshStandardMaterial map={wallTex.map} color={colors.wallMain} roughness={0.82} />
            </mesh>,
          );
        }
        return elems;
      })()}

      {/* 6 Jendela depan sayap kanan dengan tirai tertutup tembus cahaya */}
      {sortedWinXs.map((wx, idx) => (
        <GlazedWindow
          key={`rw-win-${idx}`}
          x={wx}
          yBottom={rightWing.windowSillY}
          z={frontZ}
          width={rightWing.windowWidth}
          height={rightWing.windowHeight}
          panes={2}
          hasClosedBlinds
        />
      ))}

      {/* 2 Jendela sisi timur sayap kanan */}
      {[-1.5, 5.5].map((wz, idx) => (
        <GlazedWindow
          key={`rw-e-win-${idx}`}
          x={rightWing.maxX - t / 2}
          yBottom={1.0}
          z={wz}
          width={2.6}
          height={2.0}
          panes={2}
          rotY={Math.PI / 2}
          hasClosedBlinds
        />
      ))}

      {/* Plint gelap 0.6 m & pilaster sayap kanan */}
      <mesh position={[cx, 0.0, rightWing.maxZ + 0.025]}>
        <boxGeometry args={[w + 0.05, 0.6, 0.06]} />
        <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.85} />
      </mesh>
      <mesh position={[rightWing.maxX + 0.025, 0.0, cz]}>
        <boxGeometry args={[0.06, 0.6, d + 0.05]} />
        <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.85} />
      </mesh>
      <mesh position={[cx, 0.0, rightWing.minZ - 0.025]}>
        <boxGeometry args={[w + 0.05, 0.6, 0.06]} />
        <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.85} />
      </mesh>
      {[14.8, 21.2, 27.6, 33.85].map((px, idx) => (
        <mesh key={`rw-pil-${idx}`} position={[px, (h - 0.3) / 2, rightWing.maxZ + 0.02]}>
          <boxGeometry args={[0.28, h + 0.3, 0.07]} />
          <meshStandardMaterial color={colors.pilaster} roughness={0.78} />
        </mesh>
      ))}

      {/* Atap datar berparapet + pita merah di tepi atas sayap kanan */}
      <mesh position={[cx, h - 0.08, cz]} castShadow receiveShadow>
        <boxGeometry args={[w, 0.18, d]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
      </mesh>
      {/* Parapet 4 sisi & lis merah */}
      <mesh position={[cx, h + rightWing.parapetHeight / 2, rightWing.maxZ - 0.12]} castShadow>
        <boxGeometry args={[w + 0.08, rightWing.parapetHeight, 0.24]} />
        <meshStandardMaterial color={colors.wallMain} roughness={0.78} />
      </mesh>
      <mesh position={[cx, h + rightWing.parapetHeight / 2, rightWing.minZ + 0.12]} castShadow>
        <boxGeometry args={[w + 0.08, rightWing.parapetHeight, 0.24]} />
        <meshStandardMaterial color={colors.wallMain} roughness={0.78} />
      </mesh>
      <mesh position={[rightWing.maxX - 0.12, h + rightWing.parapetHeight / 2, cz]} castShadow>
        <boxGeometry args={[0.24, rightWing.parapetHeight, d]} />
        <meshStandardMaterial color={colors.wallMain} roughness={0.78} />
      </mesh>
      {/* Pita merah mengelilingi parapet sayap kanan */}
      <mesh position={[cx, h + 0.22, rightWing.maxZ + 0.04]}>
        <boxGeometry args={[w + 0.16, 0.25, 0.08]} />
        <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
      </mesh>
      <mesh position={[rightWing.maxX + 0.04, h + 0.22, cz]}>
        <boxGeometry args={[0.08, 0.25, d + 0.12]} />
        <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
      </mesh>
      <mesh position={[cx, h + 0.22, rightWing.minZ - 0.04]}>
        <boxGeometry args={[w + 0.16, 0.25, 0.08]} />
        <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
      </mesh>
    </group>
  );
}

interface CounterWindowProps {
  stageIdx: number;
  counterIdx: number;
  x: number;
  z: number;
  isOpen: boolean;
  isBusy: boolean;
  assetRevision: number;
  maxAnisotropy: number;
  showFootLines: boolean;
}

function CounterWindow({
  stageIdx,
  counterIdx,
  x,
  z,
  isOpen,
  isBusy,
  assetRevision,
  maxAnisotropy,
  showFootLines,
}: CounterWindowProps) {
  const blindRef = useRef<THREE.Mesh>(null);
  const blindRatioRef = useRef(isOpen ? 0 : 1);

  const code = `T${stageIdx + 1}-0${counterIdx + 1}`;
  const badgeTex = useMemo(
    () => createCounterBadgeTexture(code, isOpen, maxAnisotropy),
    [code, isOpen, maxAnisotropy],
  );
  useEffect(() => () => badgeTex.dispose(), [badgeTex]);

  useFrame((_, delta) => {
    const blind = blindRef.current;
    if (!blind) return;
    const target = isOpen ? 0 : 1;
    blindRatioRef.current = THREE.MathUtils.damp(
      blindRatioRef.current,
      target,
      7.0,
      Math.min(delta, 0.1),
    );
    const scaleY = 0.05 + 0.95 * blindRatioRef.current;
    blind.scale.y = scaleY;
    blind.position.y = 2.02 - (1.0 * scaleY) / 2;
  });

  const seed = stageIdx * 10 + counterIdx + 1;

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.01, 0.06]} castShadow receiveShadow>
        <boxGeometry args={[1.38, 0.06, 0.56]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.22} metalness={0.08} />
      </mesh>

      {[-0.66, 0.66].map((mx, mi) => (
        <mesh key={mi} position={[mx, 1.72, 0]} castShadow>
          <boxGeometry args={[0.075, 1.44, 0.14]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.aluminumFrame} metalness={0.6} roughness={0.35} />
        </mesh>
      ))}

      <mesh position={[0, 2.24, 0]} castShadow>
        <boxGeometry args={[1.38, 0.41, 0.16]} />
        <meshStandardMaterial color="#0f2942" roughness={0.45} />
      </mesh>
      <mesh position={[-0.1, 2.24, 0.09]}>
        <planeGeometry args={[0.66, 0.28]} />
        <meshStandardMaterial
          map={badgeTex}
          emissive="#ffffff"
          emissiveMap={badgeTex}
          emissiveIntensity={0.4}
          roughness={0.4}
        />
      </mesh>
      <mesh position={[0.38, 2.24, 0.095]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial
          color={isOpen ? '#22c55e' : '#334155'}
          emissive={isOpen ? '#16a34a' : '#000000'}
          emissiveIntensity={isOpen ? (isBusy ? 1.4 : 0.85) : 0}
        />
      </mesh>

      <mesh position={[0, 1.64, 0]}>
        <boxGeometry args={[1.24, 0.8, 0.025]} />
        <meshStandardMaterial
          color="#bae6fd"
          transparent
          opacity={0.32}
          roughness={0.08}
          metalness={0.15}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 1.56, 0.018]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.065, 0.012, 8, 16]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.25} />
      </mesh>
      <mesh position={[0, 1.045, 0.05]}>
        <boxGeometry args={[0.48, 0.015, 0.34]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.65} roughness={0.25} />
      </mesh>

      <mesh position={[0, 2.02, -0.055]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.04, 0.04, 1.24, 10]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.4} />
      </mesh>
      <mesh ref={blindRef} position={[0, 1.52, -0.055]}>
        <boxGeometry args={[1.22, 1.0, 0.016]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.75} />
      </mesh>

      <group position={[0, 0, -0.58]}>
        <ModelSlot
          role="prop:desk"
          seed={seed}
          assetRevision={assetRevision}
          fallback={
            <group>
              <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.22, 0.045, 0.58]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
              </mesh>
              {[-0.56, 0.56].map((lx, li) => (
                <mesh key={li} position={[lx, 0.37, 0]} castShadow>
                  <boxGeometry args={[0.045, 0.74, 0.52]} />
                  <meshStandardMaterial color="#475569" roughness={0.5} />
                </mesh>
              ))}
            </group>
          }
        />

        <ModelSlot
          role="prop:monitor"
          seed={seed}
          assetRevision={assetRevision}
          position={[-0.24, 0.765, 0.08]}
          rotation={[0, Math.PI, 0]}
          fallback={
            <group>
              <mesh position={[0, 0.2, 0]} castShadow>
                <boxGeometry args={[0.42, 0.26, 0.03]} />
                <meshStandardMaterial
                  color={isOpen ? (isBusy ? '#0ea5e9' : '#0f172a') : '#1e293b'}
                  emissive={isOpen ? (isBusy ? '#0284c7' : '#0f172a') : '#000000'}
                  emissiveIntensity={isOpen ? 0.55 : 0}
                />
              </mesh>
              <mesh position={[0, 0.05, 0]}>
                <cylinderGeometry args={[0.025, 0.045, 0.1, 8]} />
                <meshStandardMaterial color="#334155" />
              </mesh>
            </group>
          }
        />
        <mesh position={[-0.24, 0.775, -0.1]}>
          <boxGeometry args={[0.32, 0.015, 0.11]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
        <mesh position={[0.36, 0.83, 0.08]} castShadow>
          <boxGeometry args={[0.18, 0.13, 0.2]} />
          <meshStandardMaterial color="#334155" roughness={0.45} />
        </mesh>
        <mesh position={[0.12, 0.79, 0.08]}>
          <boxGeometry args={[0.2, 0.05, 0.26]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.85} />
        </mesh>
        <mesh position={[0.12, 0.825, 0.08]} rotation={[0, 0.12, 0]}>
          <boxGeometry args={[0.19, 0.02, 0.25]} />
          <meshStandardMaterial color="#fde047" roughness={0.75} />
        </mesh>
        <mesh position={[0.15, 0.775, -0.14]}>
          <boxGeometry args={[0.08, 0.02, 0.06]} />
          <meshStandardMaterial color="#1d4ed8" />
        </mesh>
        <mesh position={[0.24, 0.8, -0.14]}>
          <cylinderGeometry args={[0.015, 0.025, 0.06, 8]} />
          <meshStandardMaterial color="#78350f" />
        </mesh>
        <mesh position={[-0.48, 0.78, -0.16]}>
          <boxGeometry args={[0.07, 0.03, 0.06]} />
          <meshStandardMaterial
            color={isOpen ? '#22c55e' : '#64748b'}
            emissive={isOpen ? '#16a34a' : '#000000'}
            emissiveIntensity={isOpen ? 0.5 : 0}
          />
        </mesh>
        <mesh position={[-0.48, 0.94, 0.12]}>
          <cylinderGeometry args={[0.015, 0.04, 0.34, 8]} />
          <meshStandardMaterial color="#64748b" metalness={0.5} />
        </mesh>
        <mesh position={[-0.48, 1.1, 0.06]} rotation={[0.4, 0, 0]}>
          <coneGeometry args={[0.07, 0.1, 10]} />
          <meshStandardMaterial color="#e2e8f0" emissive="#fef3c7" emissiveIntensity={isOpen ? 0.4 : 0} />
        </mesh>

        <group position={[0, 0, -0.56]}>
          <ModelSlot
            role="prop:chair"
            seed={seed}
            assetRevision={assetRevision}
            fallback={
              <group>
                <mesh position={[0, 0.45, 0]} castShadow>
                  <boxGeometry args={[0.46, 0.06, 0.44]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.6} />
                </mesh>
                <mesh position={[0, 0.72, -0.2]} castShadow>
                  <boxGeometry args={[0.44, 0.48, 0.06]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.6} />
                </mesh>
                <mesh position={[0, 0.22, 0]}>
                  <cylinderGeometry args={[0.03, 0.03, 0.42, 8]} />
                  <meshStandardMaterial color="#64748b" metalness={0.7} />
                </mesh>
                <mesh position={[0, 0.03, 0]}>
                  <cylinderGeometry args={[0.24, 0.24, 0.04, 10]} />
                  <meshStandardMaterial color="#334155" metalness={0.5} />
                </mesh>
              </group>
            }
          />

          {isOpen && (
            <PersonSlot
              role="staff"
              seed={100 + seed}
              desiredAnim="sitIdle"
              assetRevision={assetRevision}
              position={[0, 0, 0]}
              rotationY={0}
              showFootLines={showFootLines}
            />
          )}
        </group>
      </group>
    </group>
  );
}

function QueueScreenBox({
  x,
  stageIndex,
  actorStore,
  maxAnisotropy,
}: {
  x: number;
  stageIndex: number;
  actorStore: SceneActorStore;
  maxAnisotropy: number;
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 196;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAnisotropy;
    return { canvas: c, texture: t };
  }, [maxAnisotropy]);

  const lastSigRef = useRef('');

  useFrame(() => {
    const called = actorStore.visualCalledNumbers[stageIndex] ?? 0;
    const qLen = actorStore.visualQueueLengths[stageIndex] ?? 0;
    const sig = `${called}|${qLen}`;
    if (sig !== lastSigRef.current) {
      lastSigRef.current = sig;
      drawQueueScreenCanvas(canvas, stageIndex + 1, called, qLen);
      texture.needsUpdate = true;
    }
  });

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={[x, 2.88, -7.72]}>
      <mesh castShadow>
        <boxGeometry args={[3.55, 0.68, 0.1]} />
        <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.055]}>
        <planeGeometry args={[3.42, 0.6]} />
        <meshStandardMaterial
          map={texture}
          emissive="#ffffff"
          emissiveMap={texture}
          emissiveIntensity={0.65}
          roughness={0.3}
        />
      </mesh>
    </group>
  );
}

const GUARD_PATROL_OUT: readonly [number, number][] = [
  [-5.6, 10.6],
  [-4.8, 13.4],
  [-4.8, 16.8],
  [-11.8, 16.8],
  [-12.0, 29.0],
];

function PatrollingGuard({
  actorStore,
  assetRevision,
  showFootLines,
}: {
  actorStore: SceneActorStore;
  assetRevision: number;
  showFootLines: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const instance: PersonInstance = useMemo(() => {
    void assetRevision;
    return createPerson('guard', 1) ?? createProceduralNeutralPerson('guard', 1);
  }, [assetRevision]);

  const patrolRef = useRef<{
    phase: 'idlePost' | 'walkOut' | 'idleGate' | 'walkBack';
    timer: number;
    wpIdx: number;
    x: number;
    z: number;
    rotY: number;
    anim: AnimationRole;
  }>({
    phase: 'idlePost',
    timer: 10,
    wpIdx: 1,
    x: -5.6,
    z: 10.6,
    rotY: Math.PI * 0.1,
    anim: 'idle',
  });

  useEffect(() => {
    instance.playState('idle');
    instance.update(0.4);
    instance.groundToFloor(0, false, false);
    return () => {
      instance.dispose();
    };
  }, [instance]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const st = patrolRef.current;

    const advanceToPoint = (tx: number, tz: number): boolean => {
      const dx = tx - st.x;
      const dz = tz - st.z;
      const dist = Math.hypot(dx, dz);
      const step = 1.2 * dt;
      if (dist <= step) {
        st.x = tx;
        st.z = tz;
        return true;
      }
      st.x += (dx / dist) * step;
      st.z += (dz / dist) * step;
      st.rotY = Math.atan2(dx, dz);
      return false;
    };

    if (st.phase === 'idlePost') {
      st.timer -= dt;
      if (st.timer <= 0) {
        st.phase = 'walkOut';
        st.wpIdx = 1;
      }
    } else if (st.phase === 'walkOut') {
      const target = GUARD_PATROL_OUT[st.wpIdx];
      if (!target) {
        st.phase = 'idleGate';
        st.timer = 4.5;
      } else if (advanceToPoint(target[0], target[1])) {
        st.wpIdx++;
      }
    } else if (st.phase === 'idleGate') {
      st.timer -= dt;
      if (st.timer <= 0) {
        st.phase = 'walkBack';
        st.wpIdx = GUARD_PATROL_OUT.length - 2;
      }
    } else if (st.phase === 'walkBack') {
      const target = GUARD_PATROL_OUT[st.wpIdx];
      if (!target) {
        st.phase = 'idlePost';
        st.timer = 14;
        st.rotY = Math.PI * 0.1;
      } else if (advanceToPoint(target[0], target[1])) {
        st.wpIdx--;
      }
    }

    const desiredAnim: AnimationRole =
      st.phase === 'walkOut' || st.phase === 'walkBack' ? 'walk' : 'idle';
    if (st.anim !== desiredAnim) {
      st.anim = desiredAnim;
      instance.playState(desiredAnim);
    }
    instance.update(dt);
    instance.groundToFloor(0, false, true);

    const gy = getGroundHeightAt(st.x, st.z);
    if (groupRef.current) {
      groupRef.current.position.set(st.x, gy, st.z);
      groupRef.current.rotation.set(0, st.rotY, 0);
    }
    actorStore.guardPos = { x: st.x, z: st.z };
  });

  return (
    <group ref={groupRef} position={[-5.6, 0, 10.6]} rotation={[0, Math.PI * 0.1, 0]}>
      <primitive object={instance.root} />
      <FootGroundDebugMarker person={instance} visible={showFootLines} localFloorY={0} />
    </group>
  );
}

function PeakUtilBoard({
  x,
  zoneNumber,
  peakUtil,
  frozen,
  maxAnisotropy,
}: {
  x: number;
  zoneNumber: number;
  peakUtil: number;
  frozen: boolean;
  maxAnisotropy: number;
}) {
  const { canvas, texture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 240;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAnisotropy;
    return { canvas: c, texture: t };
  }, [maxAnisotropy]);

  useEffect(() => {
    drawPeakUtilCanvas(canvas, zoneNumber, peakUtil, frozen);
    texture.needsUpdate = true;
  }, [canvas, texture, zoneNumber, peakUtil, frozen]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={[x, 3.5, -7.68]}>
      <mesh castShadow>
        <boxGeometry args={[2.2, 0.88, 0.08]} />
        <meshStandardMaterial color="#1e293b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0.045]}>
        <planeGeometry args={[2.12, 0.82]} />
        <meshStandardMaterial
          map={texture}
          emissive="#ffffff"
          emissiveMap={texture}
          emissiveIntensity={0.45}
          roughness={0.45}
        />
      </mesh>
    </group>
  );
}

function BottleneckBadge({
  x,
  texture,
}: {
  x: number;
  texture: THREE.CanvasTexture;
}) {
  const badgeMeshRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const badge = badgeMeshRef.current;
    if (!badge) return;
    const pulse = 1 + 0.05 * Math.sin(clock.elapsedTime * 5.0);
    badge.scale.set(pulse, pulse, 1);
  });

  return (
    <mesh ref={badgeMeshRef} position={[x, 4.18, -7.65]}>
      <planeGeometry args={[2.1, 0.36]} />
      <meshStandardMaterial
        map={texture}
        emissive="#ffffff"
        emissiveMap={texture}
        emissiveIntensity={0.55}
        side={THREE.DoubleSide}
        roughness={0.35}
      />
    </mesh>
  );
}

interface SamsatBuildingProps {
  liveStats: LiveSimStats;
  liveStatsRef: MutableRefObject<LiveSimStats>;
  actorStore: SceneActorStore;
  assetRevision: number;
  hideRoofAndFront: boolean;
  showFootLines?: boolean;
}

export function SamsatBuilding({
  liveStats,
  liveStatsRef,
  actorStore,
  assetRevision,
  hideRoofAndFront,
  showFootLines = false,
}: SamsatBuildingProps) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const bottleneckBorderRef = useRef<THREE.MeshStandardMaterial | null>(null);

  const floorTex = usePbrOrFallbackSet('floor', 6, 8, assetRevision, maxAnisotropy);
  const wallTex = usePbrOrFallbackSet('wall', 6, 2, assetRevision, maxAnisotropy);
  const roofTex = usePbrOrFallbackSet('roof', 8, 5, assetRevision, maxAnisotropy);
  const pavingTex = usePbrOrFallbackSet('paving', 8, 2, assetRevision, maxAnisotropy);
  const stoneTex = useMemo(() => createStonePanelTexture(3, 4, maxAnisotropy), [maxAnisotropy]);

  const zoneTextures = useMemo(
    () => ZONE_LABELS.map((label) => createZoneSignTexture(label, maxAnisotropy)),
    [maxAnisotropy],
  );
  const entranceSign = useMemo(
    () => createSignTexture('MASUK', '#0f766e', '#ffffff', maxAnisotropy),
    [maxAnisotropy],
  );
  const exitSign = useMemo(
    () => createSignTexture('KELUAR', '#C7372F', '#ffffff', maxAnisotropy),
    [maxAnisotropy],
  );
  const emergencySign = useMemo(
    () => createSignTexture('PINTU DARURAT', '#15803d', '#ffffff', maxAnisotropy),
    [maxAnisotropy],
  );
  const bottleneckTexture = useMemo(
    () => createBottleneckBadgeTexture(maxAnisotropy),
    [maxAnisotropy],
  );
  const porchSignTexture = useMemo(
    () =>
      createPorchSignboardTexture(
        SITE_CONFIG.signage.line1,
        SITE_CONFIG.signage.line2,
        maxAnisotropy,
      ),
    [maxAnisotropy],
  );
  const emblemTexture = useMemo(() => createGenericEmblemTexture(maxAnisotropy), [maxAnisotropy]);

  useEffect(() => {
    return () => {
      stoneTex.dispose();
      zoneTextures.forEach((t) => t.dispose());
      entranceSign.dispose();
      exitSign.dispose();
      emergencySign.dispose();
      bottleneckTexture.dispose();
      porchSignTexture.dispose();
      emblemTexture.dispose();
    };
  }, [
    stoneTex,
    zoneTextures,
    entranceSign,
    exitSign,
    emergencySign,
    bottleneckTexture,
    porchSignTexture,
    emblemTexture,
  ]);

  useFrame(({ clock }) => {
    if (bottleneckBorderRef.current) {
      bottleneckBorderRef.current.opacity =
        0.45 + 0.5 * Math.abs(Math.sin(clock.elapsedTime * 3.2));
    }
  });

  const {
    building,
    interior,
    colors,
    slidingDoors,
    centerClosedDoor,
    frontWindows,
    frontFloor2Windows,
    sideDoors,
  } = SITE_CONFIG;
  const activeBottleneckIdx =
    liveStats.time >= 30 && liveStats.liveBottleneckStage !== null
      ? liveStats.liveBottleneckStage - 1
      : -1;

  const frontZ = building.maxZ - building.wallThickness / 2; // 10.35
  const porchFrontZ = building.porch.maxZ - building.wallThickness / 2; // 12.85
  const backZ = building.minZ + building.wallThickness / 2; // -16.35
  const westX = building.minX + building.wallThickness / 2; // -14.35
  const eastX = building.maxX - building.wallThickness / 2; // +14.35

  return (
    <group>
      {/* PLAT PONDASI BLOK UTAMA & LANTAI LOBI TONJOLAN (y = 0 dalam, -0.30 luar) */}
      <mesh position={[0, -0.16, (building.minZ + building.maxZ) / 2]} receiveShadow>
        <boxGeometry args={[building.maxX - building.minX, 0.32, building.maxZ - building.minZ]} />
        <meshStandardMaterial color="#d6d3cb" roughness={0.88} />
      </mesh>
      <mesh
        position={[0, -0.16, (building.porch.minZ + building.porch.maxZ) / 2]}
        receiveShadow
      >
        <boxGeometry
          args={[
            building.porch.maxX - building.porch.minX,
            0.32,
            building.porch.maxZ - building.porch.minZ,
          ]}
        />
        <meshStandardMaterial
          map={floorTex.map}
          normalMap={floorTex.normalMap}
          color="#f8fafc"
          roughness={0.22}
        />
      </mesh>

      {/* TERAS DEPAN TONJOLAN (z 13.0..14.8), 3 ANAK TANGGA (z 14.8..15.9) & RAMP KIRI */}
      <mesh
        position={[0, -0.15, (building.terraceMinZ + building.terraceMaxZ) / 2]}
        receiveShadow
      >
        <boxGeometry
          args={[
            building.terraceMaxX - building.terraceMinX,
            0.3,
            building.terraceMaxZ - building.terraceMinZ,
          ]}
        />
        <meshStandardMaterial
          map={pavingTex.map}
          normalMap={pavingTex.normalMap}
          roughnessMap={pavingTex.roughnessMap}
          color="#cbd5e1"
          roughness={0.78}
        />
      </mesh>
      {[0, 1, 2].map((step) => {
        const h = 0.1;
        const y = -0.3 + step * h + h / 2;
        const z = 14.98 + (2 - step) * 0.36;
        return (
          <mesh key={`front-step-${step}`} position={[0, y, z]} receiveShadow castShadow>
            <boxGeometry args={[building.terraceMaxX - building.terraceMinX, h, 0.38]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.8} />
          </mesh>
        );
      })}

      {/* Ramp disabilitas di sisi kiri tonjolan (x = -10.8..-7.4, z = 13.0..14.8) */}
      <group>
        <mesh
          position={[
            (building.ramp.minX + building.ramp.maxX) / 2,
            -0.17,
            (building.ramp.minZ + building.ramp.maxZ) / 2,
          ]}
          rotation={[0, 0, Math.atan2(0.3, building.ramp.maxX - building.ramp.minX)]}
          receiveShadow
          castShadow
        >
          <boxGeometry args={[3.42, 0.08, building.ramp.maxZ - building.ramp.minZ]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.75} />
        </mesh>
        {[building.ramp.minZ + 0.08, building.ramp.maxZ - 0.08].map((rz, idx) => (
          <group key={`ramp-rail-${idx}`}>
            {[-10.6, -9.1, -7.6].map((rx, pi) => {
              const rampTopY = -0.3 + ((rx - building.ramp.minX) / 3.4) * 0.3;
              return (
                <mesh key={pi} position={[rx, rampTopY + 0.45, rz]} castShadow>
                  <cylinderGeometry args={[0.025, 0.025, 0.9, 8]} />
                  <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
                </mesh>
              );
            })}
            <mesh
              position={[-9.1, 0.75, rz]}
              rotation={[0, 0, Math.atan2(0.3, 3.4)]}
              castShadow
            >
              <boxGeometry args={[3.4, 0.04, 0.04]} />
              <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.2} />
            </mesh>
          </group>
        ))}
      </group>

      {/* LANTAI KANTOR PETUGAS (z = -16 .. -8) & AULA 3 ZONA */}
      <mesh position={[0, -0.006, (interior.backOfficeMinZ + interior.backOfficeMaxZ) / 2]} receiveShadow>
        <boxGeometry args={[28.4, 0.012, 8.2]} />
        <meshStandardMaterial
          map={floorTex.map}
          normalMap={floorTex.normalMap}
          roughnessMap={floorTex.roughnessMap}
          color="#e2e8f0"
          roughness={0.22}
          metalness={0.08}
        />
      </mesh>

      {ZONE_CENTERS.map((cx, sIdx) => {
        const isBottleneck = activeBottleneckIdx === sIdx;
        const peakUtil = liveStats.utilizationPeakPerStage[sIdx] ?? 0;

        return (
          <group key={sIdx}>
            <mesh position={[cx, 0, 1.0]} receiveShadow>
              <boxGeometry args={[ZONE_WIDTH, 0.012, ROOM_DEPTH]} />
              <meshStandardMaterial
                key={`hall-floor-${sIdx}-${assetRevision}`}
                map={floorTex.map}
                normalMap={floorTex.normalMap}
                roughnessMap={floorTex.roughnessMap}
                color="#f8fafc"
                roughness={0.16}
                metalness={0.08}
              />
            </mesh>

            {isBottleneck && (
              <group position={[cx, 0.018, 1.0]}>
                <mesh position={[0, 0, -ROOM_DEPTH / 2 + 0.14]}>
                  <boxGeometry args={[ZONE_WIDTH - 0.1, 0.02, 0.14]} />
                  <meshStandardMaterial
                    ref={bottleneckBorderRef}
                    color="#dc2626"
                    emissive="#dc2626"
                    emissiveIntensity={0.7}
                    transparent
                    opacity={0.9}
                  />
                </mesh>
                <mesh position={[0, 0, ROOM_DEPTH / 2 - 0.14]}>
                  <boxGeometry args={[ZONE_WIDTH - 0.1, 0.02, 0.14]} />
                  <meshStandardMaterial color="#dc2626" emissive="#dc2626" emissiveIntensity={0.6} />
                </mesh>
              </group>
            )}

            <group position={[cx - 1.05, 3.62, -7.68]}>
              <mesh castShadow>
                <boxGeometry args={[4.6, 0.64, 0.08]} />
                <meshStandardMaterial color="#0f172a" roughness={0.4} />
              </mesh>
              <mesh position={[0, 0, 0.045]}>
                <planeGeometry args={[4.48, 0.56]} />
                <meshStandardMaterial
                  map={zoneTextures[sIdx]}
                  emissive="#ffffff"
                  emissiveMap={zoneTextures[sIdx]}
                  emissiveIntensity={0.35}
                  roughness={0.4}
                />
              </mesh>
              {!hideRoofAndFront &&
                [-1.7, 1.7].map((rx, ri) => (
                  <mesh key={ri} position={[rx, 0.6, 0]}>
                    <cylinderGeometry args={[0.015, 0.015, 0.56, 8]} />
                    <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.25} />
                  </mesh>
                ))}
            </group>

            <QueueScreenBox
              x={cx - 1.05}
              stageIndex={sIdx}
              actorStore={actorStore}
              maxAnisotropy={maxAnisotropy}
            />

            <PeakUtilBoard
              x={cx + 2.65}
              zoneNumber={sIdx + 1}
              peakUtil={peakUtil}
              frozen={liveStats.peakWindowFrozen}
              maxAnisotropy={maxAnisotropy}
            />

            {isBottleneck && (
              <BottleneckBadge x={cx - 1.05} texture={bottleneckTexture} />
            )}

            {Array.from({ length: MAX_COUNTERS_PER_ZONE }).map((_, cIdx) => {
              const [lx, lz] = getCounterPosition(sIdx, cIdx);
              const isOpen =
                actorStore.visualCounterOpen[sIdx]?.[cIdx] ??
                liveStats.counterOpenStates[sIdx]?.[cIdx] ??
                false;
              const isBusy =
                actorStore.visualCounterBusy[sIdx]?.[cIdx] ??
                liveStats.counterBusyStates[sIdx]?.[cIdx] ??
                false;
              return (
                <CounterWindow
                  key={cIdx}
                  stageIdx={sIdx}
                  counterIdx={cIdx}
                  x={lx}
                  z={lz}
                  isOpen={isOpen}
                  isBusy={isBusy}
                  assetRevision={assetRevision}
                  maxAnisotropy={maxAnisotropy}
                  showFootLines={showFootLines}
                />
              );
            })}
          </group>
        );
      })}

      {/* INTERIOR LANTAI 1 */}
      <CeilingAndLights hideRoofAndFront={hideRoofAndFront} assetRevision={assetRevision} />
      <HallDecorations
        actorStore={actorStore}
        liveStatsRef={liveStatsRef}
        assetRevision={assetRevision}
        hideRoofAndFront={hideRoofAndFront}
      />
      <KioskAndWaitingHall assetRevision={assetRevision} />
      <QueueStanchionsAndStrips actorStore={actorStore} />
      <BackOfficeProps assetRevision={assetRevision} />

      {/* INTERIOR LANTAI 2 (pelat, sekat, meja kerja -> terlihat jelas saat Potong atap) */}
      <FloorTwoOfficeInterior floorMap={floorTex.map} />

      {/* SATPAM PATROLI */}
      <PatrollingGuard
        actorStore={actorStore}
        assetRevision={assetRevision}
        showFootLines={showFootLines}
      />

      {/* SEGMEN DINDING BLOK UTAMA, TONJOLAN, SEKAT & BACK-OFFICE */}
      {BUILDING_WALL_SEGMENTS.map((seg) => {
        const isStone = seg.accentColor === colors.stonePanelTan;
        const isAccent = Boolean(seg.accentColor) && !isStone;
        return (
          <mesh
            key={seg.id}
            position={[seg.x, seg.yBottom + seg.height / 2, seg.z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[seg.width, seg.height, seg.depth]} />
            <meshStandardMaterial
              map={isStone ? stoneTex : isAccent ? null : wallTex.map}
              normalMap={isStone || isAccent ? null : wallTex.normalMap}
              roughnessMap={isStone || isAccent ? null : wallTex.roughnessMap}
              color={seg.accentColor ?? colors.wallMain}
              roughness={isStone ? 0.88 : 0.82}
            />
          </mesh>
        );
      })}

      {/* PLINT GELAP 0.6 M (#8A7A66), PILASTER TIAP ~6 M, & PITA MERAH HORIZONTAL (#C7372F, y=4.7) */}
      <group>
        {/* Plint fasad kiri & kanan tonjolan */}
        <mesh position={[-10.75, 0.0, building.maxZ + 0.025]}>
          <boxGeometry args={[7.5, building.plinthHeight, 0.06]} />
          <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.86} />
        </mesh>
        <mesh position={[10.75, 0.0, building.maxZ + 0.025]}>
          <boxGeometry args={[7.5, building.plinthHeight, 0.06]} />
          <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.86} />
        </mesh>
        {/* Plint dinding barat (terputus pintu samping z=4.0), timur & belakang */}
        <mesh position={[building.minX - 0.025, 0.0, -6.6]}>
          <boxGeometry args={[0.06, building.plinthHeight, 19.8]} />
          <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.86} />
        </mesh>
        <mesh position={[building.minX - 0.025, 0.0, 7.6]}>
          <boxGeometry args={[0.06, building.plinthHeight, 5.8]} />
          <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.86} />
        </mesh>
        <mesh position={[building.maxX + 0.025, 0.0, -11.3]}>
          <boxGeometry args={[0.06, building.plinthHeight, 10.4]} />
          <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.0, building.minZ - 0.025]}>
          <boxGeometry args={[building.maxX - building.minX + 0.08, building.plinthHeight, 0.06]} />
          <meshStandardMaterial color={colors.wallLowerPlinth} roughness={0.86} />
        </mesh>

        {/* Pita merah horizontal tebal 0.25 m di ketinggian pelat lantai 2 (y = 4.7) */}
        <mesh position={[-10.75, building.redBandY, building.maxZ + 0.04]}>
          <boxGeometry args={[7.6, building.redBandThickness, 0.08]} />
          <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
        </mesh>
        <mesh position={[10.75, building.redBandY, building.maxZ + 0.04]}>
          <boxGeometry args={[7.6, building.redBandThickness, 0.08]} />
          <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
        </mesh>
        <mesh position={[building.minX - 0.04, building.redBandY, (building.minZ + building.maxZ) / 2]}>
          <boxGeometry args={[0.08, building.redBandThickness, building.maxZ - building.minZ + 0.1]} />
          <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
        </mesh>
        <mesh position={[building.maxX + 0.04, building.redBandY, (building.minZ + building.maxZ) / 2]}>
          <boxGeometry args={[0.08, building.redBandThickness, building.maxZ - building.minZ + 0.1]} />
          <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
        </mesh>
        <mesh position={[0, building.redBandY, building.minZ - 0.04]}>
          <boxGeometry args={[building.maxX - building.minX + 0.1, building.redBandThickness, 0.08]} />
          <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
        </mesh>

        {/* Pilaster tipis tiap ~6 m di blok utama */}
        {[-14.3, -7.25, 7.25, 14.3].map((px, idx) => (
          <mesh key={`pil-f-${idx}`} position={[px, (building.wallHeight - 0.3) / 2, building.maxZ + 0.02]}>
            <boxGeometry args={[0.32, building.wallHeight + 0.3, 0.07]} />
            <meshStandardMaterial color={colors.pilaster} roughness={0.78} />
          </mesh>
        ))}
        {[-14.3, -8.4, -2.4, 3.6, 9.6, 14.3].map((px, idx) => (
          <mesh key={`pil-b-${idx}`} position={[px, (building.wallHeight - 0.3) / 2, building.minZ - 0.02]}>
            <boxGeometry args={[0.32, building.wallHeight + 0.3, 0.07]} />
            <meshStandardMaterial color={colors.pilaster} roughness={0.78} />
          </mesh>
        ))}
        {[-16.2, -10.4, -4.4, 1.6, 7.6, 10.2].map((pz, idx) => (
          <group key={`pil-s-${idx}`}>
            <mesh position={[building.minX - 0.02, (building.wallHeight - 0.3) / 2, pz]}>
              <boxGeometry args={[0.07, building.wallHeight + 0.3, 0.32]} />
              <meshStandardMaterial color={colors.pilaster} roughness={0.78} />
            </mesh>
            <mesh position={[building.maxX + 0.02, (building.wallHeight - 0.3) / 2, pz]}>
              <boxGeometry args={[0.07, building.wallHeight + 0.3, 0.32]} />
              <meshStandardMaterial color={colors.pilaster} roughness={0.78} />
            </mesh>
          </group>
        ))}
      </group>

      {/* TONJOLAN PINTU MASUK TENGAH: 3 PINTU KACA GANDA, TRANSOM, KANOPI BESI MERAH, PAPAN NAMA & LAMBANG */}
      <group>
        {/* Pintu kiri (MASUK) & pintu kanan (KELUAR) otomatis */}
        <SlidingGlassDoor door={slidingDoors[0]} actorStore={actorStore} signTexture={entranceSign} />
        <SlidingGlassDoor door={slidingDoors[1]} actorStore={actorStore} signTexture={exitSign} />

        {/* Pintu tengah cadangan tertutup */}
        <ClosedCenterGlassDoor
          x={centerClosedDoor.x}
          z={centerClosedDoor.z}
          width={centerClosedDoor.width}
          height={centerClosedDoor.height}
        />

        {/* Deretan kaca atas (transom) kontinu selebar tonjolan (y = 2.8..3.7, x = -6.4..6.4) */}
        <GlazedWindow
          x={0}
          yBottom={2.8}
          z={porchFrontZ}
          width={12.8}
          height={0.9}
          panes={6}
        />

        {/* Kanopi besi merah (#C7372F) menjorok 2.2 m + batang penarik miring ke dinding */}
        <group position={[0, building.porch.canopyY, building.porch.maxZ + building.porch.canopyProjectZ / 2]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[14.2, 0.14, building.porch.canopyProjectZ]} />
            <meshStandardMaterial color={colors.accentPrimary} roughness={0.45} metalness={0.28} />
          </mesh>
          {/* Rangka bawah hitam */}
          <mesh position={[0, -0.09, 0]}>
            <boxGeometry args={[14.0, 0.06, building.porch.canopyProjectZ - 0.1]} />
            <meshStandardMaterial color={colors.aluminumFrame} metalness={0.6} roughness={0.35} />
          </mesh>
          {/* Batang penarik diagonal dari dinding y=5.4 turun ke tepi depan kanopi */}
          {[-5.6, -2.0, 2.0, 5.6].map((tx, ti) => (
            <mesh
              key={`tie-${ti}`}
              position={[tx, 0.78, -0.05]}
              rotation={[-0.74, 0, 0]}
              castShadow
            >
              <cylinderGeometry args={[0.025, 0.025, 2.55, 8]} />
              <meshStandardMaterial color={colors.aluminumFrame} metalness={0.75} roughness={0.3} />
            </mesh>
          ))}
          <CctvCamera position={[-6.4, -0.18, 0.8]} rotY={0.35} />
          <CctvCamera position={[6.4, -0.18, 0.8]} rotY={-0.35} />
        </group>

        {/* Tutup datar & parapet tonjolan pintu masuk (y = 9.9..10.2) */}
        <mesh
          position={[0, building.porch.topY - 0.15, (building.porch.minZ + building.porch.maxZ) / 2]}
          castShadow
          receiveShadow
        >
          <boxGeometry
            args={[
              building.porch.maxX - building.porch.minX + 0.16,
              0.3,
              building.porch.maxZ - building.porch.minZ + 0.16,
            ]}
          />
          <meshStandardMaterial color={colors.stonePanelTan} roughness={0.8} />
        </mesh>
        <mesh
          position={[0, building.porch.topY + 0.06, building.porch.maxZ + 0.04]}
          castShadow
        >
          <boxGeometry args={[building.porch.maxX - building.porch.minX + 0.36, 0.14, 0.22]} />
          <meshStandardMaterial color={colors.accentPrimary} roughness={0.55} />
        </mesh>

        {/* Papan nama putih berbingkai hitam "SAMSAT / KOTA SEMARANG I" di atas kanopi */}
        <mesh position={[0, 6.25, building.porch.maxZ + 0.05]} castShadow>
          <boxGeometry args={[8.8, 2.0, 0.14]} />
          <meshStandardMaterial color={colors.aluminumFrame} roughness={0.45} />
        </mesh>
        <mesh position={[0, 6.25, building.porch.maxZ + 0.13]}>
          <planeGeometry args={[8.55, 1.85]} />
          <meshStandardMaterial map={porchSignTexture} roughness={0.45} />
        </mesh>

        {/* Lambang bulat generik merah-putih (diameter 1.6 m) di atas papan nama */}
        <group position={[0, 8.35, building.porch.maxZ + 0.08]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.84, 0.84, 0.1, 32]} />
            <meshStandardMaterial color={colors.aluminumFrame} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0, 0.055]}>
            <circleGeometry args={[0.79, 32]} />
            <meshStandardMaterial map={emblemTexture} roughness={0.45} />
          </mesh>
        </group>
      </group>

      {/* JENDELA FASAD DEPAN BLOK UTAMA: L1 (5m x 2.2m + kanopi kecil merah) & L2 (1.4m x 1.1m) */}
      {frontWindows.map((win: WindowOpeningSpec) => (
        <GlazedWindow
          key={win.id}
          x={win.x}
          yBottom={win.sillY}
          z={frontZ}
          width={win.width}
          height={win.height}
          panes={win.panes}
          hasSmallRedCanopy={win.hasSmallRedCanopy}
        />
      ))}
      {frontFloor2Windows.map((win: WindowOpeningSpec) => (
        <GlazedWindow
          key={win.id}
          x={win.x}
          yBottom={win.sillY}
          z={frontZ}
          width={win.width}
          height={win.height}
          panes={win.panes}
        />
      ))}

      {/* JENDELA SAMPING BARAT, TIMUR L2 & BELAKANG (L1 + L2) */}
      {/* Sisi barat */}
      <GlazedWindow x={westX} yBottom={1.0} z={-11.0} width={3.0} height={2.1} panes={2} rotY={Math.PI / 2} />
      <GlazedWindow x={westX} yBottom={1.0} z={-2.5} width={4.0} height={2.2} panes={3} rotY={Math.PI / 2} />
      {[-11.0, -2.5, 4.0].map((wz, idx) => (
        <GlazedWindow
          key={`w-f2-${idx}`}
          x={westX}
          yBottom={5.8}
          z={wz}
          width={1.6}
          height={1.1}
          panes={2}
          rotY={Math.PI / 2}
        />
      ))}
      {/* Sisi timur L2 (di atas atap sayap kanan) */}
      {[-11.0, -2.5, 4.0].map((ez, idx) => (
        <GlazedWindow
          key={`e-f2-${idx}`}
          x={eastX}
          yBottom={5.8}
          z={ez}
          width={1.6}
          height={1.1}
          panes={2}
          rotY={Math.PI / 2}
        />
      ))}
      {/* Sisi belakang L1 & L2 */}
      {[-9.0, 0.0, 9.0].map((bx, idx) => (
        <group key={`back-wins-${idx}`}>
          <GlazedWindow x={bx} yBottom={1.0} z={backZ} width={3.0} height={2.1} panes={2} />
          <GlazedWindow x={bx} yBottom={5.7} z={backZ} width={3.0} height={1.3} panes={2} />
        </group>
      ))}

      {/* PINTU SAMPING KACA (BARAT z=4.0 + 3 TANGGA & PEGANGAN) & PINTU DARURAT (TIMUR z=-12.0) */}
      <group position={[westX, 0, sideDoors.staffSideDoor.z]}>
        {/* Daun pintu kaca samping berbingkai hitam */}
        <mesh position={[0, sideDoors.staffSideDoor.height / 2, 0]} castShadow>
          <boxGeometry args={[0.07, sideDoors.staffSideDoor.height, sideDoors.staffSideDoor.width]} />
          <meshStandardMaterial
            color={colors.glassTint}
            transparent
            opacity={0.5}
            roughness={0.1}
            metalness={0.2}
          />
        </mesh>
        <mesh position={[0, sideDoors.staffSideDoor.height - 0.04, 0]}>
          <boxGeometry args={[0.12, 0.08, sideDoors.staffSideDoor.width]} />
          <meshStandardMaterial color={colors.aluminumFrame} metalness={0.55} />
        </mesh>
        {/* 3 Anak tangga keluar barat (x = -15.7 .. -14.5, z = 3.0 .. 5.0) & pegangan */}
        {[0, 1, 2].map((step) => {
          const h = 0.1;
          const y = -0.3 + step * h + h / 2;
          const sx = -1.06 + step * 0.36;
          return (
            <mesh key={step} position={[sx, y, 0]} receiveShadow castShadow>
              <boxGeometry args={[0.38, h, 2.0]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.82} />
            </mesh>
          );
        })}
        {[-0.92, 0.92].map((rz, ri) => (
          <mesh key={ri} position={[-0.7, 0.72, rz]} rotation={[0, 0, 0.25]} castShadow>
            <boxGeometry args={[1.3, 0.04, 0.04]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} />
          </mesh>
        ))}
      </group>

      <group position={[eastX, 0, sideDoors.emergencyExitDoor.z]}>
        <mesh position={[0, sideDoors.emergencyExitDoor.height / 2, 0]} castShadow>
          <boxGeometry
            args={[0.08, sideDoors.emergencyExitDoor.height, sideDoors.emergencyExitDoor.width]}
          />
          <meshStandardMaterial color="#991b1b" roughness={0.45} metalness={0.2} />
        </mesh>
        <mesh position={[0.07, 1.05, 0]}>
          <boxGeometry args={[0.05, 0.08, 1.0]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.6} />
        </mesh>
        <mesh position={[0.08, 2.52, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[1.3, 0.42]} />
          <meshStandardMaterial map={emergencySign} roughness={0.45} />
        </mesh>
      </group>

      {/* SAYAP KANAN SATU LANTAI (x = 14.5..34, z = -6..10.5, tinggi 4.2 m) */}
      <RightWingSection wallTex={wallTex} />

      {/* UNIT AC LUAR DI DINDING BARAT, TIMUR & BELAKANG */}
      <OutdoorAcUnit position={[building.minX - 0.18, 2.75, -14.2]} rotY={-Math.PI / 2} />
      <OutdoorAcUnit position={[building.minX - 0.18, 2.75, -9.8]} rotY={-Math.PI / 2} />
      <OutdoorAcUnit position={[building.maxX + 0.18, 2.75, -14.2]} rotY={Math.PI / 2} />
      <OutdoorAcUnit position={[building.maxX + 0.18, 2.75, -9.8]} rotY={Math.PI / 2} />
      <OutdoorAcUnit position={[-4.5, 2.75, building.minZ - 0.18]} rotY={Math.PI} />
      <OutdoorAcUnit position={[4.5, 2.75, building.minZ - 0.18]} rotY={Math.PI} />

      {/* GROUP ATAP BLOK UTAMA TERPISAH (disembunyikan saat mode "Potong atap" untuk melihat Lantai 2) */}
      {!hideRoofAndFront && (
        <group name="main-block-roof">
          <PitchedTileRoof
            roofMap={roofTex.map}
            roofNormal={roofTex.normalMap}
            roofRoughness={roofTex.roughnessMap}
          />
        </group>
      )}
    </group>
  );
}
