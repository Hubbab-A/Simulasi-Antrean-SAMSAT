import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { assetManager } from '../assets';
import type { LiveSimStats } from '../sim';
import type { SceneActorStore } from './actorStore';
import { ZONE_CENTERS, ZONE_WAITING_CHAIRS, TICKET_MACHINE_POS } from './layout';
import { ModelSlot, PersonSlot } from './SceneAssetPrimitives';
import { SITE_CONFIG } from './siteConfig';
import {
  createClockDialTexture,
  createExitSignTexture,
  createInfoBoardTexture,
  createKioskScreenTexture,
  createRoomPlaqueTexture,
  createSignTexture,
  createStnkProcedurePosterTexture,
  drawHallTvCanvas,
} from './textures';

const _tempObj = new THREE.Object3D();

/**
 * Plafon gypsum grid 60x60 cm + panel lampu LED emisif + maksimal 6 PointLight sungguhan,
 * detektor asap, dan AC kaset plafon.
 */
export function CeilingAndLights({
  hideRoofAndFront,
  assetRevision,
}: {
  hideRoofAndFront: boolean;
  assetRevision: number;
}) {
  const { interior, building } = SITE_CONFIG;
  const gridMeshRef = useRef<THREE.InstancedMesh>(null);
  const ledMeshRef = useRef<THREE.InstancedMesh>(null);

  // Hitung grid plafon 60x60 cm (jarak 0.6 m, sumbu X -13.8..13.8, Z -15.6..9.6)
  const { gridTransforms, ledPositions } = useMemo(() => {
    const grids: { x: number; z: number; sx: number; sz: number }[] = [];
    const minX = -14.1;
    const maxX = 14.1;
    const minZ = -16.2;
    const maxZ = 10.2;
    const width = maxX - minX;
    const depth = maxZ - minZ;

    // Garis grid X (memanjang sepanjang Z) setiap 0.6 m -> cukup 1.2 m visual strip atau 0.6 m tipis
    for (let x = minX; x <= maxX + 0.01; x += 0.6) {
      grids.push({ x, z: (minZ + maxZ) / 2, sx: 0.022, sz: depth });
    }
    // Garis grid Z (memanjang sepanjang X) setiap 0.6 m
    for (let z = minZ; z <= maxZ + 0.01; z += 0.6) {
      grids.push({ x: (minX + maxX) / 2, z, sx: width, sz: 0.022 });
    }

    // Panel lampu LED emisif ukuran 1.16 x 0.56 m tersusun grid rapi
    const leds: [number, number][] = [];
    for (const lx of [-11.4, -8.4, -5.4, -2.4, 0.6, 3.6, 6.6, 9.6, 12.6]) {
      for (const lz of [-14.4, -10.8, -5.4, -1.2, 3.0, 7.2]) {
        leds.push([lx, lz]);
      }
    }

    return { gridTransforms: grids, ledPositions: leds };
  }, []);

  useEffect(() => {
    if (hideRoofAndFront) return;
    const mesh = gridMeshRef.current;
    if (mesh) {
      gridTransforms.forEach((g, idx) => {
        _tempObj.position.set(g.x, interior.ceilingHeight - 0.008, g.z);
        _tempObj.rotation.set(0, 0, 0);
        _tempObj.scale.set(g.sx, 1, g.sz);
        _tempObj.updateMatrix();
        mesh.setMatrixAt(idx, _tempObj.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }

    const ledMesh = ledMeshRef.current;
    if (ledMesh) {
      ledPositions.forEach(([lx, lz], idx) => {
        _tempObj.position.set(lx, interior.ceilingHeight - 0.012, lz);
        _tempObj.rotation.set(0, 0, 0);
        _tempObj.scale.set(1, 1, 1);
        _tempObj.updateMatrix();
        ledMesh.setMatrixAt(idx, _tempObj.matrix);
      });
      ledMesh.instanceMatrix.needsUpdate = true;
      ledMesh.computeBoundingSphere();
    }
  }, [hideRoofAndFront, gridTransforms, ledPositions, interior.ceilingHeight]);

  return (
    <group>
      {/* MAKSIMAL 6 PointLight sungguhan untuk penerangan interior aula (tanpa bayangan agar ringan) */}
      {ZONE_CENTERS.map((cx, idx) => (
        <group key={idx}>
          <pointLight
            position={[cx, 4.15, -4.2]}
            intensity={hideRoofAndFront ? 1.4 : 4.2}
            distance={17}
            decay={1.45}
            color="#fffcf5"
            castShadow={false}
          />
          <pointLight
            position={[cx, 4.15, 4.6]}
            intensity={hideRoofAndFront ? 1.4 : 4.2}
            distance={17}
            decay={1.45}
            color="#f8fafc"
            castShadow={false}
          />
        </group>
      ))}

      {/* Plafon gypsum 60x60, panel LED emisif, AC kaset, dan detektor asap (disembunyikan pada Potong atap) */}
      {!hideRoofAndFront && (
        <group>
          {/* Pelat gypsum utama */}
          <mesh position={[0, interior.ceilingHeight + 0.04, (building.minZ + building.maxZ) / 2]}>
            <boxGeometry args={[28.4, 0.08, 26.4]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.92} />
          </mesh>

          {/* Rangka tee grid 60x60 cm */}
          <instancedMesh
            ref={gridMeshRef}
            args={[undefined, undefined, gridTransforms.length]}
          >
            <boxGeometry args={[1, 0.016, 1]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
          </instancedMesh>

          {/* Panel lampu LED emisif (tanpa PointLight tambahan) */}
          <instancedMesh
            ref={ledMeshRef}
            args={[undefined, undefined, ledPositions.length]}
          >
            <boxGeometry args={[1.14, 0.025, 0.54]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#f8fafc"
              emissiveIntensity={1.05}
              roughness={0.2}
            />
          </instancedMesh>

          {/* 6 unit AC Kaset Plafon di aula pelayanan */}
          {ZONE_CENTERS.map((cx, sIdx) =>
            [-2.4, 4.8].map((az, ai) => (
              <group key={`ac-cass-${sIdx}-${ai}`} position={[cx, interior.ceilingHeight - 0.05, az]}>
                <ModelSlot
                  role="prop:ac"
                  seed={sIdx * 2 + ai}
                  assetRevision={assetRevision}
                  fallback={
                    <group>
                      <mesh>
                        <boxGeometry args={[0.92, 0.09, 0.92]} />
                        <meshStandardMaterial color="#f1f5f9" roughness={0.45} />
                      </mesh>
                      <mesh position={[0, -0.046, 0]}>
                        <boxGeometry args={[0.64, 0.01, 0.64]} />
                        <meshStandardMaterial color="#cbd5e1" roughness={0.5} />
                      </mesh>
                      <mesh position={[0.35, -0.05, 0.35]}>
                        <sphereGeometry args={[0.02, 8, 8]} />
                        <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.85} />
                      </mesh>
                    </group>
                  }
                />
              </group>
            )),
          )}

          {/* Detektor asap plafon (aula & back-office) */}
          {[
            [-8.75, -0.6],
            [0, -0.6],
            [8.75, -0.6],
            [-8.75, 6.4],
            [0, 6.4],
            [8.75, 6.4],
            [0, -11.5],
          ].map(([dx, dz], idx) => (
            <group key={`smoke-${idx}`} position={[dx, interior.ceilingHeight - 0.025, dz]}>
              <mesh>
                <cylinderGeometry args={[0.075, 0.085, 0.045, 14]} />
                <meshStandardMaterial color="#f8fafc" roughness={0.4} />
              </mesh>
              <mesh position={[0.03, -0.025, 0]}>
                <sphereGeometry args={[0.012, 8, 8]} />
                <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.9} />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  );
}

/**
 * Jalur kuning pemandu lantai, wainscot dinding gelap, poster STNK, papan informasi,
 * jam dinding aktif, bendera corner, APAR, tanda EXIT bersinar, CCTV dalam, kipas dinding,
 * dispenser air, tempat sampah, rak brosur, dan TV layar datar penampil nomor antrean.
 */
export function HallDecorations({
  actorStore,
  liveStatsRef,
  assetRevision,
  hideRoofAndFront,
}: {
  actorStore: SceneActorStore;
  liveStatsRef: MutableRefObject<LiveSimStats>;
  assetRevision: number;
  hideRoofAndFront: boolean;
}) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const hourHandRef = useRef<THREE.Group>(null);
  const minuteHandRef = useRef<THREE.Group>(null);
  const eastHourHandRef = useRef<THREE.Group>(null);
  const eastMinuteHandRef = useRef<THREE.Group>(null);

  const posterTex = useMemo(() => createStnkProcedurePosterTexture(maxAnisotropy), [maxAnisotropy]);
  const infoBoardTex = useMemo(() => createInfoBoardTexture(maxAnisotropy), [maxAnisotropy]);
  const clockDialTex = useMemo(() => createClockDialTexture(maxAnisotropy), [maxAnisotropy]);
  const exitGlowTex = useMemo(() => createExitSignTexture(maxAnisotropy), [maxAnisotropy]);

  const { tvCanvas, tvTexture } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 416;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAnisotropy;
    return { tvCanvas: c, tvTexture: t };
  }, [maxAnisotropy]);

  const lastTvSigRef = useRef('');

  useEffect(() => {
    return () => {
      posterTex.dispose();
      infoBoardTex.dispose();
      clockDialTex.dispose();
      exitGlowTex.dispose();
      tvTexture.dispose();
    };
  }, [posterTex, infoBoardTex, clockDialTex, exitGlowTex, tvTexture]);

  // Putar jarum jam dinding & perbarui layar TV aula mengikuti waktu visual tV
  useFrame(() => {
    const tV = actorStore.visualTime;
    const exactMins = 8 * 60 + Math.max(0, tV);
    const minAngle = -((exactMins % 60) / 60) * Math.PI * 2;
    const hourAngle = -(((exactMins / 60) % 12) / 12) * Math.PI * 2;

    if (hourHandRef.current) hourHandRef.current.rotation.z = hourAngle;
    if (minuteHandRef.current) minuteHandRef.current.rotation.z = minAngle;
    if (eastHourHandRef.current) eastHourHandRef.current.rotation.z = hourAngle;
    if (eastMinuteHandRef.current) eastMinuteHandRef.current.rotation.z = minAngle;

    const activeCounts = [0, 1, 2].map(
      (s) =>
        actorStore.visualCounterOpen[s]?.filter(Boolean).length ??
        liveStatsRef.current.activeCountersPerStage[s] ??
        0,
    );
    const tvSig = `${Math.floor(tV)}|${actorStore.visualScreenVersion}|${activeCounts.join(',')}`;
    if (tvSig !== lastTvSigRef.current) {
      lastTvSigRef.current = tvSig;
      drawHallTvCanvas(
        tvCanvas,
        tV,
        actorStore.visualCalledNumbers,
        actorStore.visualQueueLengths,
        activeCounts,
      );
      tvTexture.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* JALUR KUNING PEMANDU (Tactile Paving Path) di lantai granit aula */}
      <group position={[0, 0.008, 0]}>
        {/* Dari pintu masuk tonjolan (-4.8, 10.5) menuju depan kios (-8.0, 8.22) */}
        <mesh position={[-4.8, 0, 9.35]} receiveShadow>
          <boxGeometry args={[0.36, 0.006, 2.4]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
        <mesh position={[-6.95, 0, 8.22]} receiveShadow>
          <boxGeometry args={[4.6, 0.006, 0.36]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
        {/* Dari sisi kios (-9.15, 8.22) menuju jalur utama z = 4.25 */}
        <mesh position={[-9.15, 0, 6.2]} receiveShadow>
          <boxGeometry args={[0.36, 0.006, 4.1]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
        {/* Jalur memanjang aula dari barat ke timur (z = 4.25) */}
        <mesh position={[-0.2, 0, 4.25]} receiveShadow>
          <boxGeometry args={[18.2, 0.006, 0.36]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
        {/* Sambungan dari jalur utama menuju pintu keluar (+4.8, 10.5) */}
        <mesh position={[7.2, 0, 6.2]} receiveShadow>
          <boxGeometry args={[0.36, 0.006, 4.1]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
        <mesh position={[6.0, 0, 8.2]} receiveShadow>
          <boxGeometry args={[2.76, 0.006, 0.36]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
        <mesh position={[4.8, 0, 9.35]} receiveShadow>
          <boxGeometry args={[0.36, 0.006, 2.4]} />
          <meshStandardMaterial color="#facc15" roughness={0.45} />
        </mesh>
      </group>

      {/* WAINSCOT DINDING BAWAH LEBIH GELAP (y = 0 .. 1.05) */}
      {[
        { x: -14.18, z: -5.8, d: 4.4 },
        { x: -14.18, z: 2.0, d: 2.8 },
        { x: -14.18, z: 8.8, d: 2.4 },
        { x: 14.18, z: -5.8, d: 4.4 },
        { x: 14.18, z: 2.0, d: 2.8 },
        { x: 14.18, z: 8.8, d: 2.4 },
      ].map((w, idx) => (
        <mesh key={`wainscot-side-${idx}`} position={[w.x, 0.52, w.z]} receiveShadow>
          <boxGeometry args={[0.04, 1.04, w.d]} />
          <meshStandardMaterial color="#334155" roughness={0.65} />
        </mesh>
      ))}
      <mesh position={[0, 0.52, -16.18]} receiveShadow>
        <boxGeometry args={[28.2, 1.04, 0.04]} />
        <meshStandardMaterial color="#475569" roughness={0.65} />
      </mesh>

      {/* PAPAN INFORMASI & POSTER TATA CARA PERPANJANGAN STNK */}
      <group position={[-14.15, 2.05, 2.0]} rotation={[0, Math.PI / 2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.65, 1.15, 0.05]} />
          <meshStandardMaterial color="#0f2942" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.03]}>
          <planeGeometry args={[1.56, 1.06]} />
          <meshStandardMaterial map={infoBoardTex} roughness={0.55} />
        </mesh>
      </group>
      <group position={[-14.15, 2.05, 8.85]} rotation={[0, Math.PI / 2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.96, 1.32, 0.04]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0, 0.025]}>
          <planeGeometry args={[0.9, 1.24]} />
          <meshStandardMaterial map={posterTex} roughness={0.55} />
        </mesh>
      </group>
      <group position={[14.15, 2.05, 8.85]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.96, 1.32, 0.04]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0, 0.025]}>
          <planeGeometry args={[0.9, 1.24]} />
          <meshStandardMaterial map={posterTex} roughness={0.55} />
        </mesh>
      </group>

      {/* JAM DINDING ANALOG AKTIF */}
      {[
        { pos: [-14.14, 3.55, 2.0] as [number, number, number], rotY: Math.PI / 2, hRef: hourHandRef, mRef: minuteHandRef },
        { pos: [14.14, 3.55, 2.0] as [number, number, number], rotY: -Math.PI / 2, hRef: eastHourHandRef, mRef: eastMinuteHandRef },
      ].map((clk, idx) => (
        <group key={`clock-${idx}`} position={clk.pos} rotation={[0, clk.rotY, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.06, 24]} />
            <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.032]}>
            <circleGeometry args={[0.27, 24]} />
            <meshStandardMaterial map={clockDialTex} roughness={0.45} />
          </mesh>
          <group ref={clk.hRef} position={[0, 0, 0.036]}>
            <mesh position={[0, 0.075, 0]}>
              <boxGeometry args={[0.022, 0.15, 0.008]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          </group>
          <group ref={clk.mRef} position={[0, 0, 0.04]}>
            <mesh position={[0, 0.105, 0]}>
              <boxGeometry args={[0.014, 0.21, 0.008]} />
              <meshStandardMaterial color="#dc2626" />
            </mesh>
          </group>
        </group>
      ))}

      {/* DUA BENDERA MERAH PUTIH DI SUDUT DEPAN AULA */}
      {[-13.5, 13.5].map((fx, idx) => (
        <group key={`indoor-flag-${idx}`} position={[fx, 0, 9.6]}>
          <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.22, 0.26, 0.12, 16]} />
            <meshStandardMaterial color="#78350f" roughness={0.5} />
          </mesh>
          <mesh position={[0, 1.35, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.028, 2.55, 12]} />
            <meshStandardMaterial color="#eab308" metalness={0.8} roughness={0.25} />
          </mesh>
          <mesh position={[0, 2.66, 0]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.2} />
          </mesh>
          <mesh position={[0.24, 2.08, 0]} rotation={[0, 0, -0.22]} castShadow>
            <boxGeometry args={[0.58, 0.42, 0.035]} />
            <meshStandardMaterial color="#dc2626" roughness={0.7} />
          </mesh>
          <mesh position={[0.26, 1.66, 0]} rotation={[0, 0, -0.18]} castShadow>
            <boxGeometry args={[0.56, 0.42, 0.035]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.7} />
          </mesh>
        </group>
      ))}

      {/* APAR (Alat Pemadam Api Ringan) */}
      {[
        [-14.0, 1.1, -6.2, Math.PI / 2],
        [14.0, 1.1, -6.2, -Math.PI / 2],
        [-14.0, 1.1, -10.8, Math.PI / 2],
      ].map(([ax, ay, az, rotY], idx) => (
        <group key={`apar-${idx}`} position={[ax, ay, az]} rotation={[0, rotY, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.095, 0.095, 0.56, 14]} />
            <meshStandardMaterial color="#dc2626" roughness={0.32} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0.31, 0]}>
            <cylinderGeometry args={[0.03, 0.04, 0.08, 10]} />
            <meshStandardMaterial color="#0f172a" metalness={0.6} />
          </mesh>
          <mesh position={[0.06, 0.2, 0.05]} rotation={[0, 0, -0.3]}>
            <cylinderGeometry args={[0.015, 0.015, 0.32, 8]} />
            <meshStandardMaterial color="#1e293b" />
          </mesh>
        </group>
      ))}

      {/* TANDA EXIT BERSINAR HIJAU (emissive, di atas pintu keluar +4.8 & pintu darurat) */}
      {!hideRoofAndFront && (
        <group position={[4.8, 3.1, 10.2]}>
          <mesh>
            <boxGeometry args={[0.68, 0.28, 0.08]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh position={[0, 0, -0.045]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.62, 0.23]} />
            <meshStandardMaterial
              map={exitGlowTex}
              emissive="#ffffff"
              emissiveMap={exitGlowTex}
              emissiveIntensity={0.85}
              roughness={0.3}
            />
          </mesh>
        </group>
      )}
      <group position={[14.08, 2.52, -12.0]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh>
          <boxGeometry args={[0.68, 0.28, 0.08]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
        <mesh position={[0, 0, 0.045]}>
          <planeGeometry args={[0.62, 0.23]} />
          <meshStandardMaterial
            map={exitGlowTex}
            emissive="#ffffff"
            emissiveMap={exitGlowTex}
            emissiveIntensity={0.85}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* CCTV INTERIOR & KIPAS DINDING */}
      {[
        [-13.9, 3.85, 9.8, 2.4],
        [13.9, 3.85, 9.8, -2.4],
        [-13.9, 3.85, -7.6, 0.8],
        [13.9, 3.85, -7.6, -0.8],
      ].map(([cx, cy, cz, rotY], idx) => (
        <group key={`indoor-cctv-${idx}`} position={[cx, cy, cz]} rotation={[0, rotY, 0]}>
          <mesh>
            <cylinderGeometry args={[0.09, 0.11, 0.06, 14]} />
            <meshStandardMaterial color="#f8fafc" roughness={0.35} />
          </mesh>
          <mesh position={[0, -0.05, 0]}>
            <sphereGeometry args={[0.075, 12, 10]} />
            <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.3} />
          </mesh>
        </group>
      ))}
      {/* Kipas dinding pada pilar timur & barat */}
      {[
        [-14.05, 3.05, -4.8, Math.PI / 2],
        [14.05, 3.05, -4.8, -Math.PI / 2],
      ].map(([fx, fy, fz, rotY], idx) => (
        <group key={`fan-${idx}`} position={[fx, fy, fz]} rotation={[0, rotY, 0]}>
          <mesh position={[0, 0, 0.12]} rotation={[0.35, 0, 0]}>
            <cylinderGeometry args={[0.26, 0.26, 0.06, 16]} />
            <meshStandardMaterial color="#334155" wireframe />
          </mesh>
          <mesh position={[0, 0.02, 0.04]}>
            <boxGeometry args={[0.12, 0.14, 0.16]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* DISPENSER AIR & TEMPAT SAMPAH AULA */}
      <group position={[13.35, 0, 4.2]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 1.0, 0.42]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.22, 0]} castShadow>
          <cylinderGeometry args={[0.15, 0.15, 0.44, 14]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.6} roughness={0.15} />
        </mesh>
      </group>
      {[
        [13.3, 0, 8.8],
        [-13.3, 0, 3.8],
      ].map(([bx, by, bz], idx) => (
        <group key={`bin-${idx}`} position={[bx, by, bz]}>
          <ModelSlot
            role="prop:bin"
            seed={idx}
            assetRevision={assetRevision}
            fallback={
              <group>
                <mesh position={[-0.18, 0.34, 0]} castShadow>
                  <boxGeometry args={[0.3, 0.68, 0.34]} />
                  <meshStandardMaterial color="#16a34a" roughness={0.5} />
                </mesh>
                <mesh position={[0.18, 0.34, 0]} castShadow>
                  <boxGeometry args={[0.3, 0.68, 0.34]} />
                  <meshStandardMaterial color="#eab308" roughness={0.5} />
                </mesh>
              </group>
            }
          />
        </group>
      ))}

      {/* TANAMAN POT DALAM RUANGAN (aman dari koridor pintu masuk -4.8 & keluar +4.8) */}
      {[
        [-12.6, 0, 9.6],
        [12.6, 0, 9.6],
        [-6.4, 0, 9.5],
        [0, 0, 9.6],
        [6.4, 0, 9.5],
        [-13.3, 0, -7.2],
        [13.3, 0, -7.2],
      ].map(([px, py, pz], idx) => (
        <group key={`plant-${idx}`} position={[px, py, pz]}>
          <ModelSlot
            role="prop:plant"
            seed={idx}
            assetRevision={assetRevision}
            fallback={
              <group>
                <mesh position={[0, 0.24, 0]} castShadow>
                  <cylinderGeometry args={[0.24, 0.17, 0.48, 12]} />
                  <meshStandardMaterial color="#78350f" roughness={0.75} />
                </mesh>
                <mesh position={[0, 0.72, 0]} castShadow>
                  <sphereGeometry args={[0.36, 12, 10]} />
                  <meshStandardMaterial color="#15803d" roughness={0.75} />
                </mesh>
                <mesh position={[0.12, 0.96, -0.06]} castShadow>
                  <sphereGeometry args={[0.24, 10, 8]} />
                  <meshStandardMaterial color="#16a34a" roughness={0.75} />
                </mesh>
              </group>
            }
          />
        </group>
      ))}

      {/* RAK BROSUR DI SAMPING MEJA INFORMASI (-2.0, 8.5) */}
      <group position={[-0.6, 0, 8.5]} rotation={[0, 0.2, 0]}>
        <mesh position={[0, 0.68, 0]} castShadow>
          <boxGeometry args={[0.52, 1.36, 0.32]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
        </mesh>
        {[0.48, 0.78, 1.08].map((ry, ri) => (
          <mesh key={ri} position={[0, ry, 0.14]} rotation={[-0.25, 0, 0]}>
            <boxGeometry args={[0.42, 0.22, 0.04]} />
            <meshStandardMaterial color={ri % 2 === 0 ? '#bae6fd' : '#fef08a'} roughness={0.6} />
          </mesh>
        ))}
      </group>

      {/* TV LAYAR DATAR PENAMPIL NOMOR ANTREAN */}
      <group position={[5.6, 0, 4.65]}>
        <mesh position={[0, 0.04, 0]} castShadow>
          <boxGeometry args={[0.85, 0.08, 0.52]} />
          <meshStandardMaterial color="#0f172a" metalness={0.5} />
        </mesh>
        <mesh position={[-0.28, 0.95, 0]} castShadow>
          <cylinderGeometry args={[0.03, 0.03, 1.85, 10]} />
          <meshStandardMaterial color="#334155" metalness={0.6} />
        </mesh>
        <mesh position={[0.28, 0.95, 0]} castShadow>
          <cylinderGeometry args={[0.03, 0.03, 1.85, 10]} />
          <meshStandardMaterial color="#334155" metalness={0.6} />
        </mesh>
        <mesh position={[0, 1.88, 0]} castShadow>
          <boxGeometry args={[1.68, 0.96, 0.08]} />
          <meshStandardMaterial color="#090d16" roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.88, 0.045]}>
          <planeGeometry args={[1.58, 0.86]} />
          <meshStandardMaterial
            map={tvTexture}
            emissive="#ffffff"
            emissiveMap={tvTexture}
            emissiveIntensity={0.65}
            roughness={0.25}
          />
        </mesh>
      </group>
      <group position={[14.12, 2.45, 2.0]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.82, 1.04, 0.07]} />
          <meshStandardMaterial color="#090d16" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.04]}>
          <planeGeometry args={[1.72, 0.94]} />
          <meshStandardMaterial
            map={tvTexture}
            emissive="#ffffff"
            emissiveMap={tvTexture}
            emissiveIntensity={0.65}
            roughness={0.25}
          />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Kios pengambil nomor antrean (-8.0, 7.5), Meja Informasi (-2.0, 8.5) + petugas sapa, dan kursi tunggu.
 */
export function KioskAndWaitingHall({
  assetRevision,
}: {
  assetRevision: number;
}) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);
  const kioskScreenTex = useMemo(() => createKioskScreenTexture(maxAnisotropy), [maxAnisotropy]);
  const ticketHeaderTex = useMemo(
    () => createSignTexture('AMBIL NOMOR', '#1d4ed8', '#ffffff', maxAnisotropy),
    [maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      kioskScreenTex.dispose();
      ticketHeaderTex.dispose();
    };
  }, [kioskScreenTex, ticketHeaderTex]);

  const customWaitingChair = useMemo(() => {
    void assetRevision;
    return assetManager.getModel('prop:waitingChair', 0);
  }, [assetRevision]);

  const benchClusters = useMemo(
    () => [
      { x: -11.4, z: 5.8, seats: 4 },
      { x: -11.4, z: 7.4, seats: 4 },
      { x: -3.2, z: 5.6, seats: 3 },
      { x: -3.2, z: 6.9, seats: 3 },
      { x: 2.6, z: 5.6, seats: 3 },
      { x: 2.6, z: 6.9, seats: 3 },
      { x: 11.2, z: 5.8, seats: 4 },
      { x: 11.2, z: 7.4, seats: 4 },
    ],
    [],
  );

  const seatMeshRef = useRef<THREE.InstancedMesh>(null);
  const backMeshRef = useRef<THREE.InstancedMesh>(null);
  const legMeshRef = useRef<THREE.InstancedMesh>(null);
  const beamMeshRef = useRef<THREE.InstancedMesh>(null);

  const seatInstances = useMemo(() => {
    const seats: { x: number; z: number; rotY: number; isZoneChair: boolean }[] = [];
    for (let s = 0; s < 3; s++) {
      for (const ch of ZONE_WAITING_CHAIRS[s] ?? []) {
        seats.push({ x: ch.x, z: ch.z, rotY: ch.rotY, isZoneChair: true });
      }
    }
    for (const c of benchClusters) {
      const startX = c.x - ((c.seats - 1) * 0.56) / 2;
      for (let i = 0; i < c.seats; i++) {
        seats.push({ x: startX + i * 0.56, z: c.z, rotY: Math.PI, isZoneChair: false });
      }
    }
    return seats;
  }, [benchClusters]);

  const zoneChairCount = useMemo(
    () => seatInstances.filter((s) => s.isZoneChair).length,
    [seatInstances],
  );

  useEffect(() => {
    if (customWaitingChair) return;
    const seatMesh = seatMeshRef.current;
    const backMesh = backMeshRef.current;
    const legMesh = legMeshRef.current;
    const beamMesh = beamMeshRef.current;
    if (!seatMesh || !backMesh || !legMesh || !beamMesh) return;

    const matSeat = new THREE.Matrix4();
    const matBack = new THREE.Matrix4();
    const matRotY = new THREE.Matrix4();
    const matTilt = new THREE.Matrix4().makeRotationX(-0.12);
    const matBackOffset = new THREE.Matrix4().makeTranslation(0, 0.24, -0.21);

    let legIdx = 0;
    seatInstances.forEach((s, i) => {
      matRotY.makeRotationY(s.rotY);
      matSeat.makeTranslation(s.x, 0.44, s.z).multiply(matRotY);
      seatMesh.setMatrixAt(i, matSeat);

      // Sandaran berada di belakang (-Z lokal saat rotY=0) sehingga tetap cocok untuk rotY mana pun
      matBack.copy(matSeat).multiply(matBackOffset).multiply(matTilt);
      backMesh.setMatrixAt(i, matBack);

      if (s.isZoneChair) {
        _tempObj.position.set(s.x, 0.22, s.z);
        _tempObj.rotation.set(0, s.rotY, 0);
        _tempObj.scale.set(1, 1, 1);
        _tempObj.updateMatrix();
        legMesh.setMatrixAt(legIdx++, _tempObj.matrix);
      }
    });
    seatMesh.instanceMatrix.needsUpdate = true;
    backMesh.instanceMatrix.needsUpdate = true;
    legMesh.instanceMatrix.needsUpdate = true;
    seatMesh.computeBoundingSphere();
    backMesh.computeBoundingSphere();
    legMesh.computeBoundingSphere();

    benchClusters.forEach((c, i) => {
      const w = c.seats * 0.56;
      _tempObj.position.set(c.x, 0.21, c.z);
      _tempObj.rotation.set(0, 0, 0);
      _tempObj.scale.set(w, 1, 1);
      _tempObj.updateMatrix();
      beamMesh.setMatrixAt(i, _tempObj.matrix);
    });
    beamMesh.instanceMatrix.needsUpdate = true;
    beamMesh.computeBoundingSphere();
  }, [customWaitingChair, seatInstances, benchClusters, zoneChairCount]);

  return (
    <group>
      {/* MESIN PENGAMBIL NOMOR ANTREAN REALISTIS di [-7.9, 8.4] */}
      <group position={[TICKET_MACHINE_POS[0], 0, TICKET_MACHINE_POS[1]]}>
        {/* Alas baja */}
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.68, 0.08, 0.62]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
        </mesh>
        {/* Bodi utama biru SAMSAT */}
        <mesh position={[0, 0.64, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 1.14, 0.44]} />
          <meshStandardMaterial color="#1e40af" roughness={0.35} metalness={0.2} />
        </mesh>
        {/* Celah printer struk tiket + kertas struk */}
        <mesh position={[0, 0.88, 0.225]}>
          <boxGeometry args={[0.22, 0.045, 0.03]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
        <mesh position={[0, 0.85, 0.25]} rotation={[0.35, 0, 0]}>
          <boxGeometry args={[0.1, 0.09, 0.006]} />
          <meshStandardMaterial color="#ffffff" />
        </mesh>
        {/* Kepala layar sentuh miring ke arah pintu masuk (+Z) */}
        <group position={[0, 1.38, 0.02]} rotation={[-0.38, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.52, 0.62, 0.14]} />
            <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.074]}>
            <planeGeometry args={[0.44, 0.54]} />
            <meshStandardMaterial
              map={kioskScreenTex}
              emissive="#ffffff"
              emissiveMap={kioskScreenTex}
              emissiveIntensity={0.65}
              roughness={0.25}
            />
          </mesh>
        </group>
        {/* Lampu indikator status aktif di puncak + papan AMBIL NOMOR */}
        <mesh position={[0, 1.72, -0.06]}>
          <cylinderGeometry args={[0.04, 0.04, 0.06, 12]} />
          <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={0.8} />
        </mesh>
        <mesh position={[0, 2.02, 0]}>
          <planeGeometry args={[1.1, 0.34]} />
          <meshStandardMaterial
            map={ticketHeaderTex}
            emissive="#ffffff"
            emissiveMap={ticketHeaderTex}
            emissiveIntensity={0.45}
            side={THREE.DoubleSide}
            roughness={0.4}
          />
        </mesh>
      </group>

      {/* MEJA INFORMASI & PETUGAS SAPA di [-2.0, 8.5] */}
      <group position={[SITE_CONFIG.interior.infoDeskPos[0], 0, SITE_CONFIG.interior.infoDeskPos[1]]}>
        <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.8, 0.96, 0.64]} />
          <meshStandardMaterial color="#f1f5f9" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.98, 0]} castShadow>
          <boxGeometry args={[1.88, 0.06, 0.72]} />
          <meshStandardMaterial color="#1e3a5f" roughness={0.4} />
        </mesh>
        {/* Strip aksen marun di depan meja informasi */}
        <mesh position={[0, 0.72, 0.325]}>
          <boxGeometry args={[1.64, 0.16, 0.02]} />
          <meshStandardMaterial color="#7f1d1d" roughness={0.45} />
        </mesh>
        {/* Monitor kecil di meja informasi */}
        <mesh position={[0.42, 1.18, -0.05]} rotation={[0, -0.2, 0]} castShadow>
          <boxGeometry args={[0.42, 0.28, 0.035]} />
          <meshStandardMaterial color="#0f172a" emissive="#0284c7" emissiveIntensity={0.35} />
        </mesh>
        {/* Kursi & Petugas Meja Informasi (duduk diam menghadap pintu masuk +Z) */}
        <ModelSlot
          role="prop:chair"
          seed={77}
          assetRevision={assetRevision}
          position={[0, 0, -0.68]}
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
            </group>
          }
        />
        <PersonSlot
          role="staff"
          seed={77}
          desiredAnim="sitIdle"
          assetRevision={assetRevision}
          position={[0, 0, -0.68]}
          rotationY={0}
        />
      </group>

      {/* KURSI TUNGGU 3 ZONA (48 kursi di sepanjang jalur zona + bangku lobi depan) */}
      {customWaitingChair ? (
        seatInstances.map((s, idx) => (
          <ModelSlot
            key={`wc-${idx}`}
            role="prop:waitingChair"
            seed={idx}
            assetRevision={assetRevision}
            position={[s.x, 0, s.z]}
            rotation={[0, s.rotY, 0]}
          />
        ))
      ) : (
        <group>
          <instancedMesh
            ref={seatMeshRef}
            args={[undefined, undefined, seatInstances.length]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.46, 0.06, 0.44]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.45} metalness={0.15} />
          </instancedMesh>
          <instancedMesh
            ref={backMeshRef}
            args={[undefined, undefined, seatInstances.length]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.46, 0.42, 0.055]} />
            <meshStandardMaterial color="#1e40af" roughness={0.45} metalness={0.15} />
          </instancedMesh>
          <instancedMesh
            ref={legMeshRef}
            args={[undefined, undefined, zoneChairCount]}
            castShadow
          >
            <cylinderGeometry args={[0.035, 0.05, 0.42, 8]} />
            <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
          </instancedMesh>
          <instancedMesh
            ref={beamMeshRef}
            args={[undefined, undefined, benchClusters.length]}
            castShadow
          >
            <boxGeometry args={[1, 0.42, 0.1]} />
            <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.3} />
          </instancedMesh>
        </group>
      )}
    </group>
  );
}

/**
 * Tiang pembatas antrean & pita merah (InstancedMesh) untuk 12 slot lurus per zona,
 * serta garis indikator kepadatan lantai tipis di tiap koridor antrean.
 */
export function QueueStanchionsAndStrips({
  actorStore,
}: {
  actorStore: SceneActorStore;
}) {
  const postMeshRef = useRef<THREE.InstancedMesh>(null);
  const beltMeshRef = useRef<THREE.InstancedMesh>(null);
  const stripMatRefs = useRef<(THREE.MeshStandardMaterial | null)[]>([null, null, null]);

  const _green = useMemo(() => new THREE.Color('#22c55e'), []);
  const _yellow = useMemo(() => new THREE.Color('#eab308'), []);
  const _red = useMemo(() => new THREE.Color('#ef4444'), []);

  const { posts, belts } = useMemo(() => {
    const p: [number, number][] = [];
    const b: { x: number; z: number; len: number }[] = [];
    const zMarks = [-5.7, -4.1, -2.5, -0.9, 0.7, 2.3, 3.5];

    for (const cx of ZONE_CENTERS) {
      for (const side of [-0.62, 0.62]) {
        for (let i = 0; i < zMarks.length; i++) {
          p.push([cx + side, zMarks[i]]);
          if (i < zMarks.length - 1) {
            const z0 = zMarks[i];
            const z1 = zMarks[i + 1];
            b.push({ x: cx + side, z: (z0 + z1) / 2, len: z1 - z0 });
          }
        }
      }
    }
    return { posts: p, belts: b };
  }, []);

  useEffect(() => {
    const postMesh = postMeshRef.current;
    const beltMesh = beltMeshRef.current;
    if (!postMesh || !beltMesh) return;

    posts.forEach(([x, z], i) => {
      _tempObj.position.set(x, 0.46, z);
      _tempObj.rotation.set(0, 0, 0);
      _tempObj.scale.set(1, 1, 1);
      _tempObj.updateMatrix();
      postMesh.setMatrixAt(i, _tempObj.matrix);
    });
    postMesh.instanceMatrix.needsUpdate = true;
    postMesh.computeBoundingSphere();

    belts.forEach((belt, i) => {
      _tempObj.position.set(belt.x, 0.84, belt.z);
      _tempObj.rotation.set(0, 0, 0);
      _tempObj.scale.set(1, 1, belt.len);
      _tempObj.updateMatrix();
      beltMesh.setMatrixAt(i, _tempObj.matrix);
    });
    beltMesh.instanceMatrix.needsUpdate = true;
    beltMesh.computeBoundingSphere();
  }, [posts, belts]);

  useFrame((_, delta) => {
    const alpha = 1 - Math.exp(-5 * Math.min(delta, 0.1));
    for (let i = 0; i < 3; i++) {
      const mat = stripMatRefs.current[i];
      if (!mat) continue;
      const q = actorStore.visualQueueLengths[i] ?? 0;
      const target = q >= 10 ? _red : q >= 5 ? _yellow : _green;
      mat.color.lerp(target, alpha);
    }
  });

  return (
    <group>
      {/* Tiang stainless pembatas antrean */}
      <instancedMesh ref={postMeshRef} args={[undefined, undefined, posts.length]} castShadow>
        <cylinderGeometry args={[0.028, 0.045, 0.92, 10]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
      </instancedMesh>
      {/* Pita merah pembatas antrean */}
      <instancedMesh ref={beltMeshRef} args={[undefined, undefined, belts.length]}>
        <boxGeometry args={[0.02, 0.05, 1]} />
        <meshStandardMaterial color="#991b1b" roughness={0.6} />
      </instancedMesh>

      {/* Garis tipis indikator kepadatan lantai per zona (menggantikan blok lantai warna besar) */}
      {ZONE_CENTERS.map((cx, sIdx) => (
        <mesh key={`density-strip-${sIdx}`} position={[cx, 0.008, -1.1]} receiveShadow>
          <boxGeometry args={[0.24, 0.005, 9.2]} />
          <meshStandardMaterial
            ref={(el) => {
              stripMatRefs.current[sIdx] = el;
            }}
            color="#22c55e"
            roughness={0.45}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Kantor belakang (z = -16 .. -8):
 * - Bullpen terbuka di tengah dengan deretan meja kerja, PC, lemari arsip, rak dokumen, dispenser, dan staf
 * - 5 Ruangan tertutup (Ruang Kepala, Ruang Server dgn LED berkedip, Ruang Arsip, Pantry, Toilet)
 *   dengan pintu tertutup + plakat nama ruangan, terlihat utuh dari mode Potong atap.
 */
export function BackOfficeProps({ assetRevision }: { assetRevision: number }) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const ledMatsRef = useRef<(THREE.MeshStandardMaterial | null)[]>([]);

  const plaques = useMemo(
    () => ({
      kepala: createRoomPlaqueTexture('RUANG KEPALA', maxAnisotropy),
      server: createRoomPlaqueTexture('RUANG SERVER', maxAnisotropy),
      arsip: createRoomPlaqueTexture('RUANG ARSIP', maxAnisotropy),
      pantry: createRoomPlaqueTexture('PANTRY', maxAnisotropy),
      toilet: createRoomPlaqueTexture('TOILET', maxAnisotropy),
    }),
    [maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      Object.values(plaques).forEach((t) => t.dispose());
    };
  }, [plaques]);

  // Animasi LED berkedip pada rak server di Ruang Server
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    ledMatsRef.current.forEach((mat, idx) => {
      if (!mat) return;
      const blink = Math.sin(t * (4 + (idx % 5) * 1.9) + idx * 1.3) > -0.15;
      const hex = blink ? (idx % 3 === 0 ? 0x38bdf8 : 0x22c55e) : 0x0f172a;
      mat.color.setHex(hex);
      mat.emissive.setHex(blink ? hex : 0x000000);
    });
  });

  const closedDoors: {
    x: number;
    tex: THREE.CanvasTexture;
    steel?: boolean;
  }[] = [
    { x: -11.4, tex: plaques.kepala },
    { x: -8.4, tex: plaques.server, steel: true },
    { x: -5.7, tex: plaques.arsip },
    { x: 7.4, tex: plaques.pantry },
    { x: 11.4, tex: plaques.toilet },
  ];

  return (
    <group>
      {/* PINTU TERTUTUP & PLAKAT NAMA RUANGAN DI GARIS z = -12.7 */}
      {closedDoors.map((d, idx) => (
        <group key={`room-door-${idx}`} position={[d.x, 0, -12.61]}>
          <mesh position={[0, 1.08, 0]} castShadow>
            <boxGeometry args={[0.92, 2.16, 0.06]} />
            <meshStandardMaterial
              color={d.steel ? '#475569' : '#78350f'}
              roughness={d.steel ? 0.35 : 0.6}
              metalness={d.steel ? 0.45 : 0.05}
            />
          </mesh>
          <mesh position={[0.35, 1.02, 0.05]}>
            <boxGeometry args={[0.12, 0.03, 0.05]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.8} />
          </mesh>
          <mesh position={[0, 2.34, 0.02]}>
            <planeGeometry args={[0.88, 0.26]} />
            <meshStandardMaterial map={d.tex} roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* 1. BULLPEN TERBUKA TENGAH (x = -4.2 .. +5.2, z = -16.0 .. -10.6) */}
      {[
        { x: -2.2, z: -13.6, rotY: 0, staffSeed: 201 },
        { x: 0.4, z: -13.6, rotY: 0, staffSeed: 202 },
        { x: -2.2, z: -11.8, rotY: Math.PI, staffSeed: 203 },
        { x: 0.4, z: -11.8, rotY: Math.PI, staffSeed: 204 },
      ].map((desk, idx) => (
        <group key={`bullpen-desk-${idx}`} position={[desk.x, 0, desk.z]} rotation={[0, desk.rotY, 0]}>
          <ModelSlot
            role="prop:desk"
            seed={idx}
            assetRevision={assetRevision}
            fallback={
              <group>
                <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
                  <boxGeometry args={[1.45, 0.05, 0.72]} />
                  <meshStandardMaterial color="#d6d3cb" roughness={0.55} />
                </mesh>
                {[-0.65, 0.65].map((lx, li) => (
                  <mesh key={li} position={[lx, 0.37, 0]} castShadow>
                    <boxGeometry args={[0.06, 0.74, 0.64]} />
                    <meshStandardMaterial color="#475569" roughness={0.5} />
                  </mesh>
                ))}
              </group>
            }
          />
          {/* Monitor PC & keyboard */}
          <ModelSlot
            role="prop:monitor"
            seed={idx}
            assetRevision={assetRevision}
            position={[0, 0.77, -0.14]}
            fallback={
              <group>
                <mesh position={[0, 0.22, 0]} castShadow>
                  <boxGeometry args={[0.52, 0.32, 0.035]} />
                  <meshStandardMaterial color="#0f172a" emissive="#0369a1" emissiveIntensity={0.4} />
                </mesh>
                <mesh position={[0, 0.06, 0]}>
                  <cylinderGeometry args={[0.03, 0.05, 0.12, 8]} />
                  <meshStandardMaterial color="#334155" />
                </mesh>
                <mesh position={[0, 0.015, 0.24]}>
                  <boxGeometry args={[0.38, 0.02, 0.14]} />
                  <meshStandardMaterial color="#1e293b" />
                </mesh>
              </group>
            }
          />
          {/* Kursi kerja + Petugas back-office */}
          <ModelSlot
            role="prop:chair"
            seed={idx}
            assetRevision={assetRevision}
            position={[0, 0, 0.56]}
            fallback={
              <mesh position={[0, 0.45, 0]} castShadow>
                <boxGeometry args={[0.48, 0.07, 0.46]} />
                <meshStandardMaterial color="#1e293b" roughness={0.6} />
              </mesh>
            }
          />
          <PersonSlot
            role="staff"
            seed={desk.staffSeed}
            desiredAnim="sitIdle"
            assetRevision={assetRevision}
            position={[0, 0, 0.56]}
            rotationY={Math.PI}
          />
        </group>
      ))}

      {/* Lemari arsip, rak dokumen & dispenser di sisi timur bullpen (x = 3.2..4.8) */}
      {[3.1, 4.1].map((cx, ci) => (
        <group key={`bullpen-cab-${ci}`} position={[cx, 0, -15.6]}>
          <ModelSlot
            role="prop:cabinet"
            seed={ci}
            assetRevision={assetRevision}
            fallback={
              <group>
                <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.88, 1.9, 0.48]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.35} roughness={0.45} />
                </mesh>
                <mesh position={[0, 1.4, 0.245]}>
                  <boxGeometry args={[0.78, 0.03, 0.01]} />
                  <meshStandardMaterial color="#334155" />
                </mesh>
                <mesh position={[0, 0.95, 0.245]}>
                  <boxGeometry args={[0.78, 0.03, 0.01]} />
                  <meshStandardMaterial color="#334155" />
                </mesh>
              </group>
            }
          />
        </group>
      ))}
      {/* Dispenser air petugas */}
      <group position={[4.85, 0, -15.5]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[0.42, 1.0, 0.42]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        <mesh position={[0, 1.22, 0]}>
          <cylinderGeometry args={[0.15, 0.15, 0.44, 14]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.6} />
        </mesh>
      </group>

      {/* 2. RUANG KEPALA (x = -14.2 .. -9.8, z = -16.2 .. -12.7) */}
      <group position={[-12.0, 0, -14.5]}>
        {/* Meja eksekutif */}
        <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.9, 0.76, 0.85]} />
          <meshStandardMaterial color="#5c2d16" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.94, -0.1]} castShadow>
          <boxGeometry args={[0.56, 0.34, 0.04]} />
          <meshStandardMaterial color="#0f172a" emissive="#0284c7" emissiveIntensity={0.35} />
        </mesh>
        {/* Kursi pimpinan */}
        <mesh position={[0, 0.55, -0.75]} castShadow>
          <boxGeometry args={[0.6, 0.95, 0.52]} />
          <meshStandardMaterial color="#1e293b" roughness={0.5} />
        </mesh>
        {/* 2 Kursi tamu */}
        {[-0.5, 0.5].map((gx, gi) => (
          <mesh key={gi} position={[gx, 0.42, 0.82]} castShadow>
            <boxGeometry args={[0.46, 0.84, 0.46]} />
            <meshStandardMaterial color="#334155" roughness={0.6} />
          </mesh>
        ))}
        {/* Lemari kredenza & tanaman pojok */}
        <mesh position={[-1.65, 0.85, -1.1]} castShadow>
          <boxGeometry args={[0.55, 1.7, 1.0]} />
          <meshStandardMaterial color="#78350f" roughness={0.5} />
        </mesh>
      </group>

      {/* 3. RUANG SERVER (x = -9.8 .. -7.0, z = -16.2 .. -12.7) dengan LED berkedip */}
      <group position={[-8.4, 0, -14.7]}>
        {[-0.78, 0, 0.78].map((rx, ri) => (
          <group key={`rack-${ri}`} position={[rx, 0, -0.5]}>
            <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.64, 2.1, 0.82]} />
              <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.35} />
            </mesh>
            {/* Panel rak & lampu LED berkedip */}
            {[0.45, 0.85, 1.25, 1.65].map((ly, li) => {
              const ledIdx = ri * 4 + li;
              return (
                <group key={li} position={[0, ly, 0.42]}>
                  <mesh>
                    <boxGeometry args={[0.54, 0.24, 0.02]} />
                    <meshStandardMaterial color="#1e293b" metalness={0.5} />
                  </mesh>
                  <mesh position={[-0.18, 0, 0.015]}>
                    <boxGeometry args={[0.045, 0.045, 0.01]} />
                    <meshStandardMaterial
                      ref={(el) => {
                        ledMatsRef.current[ledIdx] = el;
                      }}
                      color="#22c55e"
                      emissive="#22c55e"
                      emissiveIntensity={0.85}
                    />
                  </mesh>
                </group>
              );
            })}
          </group>
        ))}
        {/* AC split khusus ruang server */}
        <mesh position={[0, 2.85, -1.35]}>
          <boxGeometry args={[0.95, 0.28, 0.22]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>
      </group>

      {/* 4. RUANG ARSIP (x = -7.0 .. -4.4, z = -16.2 .. -12.7) */}
      <group position={[-5.7, 0, -14.5]}>
        {[-0.85, 0.85].map((sx, si) => (
          <group key={`arch-${si}`} position={[sx, 0, -0.25]}>
            <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.52, 2.1, 2.3]} />
              <meshStandardMaterial color="#64748b" metalness={0.35} roughness={0.5} />
            </mesh>
            {/* Tumpukan boks arsip warna-warni di rak */}
            {[0.4, 0.95, 1.5].map((by, bi) => (
              <mesh key={bi} position={[0, by, 0]}>
                <boxGeometry args={[0.46, 0.32, 2.1]} />
                <meshStandardMaterial
                  color={bi === 0 ? '#1d4ed8' : bi === 1 ? '#d97706' : '#f1f5f9'}
                  roughness={0.75}
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* 5. PANTRY (x = +5.4 .. +9.4, z = -16.2 .. -12.7) */}
      <group position={[7.4, 0, -14.5]}>
        {/* Meja dapur & bak cuci */}
        <mesh position={[0, 0.45, -1.15]} castShadow receiveShadow>
          <boxGeometry args={[2.6, 0.9, 0.65]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.91, -1.15]}>
          <boxGeometry args={[2.65, 0.04, 0.68]} />
          <meshStandardMaterial color="#334155" roughness={0.35} />
        </mesh>
        <mesh position={[-0.6, 0.94, -1.15]}>
          <boxGeometry args={[0.56, 0.04, 0.42]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.2} />
        </mesh>
        {/* Kulkas mini & meja makan kecil */}
        <mesh position={[1.45, 0.72, -1.1]} castShadow>
          <boxGeometry args={[0.58, 1.44, 0.58]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.3} roughness={0.35} />
        </mesh>
        <mesh position={[-0.4, 0.38, 0.55]} castShadow>
          <cylinderGeometry args={[0.45, 0.45, 0.76, 16]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.5} />
        </mesh>
      </group>

      {/* 6. TOILET (x = +9.4 .. +14.2, z = -16.2 .. -12.7) */}
      <group position={[11.8, 0, -14.5]}>
        {/* 2 Bilik toilet */}
        {[-1.25, 0.0].map((tx, ti) => (
          <group key={`wc-${ti}`} position={[tx, 0, -0.95]}>
            <mesh position={[0.62, 0.95, 0]} castShadow>
              <boxGeometry args={[0.06, 1.9, 1.35]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.22, -0.35]} castShadow>
              <cylinderGeometry args={[0.2, 0.16, 0.44, 12]} />
              <meshStandardMaterial color="#ffffff" roughness={0.2} />
            </mesh>
            <mesh position={[0, 0.58, -0.52]} castShadow>
              <boxGeometry args={[0.38, 0.36, 0.18]} />
              <meshStandardMaterial color="#ffffff" roughness={0.2} />
            </mesh>
          </group>
        ))}
        {/* Meja wastafel & cermin */}
        <mesh position={[1.45, 0.42, -0.5]} castShadow>
          <boxGeometry args={[0.6, 0.84, 1.8]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.35} />
        </mesh>
        <mesh position={[1.76, 1.38, -0.5]}>
          <boxGeometry args={[0.04, 0.88, 1.5]} />
          <meshStandardMaterial color="#bae6fd" metalness={0.85} roughness={0.08} />
        </mesh>
      </group>
    </group>
  );
}
