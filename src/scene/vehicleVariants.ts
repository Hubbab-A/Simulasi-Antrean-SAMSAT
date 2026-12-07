import * as THREE from 'three';
import { assetManager } from '../assets';

export type QualityLevel = 'rendah' | 'sedang' | 'tinggi';

export const QUALITY_BACKGROUND_FACTOR: Record<QualityLevel, number> = {
  rendah: 0.4,
  sedang: 0.8,
  tinggi: 1.0,
};

export interface VehicleVariantSpec {
  id: string;
  mode: 'motor' | 'car';
  label: string;
  paintGeo: THREE.BufferGeometry;
  darkGeo: THREE.BufferGeometry;
  triangleCount: number;
  supportsHelmet: boolean;
}

export interface VehicleVariantPool {
  motorVariants: VehicleVariantSpec[];
  carVariants: VehicleVariantSpec[];
  motorLodGeo: THREE.BufferGeometry;
  carLodGeo: THREE.BufferGeometry;
  helmetGeo: THREE.BufferGeometry;
  dispose: () => void;
}

export const CIVILIAN_MOTOR_COLORS = [
  '#1e293b', // hitam doff
  '#dc2626', // merah marun/terang
  '#f8fafc', // putih mutiara
  '#1d4ed8', // biru metalik
  '#64748b', // abu-abu titanium
  '#0f766e', // hijau toska gelap
  '#b45309', // perunggu/coklat
  '#e2e8f0', // perak
] as const;

export const CIVILIAN_CAR_COLORS = [
  '#f8fafc', // putih
  '#cbd5e1', // perak
  '#475569', // abu-abu metalik
  '#1e293b', // hitam
  '#991b1b', // merah marun
  '#1e3a8a', // biru tua
  '#334155', // charcoal
  '#a16207', // krem/coklat muda
  '#0f766e', // hijau tua
] as const;

const POLICE_OR_BRAND_SKIP_RE =
  /roof_light|light_bar|lightbar|gyro|siren|beacon|logo_vw|emblem|police|polisi|decal|sticker/i;
const DARK_PART_RE =
  /wheel|tire|tyre|rim|brake|glass|window|windshield|kaca|seat|saddle|exhaust|muffler|interior|interieur|chassis|frame|fork|handle|engine|grille|bumper|black|dark/i;

function countTriangles(geo: THREE.BufferGeometry): number {
  const idx = geo.getIndex();
  if (idx) return Math.floor(idx.count / 3);
  const pos = geo.getAttribute('position');
  return pos ? Math.floor(pos.count / 3) : 0;
}

/**
 * Mengonversi geometri menjadi non-indexed berisi atribut position + normal yang telah ditransformasi.
 */
function extractTransformedPosNormal(
  src: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): { positions: Float32Array; normals: Float32Array; triCount: number } | null {
  const rawPos = src.getAttribute('position');
  if (!rawPos || rawPos.count < 3) return null;

  const work = src.index ? src.toNonIndexed() : src.clone();
  work.applyMatrix4(matrix);
  if (!work.getAttribute('normal')) {
    work.computeVertexNormals();
  }

  const posAttr = work.getAttribute('position');
  const normAttr = work.getAttribute('normal');
  const vertCount = Math.floor(posAttr.count / 3) * 3;
  if (vertCount < 3) {
    work.dispose();
    return null;
  }

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i++) {
    positions[i * 3] = posAttr.getX(i);
    positions[i * 3 + 1] = posAttr.getY(i);
    positions[i * 3 + 2] = posAttr.getZ(i);
    if (normAttr) {
      normals[i * 3] = normAttr.getX(i);
      normals[i * 3 + 1] = normAttr.getY(i);
      normals[i * 3 + 2] = normAttr.getZ(i);
    } else {
      normals[i * 3 + 1] = 1;
    }
  }

  work.dispose();
  return { positions, normals, triCount: vertCount / 3 };
}

function buildGeometryFromChunks(
  chunks: Array<{ positions: Float32Array; normals: Float32Array }>,
): THREE.BufferGeometry {
  let totalFloats = 0;
  for (const ch of chunks) totalFloats += ch.positions.length;
  const positions = new Float32Array(totalFloats);
  const normals = new Float32Array(totalFloats);
  let offset = 0;
  for (const ch of chunks) {
    positions.set(ch.positions, offset);
    normals.set(ch.normals, offset);
    offset += ch.positions.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Desimasi cepat berbasis vertex-clustering spasial O(V) agar mesh GLB > 20.000 segitiga
 * turun ke batas aman performa tanpa jeda UI.
 */
function decimateVertexCluster(
  geo: THREE.BufferGeometry,
  targetTriangles = 3600,
): THREE.BufferGeometry {
  const currentTris = countTriangles(geo);
  if (currentTris <= 20000 && currentTris <= targetTriangles * 2) {
    return geo;
  }

  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (!bb) return geo;

  const size = new THREE.Vector3();
  bb.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.05);

  const nonIdx = geo.index ? geo.toNonIndexed() : geo;
  const posAttr = nonIdx.getAttribute('position');
  const triCount = Math.floor(posAttr.count / 3);

  // Tentukan resolusi grid agar jumlah segitiga turun menuju targetTriangles
  const ratio = Math.max(1, triCount / Math.max(200, targetTriangles));
  const gridDiv = Math.max(10, Math.min(48, Math.round(42 / Math.cbrt(ratio))));
  const invStepX = gridDiv / Math.max(size.x, 1e-4);
  const invStepY = gridDiv / Math.max(size.y, 1e-4);
  const invStepZ = gridDiv / Math.max(size.z, 1e-4);

  const clusterSumX: number[] = [];
  const clusterSumY: number[] = [];
  const clusterSumZ: number[] = [];
  const clusterCnt: number[] = [];
  const clusterMap = new Map<string, number>();

  const getCluster = (x: number, y: number, z: number): number => {
    const gx = Math.floor((x - bb.min.x) * invStepX);
    const gy = Math.floor((y - bb.min.y) * invStepY);
    const gz = Math.floor((z - bb.min.z) * invStepZ);
    const key = `${gx}_${gy}_${gz}`;
    let cid = clusterMap.get(key);
    if (cid === undefined) {
      cid = clusterSumX.length;
      clusterMap.set(key, cid);
      clusterSumX.push(0);
      clusterSumY.push(0);
      clusterSumZ.push(0);
      clusterCnt.push(0);
    }
    clusterSumX[cid] += x;
    clusterSumY[cid] += y;
    clusterSumZ[cid] += z;
    clusterCnt[cid] += 1;
    return cid;
  };

  const triA: number[] = [];
  const triB: number[] = [];
  const triC: number[] = [];
  const seenTri = new Set<string>();

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const c0 = getCluster(posAttr.getX(i0), posAttr.getY(i0), posAttr.getZ(i0));
    const c1 = getCluster(posAttr.getX(i0 + 1), posAttr.getY(i0 + 1), posAttr.getZ(i0 + 1));
    const c2 = getCluster(posAttr.getX(i0 + 2), posAttr.getY(i0 + 2), posAttr.getZ(i0 + 2));
    if (c0 === c1 || c1 === c2 || c0 === c2) continue;
    const minC = Math.min(c0, c1, c2);
    const maxC = Math.max(c0, c1, c2);
    const midC = c0 + c1 + c2 - minC - maxC;
    const tKey = `${minC}_${midC}_${maxC}`;
    if (seenTri.has(tKey)) continue;
    seenTri.add(tKey);
    triA.push(c0);
    triB.push(c1);
    triC.push(c2);
  }

  if (nonIdx !== geo) nonIdx.dispose();

  if (triA.length < 24 || maxDim <= 0) {
    return geo;
  }

  const outVerts = new Float32Array(triA.length * 9);
  for (let t = 0; t < triA.length; t++) {
    const ids = [triA[t], triB[t], triC[t]];
    for (let k = 0; k < 3; k++) {
      const cid = ids[k];
      const cnt = clusterCnt[cid] || 1;
      const base = t * 9 + k * 3;
      outVerts[base] = clusterSumX[cid] / cnt;
      outVerts[base + 1] = clusterSumY[cid] / cnt;
      outVerts[base + 2] = clusterSumZ[cid] / cnt;
    }
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.BufferAttribute(outVerts, 3));
  outGeo.computeVertexNormals();
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();
  geo.dispose();
  return outGeo;
}

function combineBoxParts(
  parts: Array<{
    size: [number, number, number];
    pos: [number, number, number];
    rot?: [number, number, number];
    kind?: 'box' | 'cyl';
    cylSegs?: number;
  }>,
): THREE.BufferGeometry {
  const chunks: Array<{ positions: Float32Array; normals: Float32Array }> = [];
  const mat = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const pos = new THREE.Vector3();

  for (const p of parts) {
    const baseGeo =
      p.kind === 'cyl'
        ? new THREE.CylinderGeometry(p.size[0], p.size[0], p.size[1], p.cylSegs ?? 12)
        : new THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]);

    pos.set(p.pos[0], p.pos[1], p.pos[2]);
    if (p.rot) {
      euler.set(p.rot[0], p.rot[1], p.rot[2]);
      quat.setFromEuler(euler);
    } else {
      quat.identity();
    }
    mat.compose(pos, quat, scale);
    const extracted = extractTransformedPosNormal(baseGeo, mat);
    baseGeo.dispose();
    if (extracted) chunks.push(extracted);
  }
  return buildGeometryFromChunks(chunks);
}

function buildProceduralMotorVariants(): VehicleVariantSpec[] {
  // 1. Matic (skuter dek rata, bodi lebar di depan & belakang)
  const maticPaint = combineBoxParts([
    { size: [0.42, 0.42, 0.36], pos: [0, 0.56, 0.42], rot: [-0.22, 0, 0] }, // Tameng depan
    { size: [0.38, 0.16, 0.52], pos: [0, 0.32, 0.08] }, // Dek bawah
    { size: [0.44, 0.32, 0.72], pos: [0, 0.54, -0.34] }, // Bodi belakang
    { size: [0.28, 0.14, 0.24], pos: [0, 0.88, 0.36], rot: [-0.25, 0, 0] }, // Batok lampu stang
    { size: [0.22, 0.06, 0.32], pos: [0, 0.46, 0.56], rot: [0.18, 0, 0] }, // Spakbor depan
  ]);
  const maticDark = combineBoxParts([
    { kind: 'cyl', size: [0.22, 0.12, 0], pos: [0, 0.22, 0.54], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { kind: 'cyl', size: [0.22, 0.13, 0], pos: [0, 0.22, -0.52], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { size: [0.28, 0.11, 0.68], pos: [0, 0.72, -0.26] }, // Jok
    { size: [0.64, 0.06, 0.08], pos: [0, 0.9, 0.32] }, // Stang
    { size: [0.1, 0.11, 0.56], pos: [0.18, 0.25, -0.32], rot: [0.14, 0, 0] }, // Knalpot
  ]);

  // 2. Bebek / Underbone (ramping, dek melengkung, sayap ramping)
  const bebekPaint = combineBoxParts([
    { size: [0.34, 0.38, 0.28], pos: [0, 0.58, 0.42], rot: [-0.32, 0, 0] },
    { size: [0.24, 0.2, 0.55], pos: [0, 0.46, 0.04], rot: [-0.25, 0, 0] },
    { size: [0.3, 0.24, 0.76], pos: [0, 0.58, -0.38] },
    { size: [0.22, 0.1, 0.22], pos: [0, 0.92, 0.36] },
  ]);
  const bebekDark = combineBoxParts([
    { kind: 'cyl', size: [0.25, 0.09, 0], pos: [0, 0.25, 0.58], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { kind: 'cyl', size: [0.25, 0.1, 0], pos: [0, 0.25, -0.56], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { size: [0.24, 0.1, 0.72], pos: [0, 0.74, -0.26] }, // Jok
    { size: [0.62, 0.05, 0.07], pos: [0, 0.92, 0.33] },
    { size: [0.09, 0.1, 0.6], pos: [0.15, 0.26, -0.32], rot: [0.1, 0, 0] },
  ]);

  // 3. Sport / Naked (tangki besar, fairing runcing, ekor naik)
  const sportPaint = combineBoxParts([
    { size: [0.38, 0.26, 0.5], pos: [0, 0.74, 0.08] }, // Tangki bahan bakar
    { size: [0.36, 0.34, 0.42], pos: [0, 0.62, 0.44], rot: [-0.35, 0, 0] }, // Fairing depan
    { size: [0.28, 0.2, 0.62], pos: [0, 0.72, -0.45], rot: [0.24, 0, 0] }, // Buntut sport
    { size: [0.22, 0.06, 0.32], pos: [0, 0.5, 0.6] },
  ]);
  const sportDark = combineBoxParts([
    { kind: 'cyl', size: [0.26, 0.13, 0], pos: [0, 0.26, 0.62], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { kind: 'cyl', size: [0.26, 0.15, 0], pos: [0, 0.26, -0.6], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { size: [0.28, 0.28, 0.46], pos: [0, 0.42, 0.02] }, // Mesin hitam
    { size: [0.24, 0.1, 0.48], pos: [0, 0.76, -0.3] },
    { size: [0.64, 0.06, 0.08], pos: [0, 0.86, 0.36] },
    { size: [0.1, 0.12, 0.58], pos: [0.17, 0.34, -0.38], rot: [0.26, 0, 0] },
  ]);

  // 4. Trail / Dual-sport (roda tinggi, spakbor tinggi, jok panjang datar)
  const trailPaint = combineBoxParts([
    { size: [0.28, 0.22, 0.48], pos: [0, 0.8, 0.08] },
    { size: [0.22, 0.07, 0.42], pos: [0, 0.72, 0.6], rot: [0.16, 0, 0] }, // Spakbor tinggi
    { size: [0.24, 0.16, 0.58], pos: [0, 0.76, -0.46], rot: [0.1, 0, 0] },
    { size: [0.24, 0.2, 0.18], pos: [0, 0.94, 0.45] },
  ]);
  const trailDark = combineBoxParts([
    { kind: 'cyl', size: [0.3, 0.1, 0], pos: [0, 0.3, 0.66], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { kind: 'cyl', size: [0.29, 0.12, 0], pos: [0, 0.29, -0.62], rot: [0, 0, Math.PI / 2], cylSegs: 12 },
    { size: [0.26, 0.32, 0.44], pos: [0, 0.48, 0.02] },
    { size: [0.22, 0.1, 0.72], pos: [0, 0.85, -0.22] },
    { size: [0.74, 0.05, 0.08], pos: [0, 1.02, 0.36] },
    { size: [0.09, 0.1, 0.52], pos: [0.14, 0.64, -0.42] },
  ]);

  return [
    {
      id: 'proc-motor-matic',
      mode: 'motor',
      label: 'Motor Matic',
      paintGeo: maticPaint,
      darkGeo: maticDark,
      triangleCount: countTriangles(maticPaint) + countTriangles(maticDark),
      supportsHelmet: true,
    },
    {
      id: 'proc-motor-bebek',
      mode: 'motor',
      label: 'Motor Bebek',
      paintGeo: bebekPaint,
      darkGeo: bebekDark,
      triangleCount: countTriangles(bebekPaint) + countTriangles(bebekDark),
      supportsHelmet: true,
    },
    {
      id: 'proc-motor-sport',
      mode: 'motor',
      label: 'Motor Sport',
      paintGeo: sportPaint,
      darkGeo: sportDark,
      triangleCount: countTriangles(sportPaint) + countTriangles(sportDark),
      supportsHelmet: true,
    },
    {
      id: 'proc-motor-trail',
      mode: 'motor',
      label: 'Motor Trail',
      paintGeo: trailPaint,
      darkGeo: trailDark,
      triangleCount: countTriangles(trailPaint) + countTriangles(trailDark),
      supportsHelmet: true,
    },
  ];
}

function buildCarWheelsAndBumpers(halfW: number, wheelZ: number, length: number, wheelR = 0.27) {
  return [
    { kind: 'cyl' as const, size: [wheelR, 0.19, 0] as [number, number, number], pos: [-halfW, wheelR, wheelZ] as [number, number, number], rot: [0, 0, Math.PI / 2] as [number, number, number], cylSegs: 12 },
    { kind: 'cyl' as const, size: [wheelR, 0.19, 0] as [number, number, number], pos: [halfW, wheelR, wheelZ] as [number, number, number], rot: [0, 0, Math.PI / 2] as [number, number, number], cylSegs: 12 },
    { kind: 'cyl' as const, size: [wheelR, 0.19, 0] as [number, number, number], pos: [-halfW, wheelR, -wheelZ] as [number, number, number], rot: [0, 0, Math.PI / 2] as [number, number, number], cylSegs: 12 },
    { kind: 'cyl' as const, size: [wheelR, 0.19, 0] as [number, number, number], pos: [halfW, wheelR, -wheelZ] as [number, number, number], rot: [0, 0, Math.PI / 2] as [number, number, number], cylSegs: 12 },
    // Bumper depan & belakang + grille
    { size: [halfW * 1.94, 0.18, 0.14] as [number, number, number], pos: [0, wheelR + 0.04, length / 2 + 0.02] as [number, number, number] },
    { size: [halfW * 1.94, 0.18, 0.14] as [number, number, number], pos: [0, wheelR + 0.04, -length / 2 - 0.02] as [number, number, number] },
  ];
}

function buildProceduralCarVariants(): VehicleVariantSpec[] {
  // 1. City Car (mungil ~3.55 m)
  const cityPaint = combineBoxParts([
    { size: [1.62, 0.52, 3.55], pos: [0, 0.5, 0] },
    { size: [1.38, 0.44, 1.85], pos: [0, 0.96, -0.22] },
  ]);
  const cityDark = combineBoxParts([
    ...buildCarWheelsAndBumpers(0.76, 1.08, 3.55, 0.24),
    { size: [1.42, 0.34, 1.65], pos: [0, 0.95, -0.22] }, // Kaca samping & depan
  ]);

  // 2. Hatchback (~3.95 m)
  const hatchPaint = combineBoxParts([
    { size: [1.74, 0.54, 3.95], pos: [0, 0.52, 0] },
    { size: [1.46, 0.48, 2.2], pos: [0, 0.98, -0.28] },
  ]);
  const hatchDark = combineBoxParts([
    ...buildCarWheelsAndBumpers(0.82, 1.24, 3.95, 0.26),
    { size: [1.5, 0.36, 1.98], pos: [0, 0.97, -0.28] },
  ]);

  // 3. MPV (~4.35 m, kabin panjang 3 baris khas mobil keluarga Indonesia)
  const mpvPaint = combineBoxParts([
    { size: [1.78, 0.62, 4.35], pos: [0, 0.58, 0] },
    { size: [1.58, 0.58, 2.95], pos: [0, 1.15, -0.35] },
  ]);
  const mpvDark = combineBoxParts([
    ...buildCarWheelsAndBumpers(0.84, 1.38, 4.35, 0.28),
    { size: [1.62, 0.42, 2.7], pos: [0, 1.13, -0.35] },
  ]);

  // 4. SUV (~4.4 m, ground clearance lebih tinggi, roof rail)
  const suvPaint = combineBoxParts([
    { size: [1.86, 0.64, 4.4], pos: [0, 0.66, 0] },
    { size: [1.58, 0.56, 2.55], pos: [0, 1.24, -0.3] },
  ]);
  const suvDark = combineBoxParts([
    ...buildCarWheelsAndBumpers(0.88, 1.4, 4.4, 0.32),
    { size: [1.62, 0.4, 2.3], pos: [0, 1.22, -0.3] },
    { size: [0.07, 0.06, 2.1], pos: [-0.58, 1.55, -0.32] },
    { size: [0.07, 0.06, 2.1], pos: [0.58, 1.55, -0.32] },
  ]);

  // 5. Sedan (~4.45 m, bagasi belakang tegas)
  const sedanPaint = combineBoxParts([
    { size: [1.78, 0.54, 4.45], pos: [0, 0.51, 0] },
    { size: [1.46, 0.46, 1.85], pos: [0, 0.98, -0.1] },
  ]);
  const sedanDark = combineBoxParts([
    ...buildCarWheelsAndBumpers(0.84, 1.4, 4.45, 0.26),
    { size: [1.5, 0.34, 1.64], pos: [0, 0.96, -0.1] },
  ]);

  // 6. Pikap Kecil (~4.3 m, kabin depan + bak terbuka belakang)
  const pickupPaint = combineBoxParts([
    { size: [1.74, 0.52, 4.3], pos: [0, 0.54, 0] }, // Sasis + bak luar
    { size: [1.58, 0.62, 1.38], pos: [0, 1.08, 0.72] }, // Kabin depan
  ]);
  const pickupDark = combineBoxParts([
    ...buildCarWheelsAndBumpers(0.82, 1.32, 4.3, 0.28),
    { size: [1.62, 0.38, 1.18], pos: [0, 1.1, 0.72] }, // Kaca kabin
    { size: [1.52, 0.16, 1.95], pos: [0, 0.82, -1.06] }, // Lantai dalam bak
  ]);

  return [
    {
      id: 'proc-car-city',
      mode: 'car',
      label: 'City Car',
      paintGeo: cityPaint,
      darkGeo: cityDark,
      triangleCount: countTriangles(cityPaint) + countTriangles(cityDark),
      supportsHelmet: false,
    },
    {
      id: 'proc-car-hatch',
      mode: 'car',
      label: 'Hatchback',
      paintGeo: hatchPaint,
      darkGeo: hatchDark,
      triangleCount: countTriangles(hatchPaint) + countTriangles(hatchDark),
      supportsHelmet: false,
    },
    {
      id: 'proc-car-mpv',
      mode: 'car',
      label: 'MPV Keluarga',
      paintGeo: mpvPaint,
      darkGeo: mpvDark,
      triangleCount: countTriangles(mpvPaint) + countTriangles(mpvDark),
      supportsHelmet: false,
    },
    {
      id: 'proc-car-suv',
      mode: 'car',
      label: 'SUV',
      paintGeo: suvPaint,
      darkGeo: suvDark,
      triangleCount: countTriangles(suvPaint) + countTriangles(suvDark),
      supportsHelmet: false,
    },
    {
      id: 'proc-car-sedan',
      mode: 'car',
      label: 'Sedan',
      paintGeo: sedanPaint,
      darkGeo: sedanDark,
      triangleCount: countTriangles(sedanPaint) + countTriangles(sedanDark),
      supportsHelmet: false,
    },
    {
      id: 'proc-car-pickup',
      mode: 'car',
      label: 'Pikap Kecil',
      paintGeo: pickupPaint,
      darkGeo: pickupDark,
      triangleCount: countTriangles(pickupPaint) + countTriangles(pickupDark),
      supportsHelmet: false,
    },
  ];
}

/**
 * Mengekstrak model kendaraan GLB menjadi varian instanced yang sudah disederhanakan (< 20k tris),
 * dilepas aksesori polisi/logo mereknya, dan dipisah antara bagian bodi berwarna & bagian gelap.
 */
function buildGlbVehicleVariant(
  sceneGroup: THREE.Group,
  mode: 'motor' | 'car',
  variantId: string,
  label: string,
  targetLengthMeters: number,
): VehicleVariantSpec | null {
  const clone = sceneGroup.clone(true);
  clone.updateMatrixWorld(true);

  // Hitung bounding box mentah setelah menghapus objek polisi/logo
  const toSkip = new Set<THREE.Object3D>();
  clone.traverse((obj) => {
    if (POLICE_OR_BRAND_SKIP_RE.test(obj.name || '')) {
      toSkip.add(obj);
    }
  });
  for (const obj of toSkip) {
    obj.parent?.remove(obj);
  }

  clone.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(clone);
  if (rawBox.isEmpty()) return null;

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  rawBox.getSize(size);
  rawBox.getCenter(center);

  const horizMax = Math.max(size.x, size.z, 1e-4);
  const scaleFactor = targetLengthMeters / horizMax;
  const needRotate90 = size.x > size.z * 1.15;

  const normMatrix = new THREE.Matrix4();
  const tToOrigin = new THREE.Matrix4().makeTranslation(-center.x, -rawBox.min.y, -center.z);
  const sMat = new THREE.Matrix4().makeScale(scaleFactor, scaleFactor, scaleFactor);
  const rMat = needRotate90 ? new THREE.Matrix4().makeRotationY(Math.PI / 2) : new THREE.Matrix4();
  normMatrix.multiplyMatrices(rMat, sMat).multiply(tToOrigin);

  const paintChunks: Array<{ positions: Float32Array; normals: Float32Array }> = [];
  const darkChunks: Array<{ positions: Float32Array; normals: Float32Array }> = [];
  const meshMat = new THREE.Matrix4();

  clone.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const matNames = Array.isArray(mesh.material)
      ? mesh.material.map((m) => m.name || '').join(' ')
      : (mesh.material?.name || '');
    const hint = `${mesh.name || ''} ${matNames}`;
    if (POLICE_OR_BRAND_SKIP_RE.test(hint)) return;

    meshMat.multiplyMatrices(normMatrix, mesh.matrixWorld);
    const extracted = extractTransformedPosNormal(mesh.geometry, meshMat);
    if (!extracted) return;

    if (DARK_PART_RE.test(hint)) {
      darkChunks.push(extracted);
    } else {
      paintChunks.push(extracted);
    }
  });

  if (paintChunks.length === 0 && darkChunks.length === 0) return null;

  let paintGeo =
    paintChunks.length > 0
      ? buildGeometryFromChunks(paintChunks)
      : new THREE.BoxGeometry(0.1, 0.1, 0.1);
  let darkGeo =
    darkChunks.length > 0
      ? buildGeometryFromChunks(darkChunks)
      : new THREE.BoxGeometry(0.08, 0.08, 0.08);

  if (countTriangles(paintGeo) > 20000) {
    paintGeo = decimateVertexCluster(paintGeo, mode === 'motor' ? 2800 : 3400);
  }
  if (countTriangles(darkGeo) > 20000) {
    darkGeo = decimateVertexCluster(darkGeo, mode === 'motor' ? 2200 : 2800);
  }

  return {
    id: variantId,
    mode,
    label,
    paintGeo,
    darkGeo,
    triangleCount: countTriangles(paintGeo) + countTriangles(darkGeo),
    supportsHelmet: mode === 'motor',
  };
}

function createHelmetGeometry(): THREE.BufferGeometry {
  // Helm setengah/full-face sederhana (~64 tris) untuk ditaruh di spion/jok motor terparkir
  const shell = new THREE.SphereGeometry(0.135, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.68);
  const nonIdx = shell.toNonIndexed();
  shell.dispose();
  nonIdx.computeVertexNormals();
  return nonIdx;
}

function createSilhouetteLodGeometry(mode: 'motor' | 'car'): THREE.BufferGeometry {
  if (mode === 'motor') {
    return combineBoxParts([
      { size: [0.4, 0.68, 1.45], pos: [0, 0.42, 0] },
      { size: [0.58, 0.16, 0.24], pos: [0, 0.84, 0.38] },
    ]);
  }
  return combineBoxParts([
    { size: [1.74, 0.56, 4.05], pos: [0, 0.48, 0] },
    { size: [1.46, 0.48, 2.15], pos: [0, 0.98, -0.2] },
  ]);
}

/**
 * Membangun kumpulan varian kendaraan latar belakang:
 * - Menggabungkan model GLB kendaraan yang sudah di-simplify (< 20k tris) & dilepas atribut polisi/logo
 *   bersama varian prosedural multi-bagian khas Indonesia (matic, bebek, sport, trail, city, hatch, MPV, SUV, sedan, pikap).
 */
export function buildVehicleVariantPool(): VehicleVariantPool {
  const motorVariants: VehicleVariantSpec[] = buildProceduralMotorVariants();
  const carVariants: VehicleVariantSpec[] = buildProceduralCarVariants();

  // Muat GLB motor yang sudah terload & lolos penyederhanaan (< 20k tris)
  const glbMotors = assetManager.getLoadedModelsForRole('vehicle:motor');
  glbMotors.forEach((entry, idx) => {
    const spec = buildGlbVehicleVariant(
      entry.scene,
      'motor',
      `glb-motor-${idx}`,
      `Motor GLB ${idx + 1}`,
      1.85,
    );
    if (spec) motorVariants.push(spec);
  });

  // Muat GLB mobil yang sudah di-simplify & dilepas atribut polisi/logo mereknya
  const glbCars = [
    ...assetManager.getLoadedModelsForRole('vehicle:car'),
    ...assetManager.getLoadedModelsForRole('vehicle:general'),
  ];
  glbCars.forEach((entry, idx) => {
    const spec = buildGlbVehicleVariant(
      entry.scene,
      'car',
      `glb-car-${idx}`,
      `Mobil GLB ${idx + 1}`,
      4.15,
    );
    if (spec) carVariants.push(spec);
  });

  const motorLodGeo = createSilhouetteLodGeometry('motor');
  const carLodGeo = createSilhouetteLodGeometry('car');
  const helmetGeo = createHelmetGeometry();

  return {
    motorVariants,
    carVariants,
    motorLodGeo,
    carLodGeo,
    helmetGeo,
    dispose: () => {
      for (const v of motorVariants) {
        v.paintGeo.dispose();
        v.darkGeo.dispose();
      }
      for (const v of carVariants) {
        v.paintGeo.dispose();
        v.darkGeo.dispose();
      }
      motorLodGeo.dispose();
      carLodGeo.dispose();
      helmetGeo.dispose();
    },
  };
}
