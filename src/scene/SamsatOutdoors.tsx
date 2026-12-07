import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { assetManager, type MaterialRole, type MaterialTextureSet } from '../assets';
import { PARKING_SLOTS, SITE_CONFIG } from './siteConfig';
import {
  createCorrugatedZincTexture,
  createParkingSignTexture,
  createProceduralSurfaceTexture,
  createSignTexture,
  createStreetSignTexture,
} from './textures';

function useSurfaceSet(
  role: MaterialRole,
  repeatX: number,
  repeatY: number,
  assetRevision: number,
  maxAnisotropy: number,
) {
  const fallback = useMemo(
    () => createProceduralSurfaceTexture(role, repeatX, repeatY, maxAnisotropy),
    [role, repeatX, repeatY, maxAnisotropy],
  );
  useEffect(() => () => fallback.dispose(), [fallback]);

  const pbr: MaterialTextureSet | null = useMemo(() => {
    void assetRevision;
    const s = assetManager.getMaterialSet(role);
    if (!s) return null;
    for (const tex of [s.map, s.normalMap, s.roughnessMap]) {
      if (tex) {
        tex.repeat.set(repeatX, repeatY);
        tex.needsUpdate = true;
      }
    }
    return s;
  }, [role, repeatX, repeatY, assetRevision]);

  return {
    map: pbr?.map ?? fallback,
    normalMap: pbr?.normalMap ?? null,
    roughnessMap: pbr?.roughnessMap ?? null,
  };
}

/**
 * Tiang bendera Merah Putih tinggi 12 m di tengah halaman (0, 19) dengan alas merah-putih.
 */
function AnimatedMerahPutihFlag({
  x,
  z,
  baseY,
  height,
}: {
  x: number;
  z: number;
  baseY: number;
  height: number;
}) {
  const flagGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(2.4, 1.55, 16, 8);
    geo.translate(1.2, 0, 0);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const red = new THREE.Color('#C7372F');
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < pos.count; i++) {
      const vy = pos.getY(i);
      const c = vy >= 0 ? red : white;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, []);

  useEffect(() => () => flagGeo.dispose(), [flagGeo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 3.0;
    const pos = flagGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const factor = vx / 2.4;
      const waveZ =
        Math.sin(vx * 3.0 - t) * 0.16 * factor +
        Math.cos(vy * 2.4 - t * 0.8) * 0.045 * factor;
      pos.setZ(i, waveZ);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  });

  const poleH = Math.max(8, height - 0.54);

  return (
    <group position={[x, baseY, z]}>
      {/* Alas bertingkat merah-putih */}
      <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.32, 1.7]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.05, 0.24, 1.05]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.55} />
      </mesh>
      {/* Tiang stainless 12 m */}
      <mesh position={[0, 0.54 + poleH / 2, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.085, poleH, 12]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh position={[0, height + 0.08, 0]}>
        <sphereGeometry args={[0.1, 10, 10]} />
        <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.2} />
      </mesh>
      {/* Kain bendera Merah Putih */}
      <mesh geometry={flagGeo} position={[0.05, height - 0.88, 0]} castShadow>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.65} />
      </mesh>
    </group>
  );
}

/**
 * Marka parkir dinamis dari PARKING_SLOTS (120 motor kanopi, 140 motor terbuka, 50 mobil + cadangan),
 * pembatas roda beton-kuning di slot mobil, panah lajur masuk/keluar, marka jalan raya, & zebra cross.
 */
function InstancedMarkings({ groundY }: { groundY: number }) {
  const lineMeshRef = useRef<THREE.InstancedMesh>(null);
  const stopperMeshRef = useRef<THREE.InstancedMesh>(null);
  const roadZ = SITE_CONFIG.site.roadCenterZ;
  const lotCx = (SITE_CONFIG.site.lotMinX + SITE_CONFIG.site.lotMaxX) / 2;

  const { lines, wheelStoppers } = useMemo(() => {
    const items: Array<{
      x: number;
      y: number;
      z: number;
      sx: number;
      sz: number;
      rotY: number;
      color: string;
    }> = [];
    const stoppers: Array<{ x: number; z: number; rotY: number }> = [];
    const yMark = groundY + 0.025;
    const { motorSlotWidth, motorSlotLength, carSlotWidth, carSlotLength } = SITE_CONFIG.parking;

    const addRect = (x: number, z: number, sx: number, sz: number, color: string, rotY = 0) => {
      items.push({ x, y: yMark, z, sx, sz, rotY, color });
    };

    // 1. Marka tiap slot parkir secara presisi dari PARKING_SLOTS (dedup garis pembatas bersebelahan)
    const seenMotorEdge = new Set<string>();
    const seenCarEdge = new Set<string>();

    for (const slot of PARKING_SLOTS) {
      if (slot.mode === 'motor') {
        const halfW = motorSlotWidth / 2;
        const len = motorSlotLength - 0.15;
        const color = slot.zone === 'canopy' ? '#fde047' : '#facc15';
        for (const side of [-1, 1]) {
          const ex = Number((slot.x + side * halfW).toFixed(2));
          const key = `${slot.zone}:${slot.row}:${ex}`;
          if (!seenMotorEdge.has(key)) {
            seenMotorEdge.add(key);
            addRect(ex, slot.z, 0.045, len, color);
          }
        }
      } else {
        const halfW = carSlotWidth / 2;
        const len = carSlotLength - 0.25;
        const color = slot.isOverflow ? '#cbd5e1' : '#f8fafc';
        for (const side of [-1, 1]) {
          const ex = Number((slot.x + side * halfW).toFixed(2));
          const key = `${slot.zone}:${slot.row}:${ex}`;
          if (!seenCarEdge.has(key)) {
            seenCarEdge.add(key);
            addRect(ex, slot.z, 0.085, len, color);
          }
        }
        // Garis ujung slot mobil + pembatas roda beton-kuning di sisi jauh dari lorong
        const backDir = Math.sign(slot.z - slot.aisleZ) || 1;
        addRect(slot.x, slot.z + backDir * (len / 2), carSlotWidth, 0.085, color);
        stoppers.push({
          x: slot.x,
          z: slot.z + backDir * 1.92,
          rotY: 0,
        });
      }
    }

    // 2. Garis tulang tengah deret motor berbelakangan (spine)
    const { colXs } = SITE_CONFIG.site.motorCanopy;
    const canopySpanW = colXs[colXs.length - 1] - colXs[0];
    const canopyMidX = (colXs[0] + colXs[colXs.length - 1]) / 2;
    addRect(canopyMidX, 16.25, canopySpanW, 0.07, '#fde047');
    addRect(canopyMidX, 22.75, canopySpanW, 0.07, '#fde047');

    // Garis pembatas area kanopi menghadap lorong depan (z=25.35) & sisi barat (x=14.6)
    addRect(28.85, 25.35, 28.4, 0.09, '#facc15');
    addRect(14.6, 18.0, 0.09, 14.8, '#facc15');

    // Tulang deret motor terbuka kiri (blok barat & blok timur terpisah jalur pejalan kaki 3.2 m)
    addRect(-42.8, 1.0, 10.4, 0.06, '#facc15');
    addRect(-29.6, 1.0, 9.6, 0.06, '#facc15');
    addRect(-42.8, 7.5, 10.4, 0.06, '#facc15');
    addRect(-29.6, 7.5, 9.6, 0.06, '#facc15');
    addRect(-44.0, -9.5, 8.0, 0.06, '#facc15');
    addRect(-30.4, -9.5, 8.0, 0.06, '#facc15');

    // Zebra/garis pemandu pejalan kaki tengah area motor terbuka (x = -36.0)
    for (let z = -11.0; z <= 10.0; z += 1.4) {
      addRect(-36.0, z, 2.2, 0.42, '#e2e8f0');
    }

    // 3. Panah lajur lalu lintas di dalam halaman (MASUK, lorong distribusi, KELUAR)
    const addArrow = (ax: number, az: number, yawRad: number, color = '#f8fafc') => {
      const sin = Math.sin(yawRad);
      const cos = Math.cos(yawRad);
      const place = (lx: number, lz: number, sx: number, sz: number, localYaw: number) => {
        const wx = ax + lx * cos + lz * sin;
        const wz = az - lx * sin + lz * cos;
        addRect(wx, wz, sx, sz, color, yawRad + localYaw);
      };
      // Batang panah menghadap +Z lokal saat yaw=0
      place(0, -0.35, 0.24, 1.65, 0);
      place(-0.28, 0.28, 0.22, 0.85, -Math.PI / 4);
      place(0.28, 0.28, 0.22, 0.85, Math.PI / 4);
    };

    // Panah masuk (-12, mengarah -Z) & keluar (+24, mengarah +Z)
    addArrow(-12.0, 31.5, Math.PI, '#38bdf8');
    addArrow(-12.0, 29.0, Math.PI, '#f8fafc');
    addArrow(24.0, 29.0, 0, '#f8fafc');
    addArrow(24.0, 32.0, 0, '#fb7185');
    // Panah arah lorong utama E-W & lorong mobil kiri/belakang
    addArrow(-15.5, 27.6, -Math.PI / 2);
    addArrow(2.0, 27.6, Math.PI / 2);
    addArrow(17.5, 27.6, Math.PI / 2);
    addArrow(-36.0, 20.0, -Math.PI / 2);
    addArrow(0.0, -21.0, -Math.PI / 2);
    addArrow(0.0, -37.0, Math.PI / 2);

    // 4. Garis putus-putus pembatas tengah Jl. Brigjen Sudiarto (-76..+62)
    for (let x = -76; x <= 62; x += 4.5) {
      addRect(x, roadZ, 2.1, 0.16, '#facc15');
    }
    addRect(lotCx, roadZ - 4.7, 152, 0.16, '#f8fafc');
    addRect(lotCx, roadZ + 4.7, 152, 0.16, '#f8fafc');

    // 5. Zebra cross di depan plaza utama (x = -3 .. +3)
    for (let i = 0; i < 8; i++) {
      const zx = -2.8 + i * 0.8;
      items.push({ x: zx, y: yMark + 0.002, z: roadZ, sx: 0.42, sz: 8.2, rotY: 0, color: '#f8fafc' });
    }

    return { lines: items, wheelStoppers: stoppers };
  }, [groundY, roadZ, lotCx]);

  useEffect(() => {
    const inst = lineMeshRef.current;
    if (inst) {
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      lines.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.set(t.sx, 0.015, t.sz);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.set(t.color);
        inst.setColorAt(i, color);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
    }

    const stInst = stopperMeshRef.current;
    if (stInst) {
      const dummy = new THREE.Object3D();
      wheelStoppers.forEach((s, i) => {
        dummy.position.set(s.x, groundY + 0.07, s.z);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stInst.setMatrixAt(i, dummy.matrix);
      });
      stInst.instanceMatrix.needsUpdate = true;
      stInst.computeBoundingSphere();
    }
  }, [lines, wheelStoppers, groundY]);

  return (
    <group>
      <instancedMesh ref={lineMeshRef} args={[undefined, undefined, lines.length]} receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.65} />
      </instancedMesh>
      <instancedMesh
        ref={stopperMeshRef}
        args={[undefined, undefined, wheelStoppers.length]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1.75, 0.12, 0.18]} />
        <meshStandardMaterial color="#facc15" roughness={0.72} />
      </instancedMesh>
    </group>
  );
}

/**
 * Pagar keliling halaman (tiang beton & jeruji besi InstancedMesh) dengan gerbang masuk (-12) & keluar (+24) di z = 34.
 */
function InstancedPerimeterFence({ groundY }: { groundY: number }) {
  const postMeshRef = useRef<THREE.InstancedMesh>(null);
  const picketMeshRef = useRef<THREE.InstancedMesh>(null);

  const { lotMinX, lotMaxX, lotMinZ, fenceZ, entryGateX, exitGateX, gateWidth } = SITE_CONFIG.site;
  const gHalf = gateWidth / 2;

  const { posts, pickets, baseWalls } = useMemo(() => {
    const pList: Array<[number, number]> = [];
    const kList: Array<[number, number]> = [];
    const wList: Array<{ x: number; z: number; sx: number; sz: number }> = [];

    const addSpanX = (x1: number, x2: number, z: number) => {
      const len = x2 - x1;
      wList.push({ x: (x1 + x2) / 2, z, sx: len, sz: 0.24 });
      const steps = Math.max(1, Math.round(len / 3.0));
      for (let i = 0; i <= steps; i++) {
        pList.push([x1 + (i / steps) * len, z]);
      }
      for (let x = x1 + 0.35; x < x2 - 0.2; x += 0.35) {
        kList.push([x, z]);
      }
    };

    const addSpanZ = (x: number, z1: number, z2: number) => {
      const len = z2 - z1;
      wList.push({ x, z: (z1 + z2) / 2, sx: 0.24, sz: len });
      const steps = Math.max(1, Math.round(len / 3.5));
      for (let i = 0; i <= steps; i++) {
        pList.push([x, z1 + (i / steps) * len]);
      }
      for (let z = z1 + 0.4; z < z2 - 0.2; z += 0.4) {
        kList.push([x, z]);
      }
    };

    addSpanX(lotMinX, entryGateX - gHalf, fenceZ);
    addSpanX(entryGateX + gHalf, exitGateX - gHalf, fenceZ);
    addSpanX(exitGateX + gHalf, lotMaxX, fenceZ);

    addSpanZ(lotMinX, lotMinZ, fenceZ);
    addSpanZ(lotMaxX, lotMinZ, fenceZ);
    addSpanX(lotMinX, lotMaxX, lotMinZ);

    return { posts: pList, pickets: kList, baseWalls: wList };
  }, [lotMinX, lotMaxX, lotMinZ, fenceZ, entryGateX, exitGateX, gHalf]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (postMeshRef.current) {
      posts.forEach(([x, z], i) => {
        dummy.position.set(x, groundY + 0.9, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      postMeshRef.current.instanceMatrix.needsUpdate = true;
      postMeshRef.current.computeBoundingSphere();
    }
    if (picketMeshRef.current) {
      pickets.forEach(([x, z], i) => {
        dummy.position.set(x, groundY + 1.15, z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        picketMeshRef.current!.setMatrixAt(i, dummy.matrix);
      });
      picketMeshRef.current.instanceMatrix.needsUpdate = true;
      picketMeshRef.current.computeBoundingSphere();
    }
  }, [posts, pickets, groundY]);

  return (
    <group>
      {baseWalls.map((w, idx) => (
        <mesh key={idx} position={[w.x, groundY + 0.35, w.z]} castShadow receiveShadow>
          <boxGeometry args={[w.sx, 0.7, w.sz]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.fenceWall} roughness={0.85} />
        </mesh>
      ))}
      <instancedMesh ref={postMeshRef} args={[undefined, undefined, posts.length]} castShadow>
        <boxGeometry args={[0.32, 1.8, 0.32]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.fenceWall} roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={picketMeshRef} args={[undefined, undefined, pickets.length]}>
        <boxGeometry args={[0.04, 0.9, 0.04]} />
        <meshStandardMaterial color={SITE_CONFIG.colors.fenceIron} metalness={0.6} roughness={0.35} />
      </instancedMesh>
    </group>
  );
}

/**
 * Kanopi baja parkir motor di sisi kanan depan sayap (x 14.5..43.2, z 10.5..25.4, 120 slot):
 * Rangka baja terbuka hitam-abu (#27272A) dengan kolom 0.25x0.25 m, rangka truss diagonal,
 * pembatas kuning-hitam di tepi kanopi, dan atap seng/galvalum bergelombang miring ke depan.
 */
function SteelMotorCanopy({
  groundY,
  zincTex,
}: {
  groundY: number;
  zincTex: THREE.CanvasTexture;
}) {
  const { minX, maxX, minZ, maxZ, backHeight, frontHeight, colSize, colXs, colZs } =
    SITE_CONFIG.site.motorCanopy;
  const width = maxX - minX;
  const depth = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const slopeAngle = Math.atan2(backHeight - frontHeight, depth); // miring turun ke +Z
  const midHeight = (backHeight + frontHeight) / 2;
  const roofSlopeLen = Math.hypot(depth, backHeight - frontHeight) + 0.4;

  const getRoofYAtZ = (z: number) => {
    const t = (z - minZ) / depth;
    return groundY + backHeight - t * (backHeight - frontHeight);
  };

  const trussDiagZs = [-5.8, -3.5, -1.2, 1.2, 3.5, 5.8];
  const purlinZs = [-6.6, -4.0, -1.4, 1.2, 3.8, 6.4];

  return (
    <group>
      {/* Kolom baja 0.25 x 0.25 m + umpak beton bawah */}
      {colXs.map((px) =>
        colZs.map((pz) => {
          const topY = getRoofYAtZ(pz) - 0.25;
          const colH = topY - groundY;
          return (
            <group key={`canopy-col-${px}-${pz}`} position={[px, groundY, pz]}>
              <mesh position={[0, colH / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[colSize, colH, colSize]} />
                <meshStandardMaterial color={SITE_CONFIG.colors.steelTruss} metalness={0.55} roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.38, 0.28, 0.38]} />
                <meshStandardMaterial color="#64748b" roughness={0.75} />
              </mesh>
            </group>
          );
        }),
      )}

      {/* Tonggak pembatas area kanopi di tepi depan (z=25.4) agar terpisah dari jalur mobil */}
      {colXs.map((px, idx) => (
        <group key={`bollard-f-${idx}`} position={[px, groundY, maxZ + 0.05]}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.08, 0.7, 8]} />
            <meshStandardMaterial color="#eab308" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.56, 0]}>
            <cylinderGeometry args={[0.074, 0.074, 0.14, 8]} />
            <meshStandardMaterial color="#18181b" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Balok & rangka truss terbuka sepanjang sisi miring & bentang X */}
      <group position={[cx, groundY + midHeight - 0.18, cz]} rotation={[slopeAngle, 0, 0]}>
        {colXs.map((px) => (
          <group key={`rafter-${px}`} position={[px - cx, -0.14, 0]}>
            <mesh position={[0, 0.12, 0]} castShadow>
              <boxGeometry args={[0.14, 0.1, depth]} />
              <meshStandardMaterial color={SITE_CONFIG.colors.steelTruss} metalness={0.6} roughness={0.38} />
            </mesh>
            <mesh position={[0, -0.18, 0]} castShadow>
              <boxGeometry args={[0.12, 0.08, depth]} />
              <meshStandardMaterial color={SITE_CONFIG.colors.steelTruss} metalness={0.6} roughness={0.38} />
            </mesh>
            {trussDiagZs.map((tz, ti) => (
              <mesh
                key={ti}
                position={[0, -0.03, tz]}
                rotation={[ti % 2 === 0 ? 0.55 : -0.55, 0, 0]}
                castShadow
              >
                <boxGeometry args={[0.06, 0.05, 0.65]} />
                <meshStandardMaterial color={SITE_CONFIG.colors.steelTruss} metalness={0.6} roughness={0.4} />
              </mesh>
            ))}
          </group>
        ))}

        {purlinZs.map((pz, pi) => (
          <mesh key={`purlin-${pi}`} position={[0, 0.02, pz]} castShadow>
            <boxGeometry args={[width, 0.08, 0.1]} />
            <meshStandardMaterial color={SITE_CONFIG.colors.steelTruss} metalness={0.6} roughness={0.4} />
          </mesh>
        ))}

        {/* Lembaran atap seng/galvalum abu-abu bergelombang */}
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <boxGeometry args={[width + 0.3, 0.07, roofSlopeLen]} />
          <meshStandardMaterial
            map={zincTex}
            color="#CBD5E1"
            metalness={0.55}
            roughness={0.42}
          />
        </mesh>
        {/* Lis tepi depan kanopi */}
        <mesh position={[0, 0.08, roofSlopeLen / 2 - 0.04]} castShadow>
          <boxGeometry args={[width + 0.34, 0.22, 0.08]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.steelTruss} metalness={0.55} roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Pepohonan rindang (3 pohon peneduh sisi kiri depan gedung + peneduh pagar/trotoar) & semak taman InstancedMesh.
 */
function InstancedTreesAndShrubs({ groundY }: { groundY: number }) {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRoundRef = useRef<THREE.InstancedMesh>(null);
  const canopyTierRef = useRef<THREE.InstancedMesh>(null);
  const canopyTallRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);

  const { trunks, rounds, tiers, talls, shrubs } = useMemo(() => {
    const tList: Array<{ x: number; z: number; h: number; r: number }> = [];
    const rList: Array<{ x: number; y: number; z: number; s: number; color: string }> = [];
    const tiList: Array<{ x: number; y: number; z: number; sx: number; sy: number; color: string }> =
      [];
    const taList: Array<{ x: number; y: number; z: number; s: number; color: string }> = [];
    const shList: Array<{ x: number; z: number; s: number; color: string }> = [];

    const spots: Array<[number, number, number]> = [
      // Pohon peneduh tepi luar pagar barat, timur, & utara (tidak menghalangi area parkir baru)
      [-64.5, 28.0, 0], [-64.5, 10.0, 1], [-64.5, -8.0, 2], [-64.5, -26.0, 0], [-64.5, -40.0, 1],
      [49.5, 28.0, 1], [49.5, 10.0, 0], [49.5, -8.0, 2], [49.5, -26.0, 1], [49.5, -40.0, 0],
      [-48.0, -44.5, 0], [-28.0, -44.5, 1], [-8.0, -44.5, 2], [12.0, -44.5, 1], [32.0, -44.5, 0],
      // Peneduh trotoar Jl. Brigjen Sudiarto (menghindari gerbang -12 & +24)
      [-52.0, 35.0, 0], [-32.0, 35.0, 1], [-20.0, 35.0, 0], [-2.0, 35.0, 1], [12.0, 35.0, 1], [34.0, 35.0, 0], [45.0, 35.0, 2],
      // Seberang jalan
      [-56.0, 48.0, 0], [-32.0, 48.0, 1], [-8.0, 48.0, 2], [16.0, 48.0, 1], [40.0, 48.0, 0],
    ];

    const greens = ['#15803d', '#166534', '#4d7c0f', '#14532d'];

    spots.forEach(([x, z, variant], idx) => {
      const color = greens[idx % greens.length];
      if (variant === 0) {
        tList.push({ x, z, h: 3.1, r: 0.22 });
        rList.push({ x, y: groundY + 4.1, z, s: 1.95, color });
        rList.push({ x: x + 0.65, y: groundY + 3.6, z: z + 0.4, s: 1.4, color: greens[(idx + 1) % 4] });
      } else if (variant === 1) {
        tList.push({ x, z, h: 3.7, r: 0.2 });
        tiList.push({ x, y: groundY + 3.3, z, sx: 2.35, sy: 0.9, color });
        tiList.push({ x, y: groundY + 4.4, z, sx: 1.7, sy: 0.85, color: greens[(idx + 2) % 4] });
      } else {
        tList.push({ x, z, h: 2.6, r: 0.16 });
        taList.push({ x, y: groundY + 4.4, z, s: 1.25, color });
      }
    });

    // Semak & tanaman hias di dalam bedeng taman depan fasad (x -14.5..-7.1 & 7.1..33.5, z = 11.1)
    for (let x = -13.8; x <= -7.6; x += 1.25) {
      shList.push({ x, z: 11.1, s: 0.42, color: Math.round(x) % 2 === 0 ? '#16a34a' : '#65a30d' });
    }
    for (let x = 7.7; x <= 33.2; x += 1.45) {
      shList.push({ x, z: 11.1, s: 0.42, color: Math.round(x) % 2 === 0 ? '#15803d' : '#65a30d' });
    }
    // Semak pojok pagar dalam
    for (let x = -3.0; x <= 14.0; x += 3.4) {
      shList.push({ x, z: 33.2, s: 0.45, color: '#15803d' });
    }

    return { trunks: tList, rounds: rList, tiers: tiList, talls: taList, shrubs: shList };
  }, [groundY]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (trunkRef.current) {
      trunks.forEach((t, i) => {
        dummy.position.set(t.x, groundY + t.h / 2, t.z);
        dummy.scale.set(t.r, t.h, t.r);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      trunkRef.current.computeBoundingSphere();
    }
    if (canopyRoundRef.current) {
      rounds.forEach((c, i) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.scale.setScalar(c.s);
        dummy.updateMatrix();
        canopyRoundRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(c.color);
        canopyRoundRef.current!.setColorAt(i, col);
      });
      canopyRoundRef.current.instanceMatrix.needsUpdate = true;
      if (canopyRoundRef.current.instanceColor) canopyRoundRef.current.instanceColor.needsUpdate = true;
      canopyRoundRef.current.computeBoundingSphere();
    }
    if (canopyTierRef.current) {
      tiers.forEach((c, i) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.scale.set(c.sx, c.sy, c.sx);
        dummy.updateMatrix();
        canopyTierRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(c.color);
        canopyTierRef.current!.setColorAt(i, col);
      });
      canopyTierRef.current.instanceMatrix.needsUpdate = true;
      if (canopyTierRef.current.instanceColor) canopyTierRef.current.instanceColor.needsUpdate = true;
      canopyTierRef.current.computeBoundingSphere();
    }
    if (canopyTallRef.current) {
      talls.forEach((c, i) => {
        dummy.position.set(c.x, c.y, c.z);
        dummy.scale.set(c.s, c.s * 2.3, c.s);
        dummy.updateMatrix();
        canopyTallRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(c.color);
        canopyTallRef.current!.setColorAt(i, col);
      });
      canopyTallRef.current.instanceMatrix.needsUpdate = true;
      if (canopyTallRef.current.instanceColor) canopyTallRef.current.instanceColor.needsUpdate = true;
      canopyTallRef.current.computeBoundingSphere();
    }
    if (shrubRef.current) {
      shrubs.forEach((s, i) => {
        dummy.position.set(s.x, groundY + s.s * 0.65, s.z);
        dummy.scale.set(s.s * 1.25, s.s, s.s * 1.1);
        dummy.updateMatrix();
        shrubRef.current!.setMatrixAt(i, dummy.matrix);
        col.set(s.color);
        shrubRef.current!.setColorAt(i, col);
      });
      shrubRef.current.instanceMatrix.needsUpdate = true;
      if (shrubRef.current.instanceColor) shrubRef.current.instanceColor.needsUpdate = true;
      shrubRef.current.computeBoundingSphere();
    }
  }, [trunks, rounds, tiers, talls, shrubs, groundY]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, trunks.length]} castShadow>
        <cylinderGeometry args={[0.85, 1.15, 1, 8]} />
        <meshStandardMaterial color="#78350f" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={canopyRoundRef} args={[undefined, undefined, rounds.length]} castShadow>
        <dodecahedronGeometry args={[1, 1]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={canopyTierRef} args={[undefined, undefined, tiers.length]} castShadow>
        <cylinderGeometry args={[0.45, 1.0, 1, 10]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={canopyTallRef} args={[undefined, undefined, talls.length]} castShadow>
        <coneGeometry args={[1, 1.8, 9]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={shrubRef} args={[undefined, undefined, shrubs.length]} castShadow>
        <dodecahedronGeometry args={[0.85, 0]} />
        <meshStandardMaterial roughness={0.85} />
      </instancedMesh>
    </group>
  );
}

/**
 * Lalu lintas kendaraan bergerak di Jalan Brigjen Sudiarto (z = 36..46, 2 arah).
 */
function MovingStreetTraffic({ groundY }: { groundY: number }) {
  const vehiclesRef = useRef<Array<THREE.Group | null>>([]);
  const roadZ = SITE_CONFIG.site.roadCenterZ;
  const vehicles = useMemo(
    () => [
      { initX: -66, laneZ: roadZ - 2.4, dir: 1, speed: 8.5, color: '#dc2626', isVan: false },
      { initX: -26, laneZ: roadZ - 2.4, dir: 1, speed: 9.2, color: '#f8fafc', isVan: true },
      { initX: 12, laneZ: roadZ - 2.4, dir: 1, speed: 8.1, color: '#2563eb', isVan: false },
      { initX: 46, laneZ: roadZ - 2.4, dir: 1, speed: 9.0, color: '#334155', isVan: false },
      { initX: 52, laneZ: roadZ + 2.4, dir: -1, speed: 9.5, color: '#0f766e', isVan: false },
      { initX: 18, laneZ: roadZ + 2.4, dir: -1, speed: 8.3, color: '#f59e0b', isVan: true },
      { initX: -18, laneZ: roadZ + 2.4, dir: -1, speed: 9.8, color: '#475569', isVan: false },
      { initX: -54, laneZ: roadZ + 2.4, dir: -1, speed: 8.7, color: '#1d4ed8', isVan: false },
    ],
    [roadZ],
  );

  const positionsRef = useRef<number[]>(vehicles.map((v) => v.initX));

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      let nx = positionsRef.current[i] + v.dir * v.speed * dt;
      if (nx > 62) nx = -76;
      if (nx < -76) nx = 62;
      positionsRef.current[i] = nx;
      const g = vehiclesRef.current[i];
      if (g) g.position.x = nx;
    }
  });

  return (
    <group>
      {vehicles.map((v, idx) => (
        <group
          key={idx}
          ref={(el) => {
            vehiclesRef.current[idx] = el;
          }}
          position={[v.initX, groundY, v.laneZ]}
          rotation={[0, v.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}
        >
          <mesh position={[0, 0.48, 0]} castShadow>
            <boxGeometry args={[1.75, 0.58, v.isVan ? 4.4 : 3.9]} />
            <meshStandardMaterial color={v.color} roughness={0.35} metalness={0.25} />
          </mesh>
          <mesh position={[0, 0.96, v.isVan ? -0.1 : -0.2]} castShadow>
            <boxGeometry args={[1.52, 0.5, v.isVan ? 3.2 : 1.95]} />
            <meshStandardMaterial color={v.isVan ? v.color : '#cbd5e1'} roughness={0.3} />
          </mesh>
          {[
            [-0.86, 0.24, 1.25],
            [0.86, 0.24, 1.25],
            [-0.86, 0.24, -1.25],
            [0.86, 0.24, -1.25],
          ].map(([wx, wy, wz], wi) => (
            <mesh key={wi} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.24, 0.24, 0.16, 10]} />
              <meshStandardMaterial color="#0f172a" roughness={0.85} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

export function SamsatOutdoors({ assetRevision }: { assetRevision: number }) {
  const { gl } = useThree();
  const maxAnisotropy = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy()), [gl]);

  const groundY = SITE_CONFIG.interior.exteriorGroundY;
  const asphaltTex = useSurfaceSet('asphalt', 16, 8, assetRevision, maxAnisotropy);
  const pavingTex = useSurfaceSet('paving', 32, 24, assetRevision, maxAnisotropy);
  const grassTex = useSurfaceSet('grass', 24, 22, assetRevision, maxAnisotropy);
  const concreteTex = useSurfaceSet('concrete', 16, 4, assetRevision, maxAnisotropy);
  const zincTex = useMemo(() => createCorrugatedZincTexture(18, 4, maxAnisotropy), [maxAnisotropy]);

  const streetSignTex = useMemo(
    () => createStreetSignTexture(SITE_CONFIG.signage.streetSignName, maxAnisotropy),
    [maxAnisotropy],
  );
  const gateInTex = useMemo(
    () => createSignTexture('MASUK', '#0f766e', '#ffffff', maxAnisotropy),
    [maxAnisotropy],
  );
  const gateOutTex = useMemo(
    () => createSignTexture('KELUAR', '#C7372F', '#ffffff', maxAnisotropy),
    [maxAnisotropy],
  );
  const signCanopyMotorTex = useMemo(
    () => createParkingSignTexture('PARKIR MOTOR', 'Area Kanopi · 120 Slot', '#eab308', maxAnisotropy),
    [maxAnisotropy],
  );
  const signOpenMotorTex = useMemo(
    () => createParkingSignTexture('PARKIR MOTOR', 'Halaman Kiri · 140 Slot', '#eab308', maxAnisotropy),
    [maxAnisotropy],
  );
  const signFrontCarTex = useMemo(
    () => createParkingSignTexture('PARKIR MOBIL', 'Sisi Kiri · 28 Slot', '#38bdf8', maxAnisotropy),
    [maxAnisotropy],
  );
  const signBackCarTex = useMemo(
    () => createParkingSignTexture('PARKIR MOBIL', 'Halaman Belakang · 22 Slot', '#38bdf8', maxAnisotropy),
    [maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      zincTex.dispose();
      streetSignTex.dispose();
      gateInTex.dispose();
      gateOutTex.dispose();
      signCanopyMotorTex.dispose();
      signOpenMotorTex.dispose();
      signFrontCarTex.dispose();
      signBackCarTex.dispose();
    };
  }, [
    zincTex,
    streetSignTex,
    gateInTex,
    gateOutTex,
    signCanopyMotorTex,
    signOpenMotorTex,
    signFrontCarTex,
    signBackCarTex,
  ]);

  const {
    lotMinX,
    lotMaxX,
    lotMinZ,
    fenceZ,
    entryGateX,
    exitGateX,
    gateWidth,
    guardPost,
    flagpole,
    gardenBeds,
    roadCenterZ,
    roadWidth,
  } = SITE_CONFIG.site;
  const lotW = lotMaxX - lotMinX;
  const lotD = fenceZ - lotMinZ;
  const lotCx = (lotMinX + lotMaxX) / 2;
  const lotCz = (lotMinZ + fenceZ) / 2;
  const gHalf = gateWidth / 2;

  return (
    <group>
      {/* Tanah rumput luar batas lahan (sisi luar kiri, kanan, belakang & seberang jalan) */}
      <mesh position={[lotCx, groundY - 0.08, 4]} receiveShadow>
        <boxGeometry args={[216, 0.14, 198]} />
        <meshStandardMaterial
          map={grassTex.map}
          normalMap={grassTex.normalMap}
          roughnessMap={grassTex.roughnessMap}
          color="#a3e635"
          roughness={0.95}
        />
      </mesh>

      {/* HALAMAN PAVING MERAH-COKLAT (#9C5A46) PENUH DI DALAM PAGAR (109 m x 76 m) */}
      <mesh position={[lotCx, groundY, lotCz]} receiveShadow>
        <boxGeometry args={[lotW, 0.028, lotD]} />
        <meshStandardMaterial
          map={pavingTex.map}
          normalMap={pavingTex.normalMap}
          roughnessMap={pavingTex.roughnessMap}
          color="#ffffff"
          roughness={0.86}
        />
      </mesh>

      {/* ZONA ASPAL PARKIR MOBIL & LORONG LALU LINTAS UTAMA DI DALAM HALAMAN */}
      {[
        // Parkir mobil kiri depan (28 slot) & lorong tengahnya
        { x: -37.5, z: 20.1, w: 37.6, d: 17.6 },
        // Parkir mobil belakang gedung (22 slot) & dua lorongnya
        { x: 0.0, z: -29.0, w: 33.0, d: 22.0 },
        // Koridor sirkulasi barat & timur menuju halaman belakang
        { x: -58.2, z: -4.0, w: 5.2, d: 72.0 },
        { x: 44.8, z: -6.0, w: 4.0, d: 68.0 },
        // Poros jalan masuk utama E-W di depan halaman (z = 27.6)
        { x: 13.5, z: 27.6, w: 66.0, d: 3.6 },
        // Akses aspal gerbang masuk & keluar ke poros utama
        { x: entryGateX, z: 31.2, w: 6.2, d: 5.4 },
        { x: exitGateX, z: 31.2, w: 6.2, d: 5.4 },
      ].map((pad, idx) => (
        <mesh key={`asp-${idx}`} position={[pad.x, groundY + 0.008, pad.z]} receiveShadow>
          <boxGeometry args={[pad.w, 0.02, pad.d]} />
          <meshStandardMaterial map={asphaltTex.map} color="#e2e8f0" roughness={0.9} />
        </mesh>
      ))}

      {/* Trotoar depan pagar (z = 34..36), terputus di gerbang masuk (-12) & gerbang keluar (+24) */}
      {[
        { x1: -83, x2: entryGateX - gHalf },
        { x1: entryGateX + gHalf, x2: exitGateX - gHalf },
        { x1: exitGateX + gHalf, x2: 69 },
      ].map((seg, idx) => (
        <mesh
          key={`sw-${idx}`}
          position={[(seg.x1 + seg.x2) / 2, groundY + 0.04, 35.0]}
          receiveShadow
        >
          <boxGeometry args={[seg.x2 - seg.x1, 0.08, 1.95]} />
          <meshStandardMaterial
            map={concreteTex.map}
            normalMap={concreteTex.normalMap}
            color="#cbd5e1"
            roughness={0.84}
          />
        </mesh>
      ))}
      {/* Akses aspal gerbang masuk (-12) & keluar (+24) menyambung jalan raya */}
      <mesh position={[entryGateX, groundY + 0.005, 35.0]} receiveShadow>
        <boxGeometry args={[gateWidth, 0.02, 2.05]} />
        <meshStandardMaterial map={asphaltTex.map} color="#ffffff" roughness={0.92} />
      </mesh>
      <mesh position={[exitGateX, groundY + 0.005, 35.0]} receiveShadow>
        <boxGeometry args={[gateWidth, 0.02, 2.05]} />
        <meshStandardMaterial map={asphaltTex.map} color="#ffffff" roughness={0.92} />
      </mesh>

      {/* Trotoar seberang jalan */}
      <mesh position={[lotCx, groundY + 0.04, roadCenterZ + roadWidth / 2 + 1.1]} receiveShadow>
        <boxGeometry args={[152, 0.08, 2.2]} />
        <meshStandardMaterial
          map={concreteTex.map}
          normalMap={concreteTex.normalMap}
          color="#cbd5e1"
          roughness={0.85}
        />
      </mesh>

      {/* JALAN RAYA DUA ARAH JL. BRIGJEN SUDIARTO (z = 36..46) */}
      <mesh position={[lotCx, groundY, roadCenterZ]} receiveShadow>
        <boxGeometry args={[152, 0.025, roadWidth]} />
        <meshStandardMaterial
          map={asphaltTex.map}
          normalMap={asphaltTex.normalMap}
          color="#e2e8f0"
          roughness={0.9}
        />
      </mesh>

      {/* Papan Nama Jalan "Jl. Brigjen Sudiarto" */}
      <group position={[-4.5, groundY, 35.2]}>
        <mesh position={[0, 1.45, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.05, 2.9, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 2.75, 0]} castShadow>
          <boxGeometry args={[2.5, 0.56, 0.08]} />
          <meshStandardMaterial color="#14532d" roughness={0.45} />
        </mesh>
        <mesh position={[0, 2.75, 0.045]}>
          <planeGeometry args={[2.38, 0.48]} />
          <meshStandardMaterial map={streetSignTex} roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.75, -0.045]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[2.38, 0.48]} />
          <meshStandardMaterial map={streetSignTex} roughness={0.5} />
        </mesh>
      </group>

      {/* Bedeng taman selebar 1.2 m di depan dinding kiri & kanan tonjolan */}
      {gardenBeds.map((gb, idx) => {
        const bw = gb.maxX - gb.minX;
        const bd = gb.maxZ - gb.minZ;
        const bx = (gb.minX + gb.maxX) / 2;
        const bz = (gb.minZ + gb.maxZ) / 2;
        return (
          <group key={`garden-bed-${idx}`} position={[bx, groundY, bz]}>
            {/* List beton pinggiran bedeng */}
            <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
              <boxGeometry args={[bw, 0.28, bd]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.85} />
            </mesh>
            {/* Lapisan tanah/rumput bedeng */}
            <mesh position={[0, 0.27, 0]} receiveShadow>
              <boxGeometry args={[Math.max(0.4, bw - 0.16), 0.05, Math.max(0.4, bd - 0.16)]} />
              <meshStandardMaterial color="#3f6212" roughness={0.95} />
            </mesh>
          </group>
        );
      })}

      {/* Marka parkir, garis tengah jalan & zebra cross (InstancedMesh) */}
      <InstancedMarkings groundY={groundY} />

      {/* KANOPI BAJA PARKIR MOTOR KANAN (x 14.5..43.2, z 10.5..25.4, 120 slot) */}
      <SteelMotorCanopy groundY={groundY} zincTex={zincTex} />

      {/* PAPAN PENANDA AREA PARKIR (PARKIR MOTOR / PARKIR MOBIL) */}
      {[
        { x: 14.6, z: 25.9, rotY: 0, tex: signCanopyMotorTex },
        { x: -24.2, z: 10.6, rotY: 0, tex: signOpenMotorTex },
        { x: -19.2, z: 23.2, rotY: 0, tex: signFrontCarTex },
        { x: 15.2, z: -22.2, rotY: 0, tex: signBackCarTex },
      ].map((ps, idx) => (
        <group key={`park-sign-${idx}`} position={[ps.x, groundY, ps.z]} rotation={[0, ps.rotY, 0]}>
          <mesh position={[0, 1.35, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.055, 2.7, 8]} />
            <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0, 2.35, 0]} castShadow>
            <boxGeometry args={[1.9, 0.96, 0.08]} />
            <meshStandardMaterial color="#0f2942" roughness={0.5} />
          </mesh>
          <mesh position={[0, 2.35, 0.045]}>
            <planeGeometry args={[1.82, 0.9]} />
            <meshStandardMaterial map={ps.tex} roughness={0.45} />
          </mesh>
          <mesh position={[0, 2.35, -0.045]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[1.82, 0.9]} />
            <meshStandardMaterial map={ps.tex} roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* PAGAR KELILING & GERBANG MASUK (-12) / KELUAR (+24) TERPISAH */}
      <InstancedPerimeterFence groundY={groundY} />
      <group position={[entryGateX, groundY, fenceZ]}>
        <mesh position={[-3.3, 1.35, 0]} castShadow>
          <boxGeometry args={[0.55, 2.7, 0.55]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.6} />
        </mesh>
        <mesh position={[3.3, 1.35, 0]} castShadow>
          <boxGeometry args={[0.55, 2.7, 0.55]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.6} />
        </mesh>
        <mesh position={[0, 2.55, 0.3]}>
          <planeGeometry args={[2.0, 0.6]} />
          <meshStandardMaterial map={gateInTex} side={THREE.DoubleSide} roughness={0.5} />
        </mesh>
      </group>
      <group position={[exitGateX, groundY, fenceZ]}>
        <mesh position={[-3.3, 1.35, 0]} castShadow>
          <boxGeometry args={[0.55, 2.7, 0.55]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.6} />
        </mesh>
        <mesh position={[3.3, 1.35, 0]} castShadow>
          <boxGeometry args={[0.55, 2.7, 0.55]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.6} />
        </mesh>
        <mesh position={[0, 2.55, 0.3]}>
          <planeGeometry args={[2.0, 0.6]} />
          <meshStandardMaterial map={gateOutTex} side={THREE.DoubleSide} roughness={0.5} />
        </mesh>
      </group>

      {/* POS SATPAM & PALANG PINTU MASUK di (-7.8, 32.2) */}
      <group position={[guardPost.x, groundY, guardPost.z]}>
        <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[2.3, 2.4, 2.3]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.wallMain} roughness={0.78} />
        </mesh>
        <mesh position={[0, 1.45, 1.16]}>
          <boxGeometry args={[1.6, 0.9, 0.05]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.glassTint} transparent opacity={0.55} roughness={0.1} />
        </mesh>
        <mesh position={[-1.16, 1.45, 0]}>
          <boxGeometry args={[0.05, 0.9, 1.6]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.glassTint} transparent opacity={0.55} roughness={0.1} />
        </mesh>
        <mesh position={[0, 2.75, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[2.15, 0.85, 4]} />
          <meshStandardMaterial color={SITE_CONFIG.colors.roofTile} roughness={0.72} />
        </mesh>
        {/* Tiang portal & palang merah-putih menghadap gerbang masuk (-12) */}
        <mesh position={[-1.6, 0.55, 1.2]} castShadow>
          <boxGeometry args={[0.28, 1.1, 0.28]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.45} />
        </mesh>
        <group position={[-1.6, 0.98, 1.2]} rotation={[0, 0, 0.34]}>
          <mesh position={[-1.8, 0, 0]} castShadow>
            <boxGeometry args={[3.6, 0.08, 0.06]} />
            <meshStandardMaterial color={SITE_CONFIG.colors.accentPrimary} roughness={0.4} />
          </mesh>
        </group>
      </group>

      {/* TIANG BENDERA MERAH PUTIH 12 M DI TENGAH HALAMAN (0, 19) */}
      <AnimatedMerahPutihFlag
        x={flagpole.x}
        z={flagpole.z}
        baseY={groundY}
        height={flagpole.height}
      />

      {/* BANGKU TAMAN, POT & TEMPAT SAMPAH (jauh dari jalur tangga & ramp) */}
      {[-12.2, 11.8].map((bx, idx) => (
        <group key={idx} position={[bx, groundY, 12.35]}>
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[1.55, 0.08, 0.48]} />
            <meshStandardMaterial color="#78350f" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.72, -0.2]} castShadow>
            <boxGeometry args={[1.55, 0.4, 0.07]} />
            <meshStandardMaterial color="#78350f" roughness={0.75} />
          </mesh>
          <mesh position={[-0.62, 0.21, 0]}>
            <boxGeometry args={[0.08, 0.42, 0.44]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} />
          </mesh>
          <mesh position={[0.62, 0.21, 0]}>
            <boxGeometry args={[0.08, 0.42, 0.44]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} />
          </mesh>
          <mesh position={[1.08, 0.34, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.14, 0.68, 10]} />
            <meshStandardMaterial color="#0f766e" roughness={0.5} />
          </mesh>
          <mesh position={[-1.08, 0.22, 0.08]} castShadow>
            <cylinderGeometry args={[0.24, 0.18, 0.44, 10]} />
            <meshStandardMaterial color="#9a3412" roughness={0.8} />
          </mesh>
          <mesh position={[-1.08, 0.54, 0.08]} castShadow>
            <dodecahedronGeometry args={[0.3, 0]} />
            <meshStandardMaterial color="#15803d" roughness={0.85} />
          </mesh>
        </group>
      ))}

      {/* POHON RINDANG & SEMAK TAMAN (InstancedMesh) */}
      <InstancedTreesAndShrubs groundY={groundY} />

      {/* LALU LINTAS JALAN RAYA DEPAN */}
      <MovingStreetTraffic groundY={groundY} />

      {/* BANGUNAN TETANGGA & KONTEKS KOTA SEDERHANA (berada di luar pagar -62..+47, -42..+34) */}
      {[
        { x: -76, z: 14, w: 16, h: 6.0, d: 24, wall: '#e2e8f0', roof: '#475569' },
        { x: -76, z: -18, w: 16, h: 5.2, d: 22, wall: '#e7e0d2', roof: '#9a3412' },
        { x: 59, z: 12, w: 16, h: 6.4, d: 24, wall: '#f1f5f9', roof: '#1e3a5f' },
        { x: 59, z: -18, w: 16, h: 5.0, d: 20, wall: '#e2e8f0', roof: '#7c2d12' },
        { x: -38, z: 58, w: 24, h: 6.2, d: 14, wall: '#f3efe6', roof: '#9a3412' },
        { x: -4, z: 58, w: 22, h: 5.6, d: 14, wall: '#e2e8f0', roof: '#334155' },
        { x: 28, z: 58, w: 20, h: 6.8, d: 14, wall: '#ede9fe', roof: '#475569' },
        { x: -30, z: -55, w: 24, h: 5.5, d: 14, wall: '#e2e8f0', roof: '#64748b' },
        { x: 14, z: -55, w: 24, h: 6.0, d: 14, wall: '#f3efe6', roof: '#9a3412' },
      ].map((nb, idx) => (
        <group key={idx} position={[nb.x, groundY, nb.z]}>
          <mesh position={[0, nb.h / 2, 0]} receiveShadow>
            <boxGeometry args={[nb.w, nb.h, nb.d]} />
            <meshStandardMaterial color={nb.wall} roughness={0.88} />
          </mesh>
          <mesh position={[0, nb.h + 1.1, 0]} rotation={[0, Math.PI / 4, 0]}>
            <coneGeometry args={[Math.max(nb.w, nb.d) * 0.72, 2.2, 4]} />
            <meshStandardMaterial color={nb.roof} roughness={0.78} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
