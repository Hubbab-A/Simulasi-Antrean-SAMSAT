import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  assetManager,
  createPerson,
  createProceduralNeutralPerson,
  type AnimationRole,
  type PersonInstance,
  type PersonRole,
} from '../assets';
import { FootGroundDebugMarker } from './FootGroundDebugMarker';

interface GalleryModelSpec {
  key: string;
  label: string;
  role: PersonRole;
  path?: string;
}

const ROW_SPECS: ReadonlyArray<{
  key: string;
  label: string;
  anim: AnimationRole;
  z: number;
  withChair: boolean;
}> = [
  { key: 'idle', label: 'Berdiri Idle', anim: 'idle', z: 1.9, withChair: false },
  { key: 'walk', label: 'Berjalan (di tempat)', anim: 'walk', z: 0.0, withChair: false },
  { key: 'sit', label: 'Duduk (Kursi 0.45 m)', anim: 'sitIdle', z: -1.9, withChair: true },
];

const GALLERY_CHAIR_SEAT_GEO = new THREE.BoxGeometry(0.46, 0.04, 0.44);
const GALLERY_CHAIR_BACK_GEO = new THREE.BoxGeometry(0.44, 0.45, 0.04);
const GALLERY_CHAIR_LEG_GEO = new THREE.CylinderGeometry(0.018, 0.018, 0.43, 8);
const GALLERY_CHAIR_SEAT_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
const GALLERY_CHAIR_LEG_MAT = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.65, roughness: 0.35 });

function GalleryChair045m() {
  // Permukaan atas dudukan tepat pada y = 0.45 m (pusat 0.43 + tebal/2 0.02 = 0.45 m)
  return (
    <group position={[0, 0, -0.05]}>
      <mesh geometry={GALLERY_CHAIR_SEAT_GEO} material={GALLERY_CHAIR_SEAT_MAT} position={[0, 0.43, 0]} castShadow receiveShadow />
      <mesh geometry={GALLERY_CHAIR_BACK_GEO} material={GALLERY_CHAIR_SEAT_MAT} position={[0, 0.67, -0.20]} castShadow />
      {[
        [-0.19, 0.215, 0.18],
        [0.19, 0.215, 0.18],
        [-0.19, 0.215, -0.18],
        [0.19, 0.215, -0.18],
      ].map(([lx, ly, lz], i) => (
        <mesh
          key={i}
          geometry={GALLERY_CHAIR_LEG_GEO}
          material={GALLERY_CHAIR_LEG_MAT}
          position={[lx, ly, lz]}
        />
      ))}
    </group>
  );
}

function FloorTextPlaque({
  text,
  subText,
  position,
  width = 1.65,
  height = 0.42,
}: {
  text: string;
  subText?: string;
  position: [number, number, number];
  width?: number;
  height?: number;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 136;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.slice(0, 32), canvas.width / 2, subText ? 48 : 68);

      if (subText) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 22px ui-monospace, monospace';
        ctx.fillText(subText.slice(0, 34), canvas.width / 2, 94);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [text, subText]);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  );
}

function GalleryPersonCell({
  spec,
  anim,
  position,
  withChair,
  seedOffset,
  assetRevision,
  showFootLines,
}: {
  spec: GalleryModelSpec;
  anim: AnimationRole;
  position: [number, number, number];
  withChair: boolean;
  seedOffset: number;
  assetRevision: number;
  showFootLines: boolean;
}) {
  const instance: PersonInstance = useMemo(() => {
    void assetRevision;
    if (spec.path) {
      const m = createPerson(spec.role, seedOffset, spec.path);
      if (m) return m;
    }
    return createProceduralNeutralPerson(spec.role, seedOffset);
  }, [spec.path, spec.role, seedOffset, assetRevision]);

  const isSeated = anim === 'sitIdle' || anim === 'sit' || anim === 'type';

  useEffect(() => {
    instance.playState(anim);
    instance.update(0.35);
    instance.groundToFloor(0, isSeated, false);
    return () => {
      instance.dispose();
    };
  }, [instance, anim, isSeated]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.08);
    instance.update(dt);
    instance.groundToFloor(0, isSeated, true);
  });

  return (
    <group position={position}>
      {withChair && <GalleryChair045m />}
      <primitive object={instance.root} />
      <FootGroundDebugMarker person={instance} visible={showFootLines} localFloorY={0} />
    </group>
  );
}

interface HumanModelGalleryProps {
  assetRevision: number;
  showFootLines: boolean;
  isSoftwareGl: boolean;
}

export function HumanModelGallery({
  assetRevision,
  showFootLines,
  isSoftwareGl,
}: HumanModelGalleryProps) {
  const { camera } = useThree();

  const models = useMemo<GalleryModelSpec[]>(() => {
    void assetRevision;
    const recs = assetManager.getRecords();
    const list: GalleryModelSpec[] = [];
    const rolePriority: Record<string, { role: PersonRole; label: string }> = {
      'person:citizen': { role: 'citizen', label: 'Warga' },
      'person:staff': { role: 'staff', label: 'Petugas' },
      'person:guard': { role: 'guard', label: 'Satpam' },
    };

    for (const r of recs) {
      const rp = rolePriority[r.effectiveRole];
      if (!rp || r.status !== 'Termuat') continue;
      list.push({
        key: r.path,
        label: `${r.name.replace(/\.(glb|gltf)$/i, '')}`,
        role: rp.role,
        path: r.path,
      });
    }

    list.push({
      key: 'procedural:sample',
      label: 'Prosedural Netral',
      role: 'citizen',
    });

    return list;
  }, [assetRevision]);

  const spacingX = 2.05;
  const totalSpan = Math.max(1, models.length - 1) * spacingX;
  const startX = -totalSpan / 2;
  const rowLineWidth = totalSpan + 3.4;

  // Kamera samping setinggi dada (y ≈ 1.05 m) sehingga posisi telapak di garis hijau y = 0 langsung terlihat jelas
  useEffect(() => {
    camera.position.set(totalSpan / 2 + 4.4, 1.05, 2.35);
    camera.lookAt(0, 0.85, 0);
  }, [camera, totalSpan]);

  return (
    <group>
      <color attach="background" args={['#e2e8f0']} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[6, 10, 8]} intensity={1.15} castShadow />

      <OrbitControls
        makeDefault
        target={[0, 0.85, 0]}
        enableDamping={!isSoftwareGl}
        dampingFactor={0.08}
        minDistance={1.8}
        maxDistance={28}
        maxPolarAngle={Math.PI * 0.62}
      />

      {/* Lantai datar transparan untuk memeriksa bagian telapak yang menembus ke bawah y = 0 */}
      <mesh position={[0, -0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[rowLineWidth + 4, 9.2]} />
        <meshStandardMaterial
          color="#cbd5e1"
          transparent
          opacity={0.32}
          roughness={0.5}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <gridHelper args={[rowLineWidth + 4, 24, '#64748b', '#94a3b8']} position={[0, -0.001, 0]} />

      {/* Garis tipis hijau y = 0 di bawah setiap baris & label baris */}
      {ROW_SPECS.map((row) => (
        <group key={row.key}>
          <mesh position={[0, 0.003, row.z]}>
            <boxGeometry args={[rowLineWidth, 0.008, 0.035]} />
            <meshBasicMaterial color="#16a34a" />
          </mesh>
          <FloorTextPlaque
            text={row.label}
            position={[startX - 1.65, 0.006, row.z]}
            width={1.55}
            height={0.38}
          />
        </group>
      ))}

      {/* Label nama model di bagian depan tiap kolom */}
      {models.map((spec, colIdx) => {
        const colX = startX + colIdx * spacingX;
        const roleLabel =
          spec.role === 'citizen' ? 'Warga' : spec.role === 'staff' ? 'Petugas' : 'Satpam';
        return (
          <group key={spec.key}>
            <FloorTextPlaque
              text={spec.label}
              subText={roleLabel}
              position={[colX, 0.006, 3.1]}
              width={1.75}
              height={0.44}
            />
            {ROW_SPECS.map((row, rowIdx) => (
              <GalleryPersonCell
                key={`${spec.key}::${row.key}`}
                spec={spec}
                anim={row.anim}
                position={[colX, 0, row.z]}
                withChair={row.withChair}
                seedOffset={colIdx * 17 + rowIdx + 1}
                assetRevision={assetRevision}
                showFootLines={showFootLines}
              />
            ))}
          </group>
        );
      })}
    </group>
  );
}
