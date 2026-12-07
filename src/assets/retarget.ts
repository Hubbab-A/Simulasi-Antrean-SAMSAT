import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Menormalkan nama tulang Mixamo agar kompatibel antar varian ekspor:
 * - "mixamorig:Hips_01" -> "hips"
 * - "mixamorigHips"     -> "hips"
 * - "mixamorig_Hips"    -> "hips"
 */
export function canonicalMixamoBoneName(rawName: string): string {
  let s = rawName.trim();
  s = s.replace(/^mixamorig[:_]?/i, '');
  s = s.replace(/_\d+$/, '');
  return s.toLowerCase();
}

function compactBoneKey(canon: string): string {
  return canon.replace(/[\s_-]+/g, '');
}

/**
 * Memastikan matriks dunia dan skeleton pada Object3D mutakhir pada pose saat ini (tanpa menimpa rest pose bawaan GLB dengan skeleton.pose()).
 */
export function resetSkeletonsToBindPose(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const sk = obj as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh && sk.skeleton) {
      sk.skeleton.update();
    }
  });
}

/**
 * Membangun peta nama tulang kanonik -> nama node asli pada target Object3D.
 */
export function buildBoneNameMap(targetRoot: THREE.Object3D): Map<string, string> {
  const map = new Map<string, string>();
  targetRoot.traverse((obj) => {
    if (!obj.name) return;
    if (
      (obj as THREE.Bone).isBone ||
      /^mixamorig/i.test(obj.name) ||
      obj.type === 'Bone'
    ) {
      const canon = canonicalMixamoBoneName(obj.name);
      if (!map.has(canon)) {
        map.set(canon, obj.name);
      }
      const compact = compactBoneKey(canon);
      if (!map.has(compact)) {
        map.set(compact, obj.name);
      }
    }
  });
  return map;
}

export function collectSkeletonBones(root: THREE.Object3D): THREE.Bone[] {
  const seen = new Set<THREE.Bone>();
  root.traverse((obj) => {
    const asBone = obj as THREE.Bone;
    if (asBone.isBone) {
      seen.add(asBone);
    }
    const asSkinned = obj as THREE.SkinnedMesh;
    if (asSkinned.isSkinnedMesh && asSkinned.skeleton) {
      for (const b of asSkinned.skeleton.bones) {
        if (b) seen.add(b);
      }
    }
  });
  return Array.from(seen);
}

export function findBoneByAliases(
  bones: readonly THREE.Bone[],
  ...aliases: string[]
): THREE.Bone | null {
  const byCompact = new Map<string, THREE.Bone>();
  for (const b of bones) {
    const k = compactBoneKey(canonicalMixamoBoneName(b.name));
    if (!byCompact.has(k)) byCompact.set(k, b);
  }
  for (const alias of aliases) {
    const hit = byCompact.get(compactBoneKey(alias));
    if (hit) return hit;
  }
  return null;
}

/**
 * Mengukur tinggi rest-pose tulang Hips pada ruang lokal parent tulang Hips
 * (ruang tempat track `.position` bekerja), dihitung langsung dari data rangka.
 */
export function measureHipsRestLocalY(root: THREE.Object3D): number | null {
  resetSkeletonsToBindPose(root);
  const bones = collectSkeletonBones(root);
  const hips = findBoneByAliases(bones, 'hips', 'pelvis', 'root');
  if (!hips) return null;

  const py = Math.abs(hips.position.y);
  const pz = Math.abs(hips.position.z);
  if (py >= 1e-4 && py >= pz * 0.5) {
    return py;
  }
  const len = hips.position.length();
  return len > 1e-4 ? len : null;
}

function estimateHipsTrackMedianY(clip: THREE.AnimationClip): number | null {
  for (const track of clip.tracks) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx <= 0) continue;
    const canon = compactBoneKey(canonicalMixamoBoneName(track.name.slice(0, dotIdx)));
    const prop = track.name.slice(dotIdx);
    if ((canon === 'hips' || canon === 'pelvis') && prop === '.position') {
      const ys: number[] = [];
      for (let i = 1; i < track.values.length; i += 3) {
        const y = Math.abs(track.values[i]);
        if (Number.isFinite(y) && y > 1e-4) ys.push(y);
      }
      if (ys.length > 0) {
        ys.sort((a, b) => a - b);
        return ys[Math.floor(ys.length / 2)];
      }
    }
  }
  return null;
}

/**
 * Me-retarget AnimationClip dari rangka sumber ke model target:
 * - Membuang semua track `.position` kecuali `Hips`.
 * - Menskalakan Y pada track `Hips.position` dengan rasio (Hips rest Y target) / (Hips rest Y sumber).
 * - Menghilangkan komponen X dan Z pada `Hips.position` (animasi di tempat; perpindahan via waypoint).
 * - Membuang track `.scale` agar skala tulang tidak berubah.
 */
export function retargetMixamoClip(
  sourceClip: THREE.AnimationClip,
  targetRoot: THREE.Object3D,
  targetName?: string,
  sourceScene?: THREE.Object3D | null,
): THREE.AnimationClip | null {
  const boneMap = buildBoneNameMap(targetRoot);
  if (boneMap.size === 0) return null;

  const targetHipsName = boneMap.get('hips') ?? boneMap.get('pelvis');
  if (!targetHipsName) return null;

  // Pastikan target memiliki tulang kaki & lengan Mixamo yang kompatibel
  const hasLeg =
    boneMap.has('leftupleg') || boneMap.has('leftthigh') || boneMap.has('rightupleg');
  const hasArm = boneMap.has('leftarm') || boneMap.has('leftupperarm') || boneMap.has('rightarm');
  if (!hasLeg || !hasArm) return null;

  const targetHipsRestY = measureHipsRestLocalY(targetRoot);
  const sourceHipsRestY =
    (sourceScene ? measureHipsRestLocalY(sourceScene) : null) ??
    estimateHipsTrackMedianY(sourceClip);

  const hipsScaleRatio =
    targetHipsRestY && sourceHipsRestY && sourceHipsRestY > 1e-4
      ? targetHipsRestY / sourceHipsRestY
      : 1;

  const retargetedTracks: THREE.KeyframeTrack[] = [];
  let matchedBones = 0;

  for (const track of sourceClip.tracks) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx <= 0) continue;

    const rawNodeName = track.name.slice(0, dotIdx);
    const propPath = track.name.slice(dotIdx);
    const canon = compactBoneKey(canonicalMixamoBoneName(rawNodeName));

    // Buang seluruh track .scale agar skala model konsisten
    if (propPath === '.scale') continue;

    // Buang seluruh track .position kecuali Hips
    if (propPath === '.position') {
      if (canon !== 'hips' && canon !== 'pelvis') continue;

      const cloned = track.clone();
      cloned.name = `${targetHipsName}.position`;
      const values = cloned.values;
      for (let i = 0; i + 2 < values.length; i += 3) {
        values[i] = 0;
        values[i + 1] = values[i + 1] * hipsScaleRatio;
        values[i + 2] = 0;
      }
      retargetedTracks.push(cloned);
      matchedBones++;
      continue;
    }

    const targetNodeName = boneMap.get(canon);
    if (!targetNodeName) continue;

    const cloned = track.clone();
    cloned.name = `${targetNodeName}${propPath}`;
    retargetedTracks.push(cloned);
    matchedBones++;
  }

  if (retargetedTracks.length === 0 || matchedBones < 6) return null;

  return new THREE.AnimationClip(
    targetName ?? sourceClip.name,
    sourceClip.duration,
    retargetedTracks,
  );
}

export interface WalkClipAnalysis {
  isRunningOrJumping: boolean;
  estimatedSpeedMps: number;
  recommendedTimeScale: number;
  maxBothFeetAirborneMeters: number;
}

const _probeV = new THREE.Vector3();

/**
 * Memeriksa apakah klip jalan benar-benar berjalan (bukan lari/melompat dengan dua telapak terangkat)
 * serta menghitung timeScale mixer agar selaras dengan kecepatan jalan visual (1.2 m/s).
 */
export function analyzeWalkClip(
  retargetedClip: THREE.AnimationClip,
  rawSourceClip: THREE.AnimationClip,
  targetRoot: THREE.Object3D,
  visualWalkSpeedMps = 1.2,
  ankleSoleOffsetMeters = 0.08,
  toeSoleOffsetMeters = 0.02,
): WalkClipAnalysis {
  const duration = Math.max(0.1, retargetedClip.duration);
  const probeRoot = SkeletonUtils.clone(targetRoot) as THREE.Group;
  probeRoot.position.set(0, 0, 0);
  probeRoot.rotation.set(0, 0, 0);

  const bones = collectSkeletonBones(probeRoot);
  const leftFoot = findBoneByAliases(bones, 'leftfoot', 'leftankle');
  const rightFoot = findBoneByAliases(bones, 'rightfoot', 'rightankle');
  const leftToe = findBoneByAliases(bones, 'lefttoebase', 'lefttoeend', 'leftankleend');
  const rightToe = findBoneByAliases(bones, 'righttoebase', 'righttoeend', 'rightankleend');
  const hips = findBoneByAliases(bones, 'hips', 'pelvis', 'root');

  if (!leftFoot || !rightFoot) {
    return {
      isRunningOrJumping: false,
      estimatedSpeedMps: visualWalkSpeedMps,
      recommendedTimeScale: 1,
      maxBothFeetAirborneMeters: 0,
    };
  }

  const mixer = new THREE.AnimationMixer(probeRoot);
  const action = mixer.clipAction(retargetedClip);
  action.play();

  const samples = 24;
  const leftSoleYs: number[] = [];
  const rightSoleYs: number[] = [];
  const leftZs: number[] = [];
  const rightZs: number[] = [];
  const hipYs: number[] = [];

  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * duration;
    mixer.setTime(t);
    probeRoot.updateMatrixWorld(true);

    leftFoot.getWorldPosition(_probeV);
    let lSole = _probeV.y - ankleSoleOffsetMeters;
    let lz = _probeV.z;
    if (leftToe) {
      leftToe.getWorldPosition(_probeV);
      lSole = Math.min(lSole, _probeV.y - toeSoleOffsetMeters);
    }

    rightFoot.getWorldPosition(_probeV);
    let rSole = _probeV.y - ankleSoleOffsetMeters;
    let rz = _probeV.z;
    if (rightToe) {
      rightToe.getWorldPosition(_probeV);
      rSole = Math.min(rSole, _probeV.y - toeSoleOffsetMeters);
    }

    if (hips) {
      hips.getWorldPosition(_probeV);
      hipYs.push(_probeV.y);
    }

    leftSoleYs.push(lSole);
    rightSoleYs.push(rSole);
    leftZs.push(lz);
    rightZs.push(rz);
  }

  mixer.stopAllAction();
  mixer.uncacheRoot(probeRoot);

  let minFloorY = Infinity;
  for (let i = 0; i < samples; i++) {
    minFloorY = Math.min(minFloorY, leftSoleYs[i], rightSoleYs[i]);
  }

  const airThreshold = 0.045;
  let bothAirCount = 0;
  let maxBothAir = 0;
  let maxStrideSpan = 0;

  for (let i = 0; i < samples; i++) {
    const lClear = leftSoleYs[i] - minFloorY;
    const rClear = rightSoleYs[i] - minFloorY;
    const bothMin = Math.min(lClear, rClear);
    if (bothMin > airThreshold) {
      bothAirCount++;
    }
    if (bothMin > maxBothAir) maxBothAir = bothMin;
    maxStrideSpan = Math.max(maxStrideSpan, Math.abs(leftZs[i] - rightZs[i]));
  }

  let hipRange = 0;
  if (hipYs.length > 0) {
    const minH = Math.min(...hipYs);
    const maxH = Math.max(...hipYs);
    hipRange = maxH - minH;
  }

  // Jika > 15% siklus kedua kaki terangkat bersamaan atau pinggul memantul tinggi -> klip lari/melompat
  const isRunningOrJumping =
    bothAirCount >= Math.max(3, Math.floor(samples * 0.16)) || hipRange > 0.16;

  // Hitung panjang langkah dari jarak tumpuan telapak per siklus (atau gerak Z Hips sumber jika ada)
  let rawZDisp = 0;
  for (const tr of rawSourceClip.tracks) {
    const dotIdx = tr.name.indexOf('.');
    if (dotIdx <= 0) continue;
    const canon = compactBoneKey(canonicalMixamoBoneName(tr.name.slice(0, dotIdx)));
    if ((canon === 'hips' || canon === 'pelvis') && tr.name.slice(dotIdx) === '.position') {
      const vals = tr.values;
      if (vals.length >= 6) {
        rawZDisp = Math.abs(vals[vals.length - 1] - vals[2]);
      }
    }
  }

  const cycleMeters = Math.max(0.4, maxStrideSpan * 2, rawZDisp > 0.3 && rawZDisp < 5 ? rawZDisp : 0);
  const estimatedSpeedMps = cycleMeters / duration;
  const recommendedTimeScale = THREE.MathUtils.clamp(
    visualWalkSpeedMps / Math.max(0.25, estimatedSpeedMps),
    0.6,
    1.6,
  );

  return {
    isRunningOrJumping,
    estimatedSpeedMps,
    recommendedTimeScale,
    maxBothFeetAirborneMeters: maxBothAir,
  };
}
