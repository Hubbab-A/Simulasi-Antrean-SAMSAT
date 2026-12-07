import * as THREE from 'three';
import { assetManager } from './assetManager';
import {
  analyzeWalkClip,
  canonicalMixamoBoneName,
  collectSkeletonBones,
  findBoneByAliases,
  resetSkeletonsToBindPose,
  retargetMixamoClip,
} from './retarget';
import type { AnimationRole, AssetRole, PersonRole } from './types';

export interface PersonInstance {
  isProcedural: boolean;
  modelPath: string;
  genderHint: 'female' | 'male' | 'neutral';
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  playState: (desired: AnimationRole) => void;
  setGlideOnly: (glide: boolean) => void;
  update: (deltaSec: number) => void;
  /**
   * Menempelkan telapak kaki ke lantai lokal `localFloorY` (ditambah `offsetY` manual pengguna).
   * Saat duduk, hanya koreksi Y halus tanpa menggeser X/Z.
   */
  groundToFloor: (localFloorY: number, isSeated?: boolean, smooth?: boolean) => void;
  getLowestSoleWorldY: () => number;
  getHeadWorldY: () => number;
  getLastCorrectionCm: () => number;
  dispose: () => void;
}

function deterministicFloat(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function getPersonRolePoolOrder(role: PersonRole): AssetRole[] {
  if (role === 'citizen') return ['person:citizen', 'person:staff', 'person:guard'];
  if (role === 'staff') return ['person:staff', 'person:guard', 'person:citizen'];
  return ['person:guard', 'person:staff', 'person:citizen'];
}

function isSeatedRole(role: AnimationRole): boolean {
  return role === 'sitIdle' || role === 'sit' || role === 'type';
}

interface RiggedSlots {
  hips: THREE.Bone | null;
  spine: THREE.Bone | null;
  spine2: THREE.Bone | null;
  neck: THREE.Bone | null;
  head: THREE.Bone | null;
  headTop: THREE.Bone | null;
  leftArm: THREE.Bone | null;
  leftForeArm: THREE.Bone | null;
  leftHand: THREE.Bone | null;
  rightArm: THREE.Bone | null;
  rightForeArm: THREE.Bone | null;
  rightHand: THREE.Bone | null;
  leftUpLeg: THREE.Bone | null;
  leftLeg: THREE.Bone | null;
  leftFoot: THREE.Bone | null;
  leftToe: THREE.Bone | null;
  rightUpLeg: THREE.Bone | null;
  rightLeg: THREE.Bone | null;
  rightFoot: THREE.Bone | null;
  rightToe: THREE.Bone | null;
}

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _parentPos = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

function matchBoneSlots(bones: THREE.Bone[]): RiggedSlots {
  const byCanon = new Map<string, THREE.Bone>();
  for (const b of bones) {
    const canon = canonicalMixamoBoneName(b.name).replace(/[\s_-]+/g, '');
    if (!byCanon.has(canon)) {
      byCanon.set(canon, b);
    }
  }

  const pick = (...candidates: string[]): THREE.Bone | null => {
    for (const c of candidates) {
      const hit = byCanon.get(c);
      if (hit) return hit;
    }
    return null;
  };

  return {
    hips: pick('hips', 'pelvis', 'root'),
    spine: pick('spine', 'spine1'),
    spine2: pick('spine2', 'spine3', 'chest'),
    neck: pick('neck'),
    head: pick('head'),
    headTop: pick('headtopend', 'headend'),
    leftArm: pick('leftarm', 'leftupperarm', 'leftshoulder'),
    leftForeArm: pick('leftforearm', 'leftlowerarm', 'leftelbow'),
    leftHand: pick('lefthand', 'leftwrist'),
    rightArm: pick('rightarm', 'rightupperarm', 'rightshoulder'),
    rightForeArm: pick('rightforearm', 'rightlowerarm', 'rightelbow'),
    rightHand: pick('righthand', 'rightwrist'),
    leftUpLeg: pick('leftupleg', 'leftthigh', 'lefthip'),
    leftLeg: pick('leftleg', 'leftcalf', 'leftshin', 'leftknee'),
    leftFoot: pick('leftfoot', 'leftankle'),
    leftToe: pick('lefttoebase', 'lefttoeend', 'leftankleend'),
    rightUpLeg: pick('rightupleg', 'rightthigh', 'righthip'),
    rightLeg: pick('rightleg', 'rightcalf', 'rightshin', 'rightknee'),
    rightFoot: pick('rightfoot', 'rightankle'),
    rightToe: pick('righttoebase', 'righttoeend', 'rightankleend'),
  };
}

function firstChildBone(bone: THREE.Bone | null): THREE.Bone | null {
  if (!bone) return null;
  for (const child of bone.children) {
    if ((child as THREE.Bone).isBone) return child as THREE.Bone;
  }
  return null;
}

/**
 * Menghitung quaternion target agar arah tulang (bone -> childBone) sejajar dengan targetDirRoot
 * pada ruang lokal parent tulang tersebut (independen terhadap orientasi roll tulang asli).
 */
function alignBoneTowardRootDir(
  root: THREE.Object3D,
  bone: THREE.Bone,
  childBone: THREE.Bone,
  targetDirRoot: THREE.Vector3,
): THREE.Quaternion {
  root.updateMatrixWorld(true);
  bone.getWorldPosition(_v0);
  childBone.getWorldPosition(_v1);
  root.worldToLocal(_v0);
  root.worldToLocal(_v1);

  const curDirRoot = _v1.sub(_v0);
  if (curDirRoot.lengthSq() < 1e-8) {
    return bone.quaternion.clone();
  }
  curDirRoot.normalize();

  const parent = bone.parent ?? root;
  parent.getWorldQuaternion(_q0);
  root.getWorldQuaternion(_q1);
  const rootToParent = _q0.invert().multiply(_q1);

  const curDirParent = curDirRoot.clone().applyQuaternion(rootToParent).normalize();
  const targetDirParent = targetDirRoot.clone().normalize().applyQuaternion(rootToParent).normalize();

  const deltaQ = _q2.setFromUnitVectors(curDirParent, targetDirParent);
  return deltaQ.clone().multiply(bone.quaternion);
}

/**
 * Mengembalikan sumbu root (mis. +X untuk ayunan langkah kaki/lengan ke depan +Z) dalam ruang lokal parent tulang.
 */
function getRootAxisInParent(
  root: THREE.Object3D,
  bone: THREE.Bone,
  rootAxis: THREE.Vector3,
): THREE.Vector3 {
  const parent = bone.parent ?? root;
  parent.getWorldQuaternion(_q0);
  root.getWorldQuaternion(_q1);
  const rootToParent = _q0.invert().multiply(_q1);
  return rootAxis.clone().applyQuaternion(rootToParent).normalize();
}

interface ProceduralRigController {
  hasRig: boolean;
  slots: RiggedSlots;
  setPose: (role: AnimationRole, phase: number, deltaSec: number, glideOnly: boolean) => void;
  resetImmediate: (role: AnimationRole) => void;
}

function createProceduralRigController(
  root: THREE.Group,
  ankleSoleOffsetNormalized: number,
  targetHeightMeters: number,
): ProceduralRigController {
  resetSkeletonsToBindPose(root);
  const bones = collectSkeletonBones(root);
  const slots = matchBoneSlots(bones);
  const hasRig = Boolean(slots.hips && (slots.leftArm || slots.leftUpLeg));

  if (!hasRig) {
    // Model statis tanpa skeleton: PERTAHANKAN offset dasar (baseRestY) agar tidak tenggelam ke lantai!
    const inner = root.children[0] ?? null;
    const baseInnerY = inner ? inner.position.y : 0;
    let curTilt = 0;
    const applyStatic = (role: AnimationRole, dt: number, immediate = false) => {
      const isSit = isSeatedRole(role);
      const targetTilt = isSit ? -0.05 : 0;
      const alpha = immediate ? 1 : 1 - Math.exp(-10 * dt);
      curTilt = THREE.MathUtils.lerp(curTilt, targetTilt, alpha);
      if (inner) {
        inner.position.y = baseInnerY;
        inner.rotation.x = curTilt;
      }
    };
    return {
      hasRig: false,
      slots,
      setPose: (role, _phase, dt) => applyStatic(role, dt, false),
      resetImmediate: (role) => applyStatic(role, 0.016, true),
    };
  }

  // 1. Simpan quaternion & posisi rest asli semua tulang utama
  const restQuats = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of bones) {
    restQuats.set(b, b.quaternion.clone());
  }
  const hipsRestPos = slots.hips ? slots.hips.position.clone() : new THREE.Vector3();

  // 2. Hitung pose berdiri netral (turunkan lengan dari T-pose / A-pose ke sisi badan)
  const neutralQuats = new Map<THREE.Bone, THREE.Quaternion>();
  for (const [b, q] of restQuats) {
    neutralQuats.set(b, q.clone());
  }

  root.updateMatrixWorld(true);
  const lowerArmIfNeeded = (arm: THREE.Bone | null, foreArm: THREE.Bone | null, defaultSideSign: number) => {
    if (!arm) return;
    const child = foreArm ?? firstChildBone(arm);
    if (!child) return;

    arm.getWorldPosition(_v0);
    child.getWorldPosition(_v1);
    root.worldToLocal(_v0);
    root.worldToLocal(_v1);
    const armDir = _v1.clone().sub(_v0);
    if (armDir.lengthSq() < 1e-8) return;
    armDir.normalize();

    if (armDir.y > -0.78) {
      const sideSign = Math.abs(armDir.x) > 0.1 ? Math.sign(armDir.x) : defaultSideSign;
      const targetDir = new THREE.Vector3(sideSign * 0.16, -0.98, 0.06).normalize();
      const qLowered = alignBoneTowardRootDir(root, arm, child, targetDir);
      arm.quaternion.copy(qLowered);
      neutralQuats.set(arm, qLowered.clone());
    }
  };

  lowerArmIfNeeded(slots.leftArm, slots.leftForeArm, 1);
  lowerArmIfNeeded(slots.rightArm, slots.rightForeArm, -1);

  for (const [b, q] of neutralQuats) {
    b.quaternion.copy(q);
  }
  root.updateMatrixWorld(true);

  // 3. Ukur tinggi paha, betis, dan posisi hips saat berdiri (dalam ruang root lokal)
  const measureLocalDist = (a: THREE.Bone | null, b: THREE.Bone | null, fallback: number): number => {
    if (!a || !b) return fallback;
    a.getWorldPosition(_v0);
    b.getWorldPosition(_v1);
    root.worldToLocal(_v0);
    root.worldToLocal(_v1);
    const d = _v0.distanceTo(_v1);
    return d > 1e-4 ? d : fallback;
  };

  const upLeg = slots.leftUpLeg ?? slots.rightUpLeg;
  const knee = slots.leftLeg ?? slots.rightLeg;
  const ankle = slots.leftFoot ?? slots.rightFoot;

  const thighLenRoot = measureLocalDist(upLeg, knee, 0.42);
  const shinLenRoot = measureLocalDist(knee, ankle, 0.40);

  let hipsStandingRootY = 0.96;
  if (slots.hips) {
    slots.hips.getWorldPosition(_v0);
    root.worldToLocal(_v0);
    hipsStandingRootY = _v0.y;
  }

  // Konversi skala jarak hips-ke-lantai dari root local ke hips.parent local
  let hipsLocalDropForSeat = 0.42;
  const seatHeightInRoot = 0.51 / Math.max(0.8, targetHeightMeters / 1.7);
  const targetKneeRootY = Math.max(0.36, ankleSoleOffsetNormalized + shinLenRoot);

  if (slots.hips) {
    const hipParent = slots.hips.parent ?? root;
    const hipsDownWorldDir = new THREE.Vector3(0, -1, 0);
    // Ukur berapa unit hips.parent yang setara 1 meter di ruang root
    slots.hips.getWorldPosition(_v0);
    _v1.copy(_v0).addScaledVector(hipsDownWorldDir, 0.5);
    hipParent.worldToLocal(_v0);
    hipParent.worldToLocal(_v1);
    const parentUnitsPerRootMeter = _v0.distanceTo(_v1) / 0.5;
    const desiredDropRootMeters = Math.max(0.24, hipsStandingRootY - seatHeightInRoot);
    hipsLocalDropForSeat = desiredDropRootMeters * (parentUnitsPerRootMeter > 1e-4 ? parentUnitsPerRootMeter : 1);
  }

  const hipsDownAxis = slots.hips
    ? getRootAxisInParent(root, slots.hips, new THREE.Vector3(0, -1, 0))
    : new THREE.Vector3(0, -1, 0);
  const hipsSitPos = hipsRestPos.clone().addScaledVector(hipsDownAxis, hipsLocalDropForSeat);

  // 4. Precompute quaternion duduk (paha ke depan +Z menuju tinggi lutut, betis vertikal ke bawah -Y sehingga telapak di y=0)
  const sitQuats = new Map<THREE.Bone, THREE.Quaternion>();
  const thighDy = targetKneeRootY - seatHeightInRoot;
  const thighDz = Math.sqrt(Math.max(0.04, thighLenRoot * thighLenRoot - thighDy * thighDy));

  const computeLegSit = (
    legUp: THREE.Bone | null,
    legLower: THREE.Bone | null,
    foot: THREE.Bone | null,
    defaultSideSign: number,
  ) => {
    if (!legUp) return;
    const kneeChild = legLower ?? firstChildBone(legUp);
    if (kneeChild) {
      const targetThighDir = new THREE.Vector3(
        defaultSideSign * 0.03 * thighLenRoot,
        thighDy,
        thighDz,
      ).normalize();
      const qThigh = alignBoneTowardRootDir(root, legUp, kneeChild, targetThighDir);
      legUp.quaternion.copy(qThigh);
      sitQuats.set(legUp, qThigh.clone());
      legUp.updateMatrixWorld(true);
    }
    if (legLower) {
      const ankleChild = foot ?? firstChildBone(legLower);
      if (ankleChild) {
        const targetShinDir = new THREE.Vector3(0, -0.996, 0.05).normalize();
        const qShin = alignBoneTowardRootDir(root, legLower, ankleChild, targetShinDir);
        legLower.quaternion.copy(qShin);
        sitQuats.set(legLower, qShin.clone());
      }
    }
  };
  computeLegSit(slots.leftUpLeg, slots.leftLeg, slots.leftFoot, 1);
  computeLegSit(slots.rightUpLeg, slots.rightLeg, slots.rightFoot, -1);

  for (const [b, q] of neutralQuats) {
    b.quaternion.copy(q);
  }
  root.updateMatrixWorld(true);

  const rootX = new THREE.Vector3(1, 0, 0);
  const rootY = new THREE.Vector3(0, 1, 0);
  const axisCache = new Map<string, THREE.Vector3>();
  const getAxis = (bone: THREE.Bone | null, axis: THREE.Vector3, key: string): THREE.Vector3 | null => {
    if (!bone) return null;
    let cached = axisCache.get(key);
    if (!cached) {
      cached = getRootAxisInParent(root, bone, axis);
      axisCache.set(key, cached);
    }
    return cached;
  };

  const leftArmX = getAxis(slots.leftArm, rootX, 'laX');
  const rightArmX = getAxis(slots.rightArm, rootX, 'raX');
  const leftForeArmX = getAxis(slots.leftForeArm, rootX, 'lfaX');
  const rightForeArmX = getAxis(slots.rightForeArm, rootX, 'rfaX');
  const leftUpLegX = getAxis(slots.leftUpLeg, rootX, 'lulX');
  const rightUpLegX = getAxis(slots.rightUpLeg, rootX, 'rulX');
  const leftLegX = getAxis(slots.leftLeg, rootX, 'llX');
  const rightLegX = getAxis(slots.rightLeg, rootX, 'rlX');
  const spineX = getAxis(slots.spine, rootX, 'spX');
  const headX = getAxis(slots.head, rootX, 'hdX');
  const headY = getAxis(slots.head, rootY, 'hdY');

  const tmpTarget = new THREE.Quaternion();
  const tmpRot = new THREE.Quaternion();

  const applyRotatedBone = (
    bone: THREE.Bone | null,
    axis: THREE.Vector3 | null,
    angle: number,
    alpha: number,
    baseMap: Map<THREE.Bone, THREE.Quaternion> = neutralQuats,
  ) => {
    if (!bone) return;
    const base = baseMap.get(bone);
    if (!base) return;
    if (axis && Math.abs(angle) > 1e-5) {
      tmpRot.setFromAxisAngle(axis, angle);
      tmpTarget.copy(tmpRot).multiply(base);
    } else {
      tmpTarget.copy(base);
    }
    bone.quaternion.slerp(tmpTarget, alpha);
  };

  const updatePose = (role: AnimationRole, phase: number, dt: number, glideOnly: boolean, immediate = false) => {
    const alpha = immediate ? 1 : 1 - Math.exp(-12 * Math.min(dt, 0.1));

    const isSeated = isSeatedRole(role);
    const isWalk = role === 'walk' && !glideOnly;
    const isTalk = role === 'talk';
    const isType = role === 'type';

    if (slots.hips) {
      const targetHipPos = isSeated ? hipsSitPos : hipsRestPos;
      slots.hips.position.lerp(targetHipPos, alpha);
      applyRotatedBone(slots.hips, null, 0, alpha, neutralQuats);
    }

    if (isSeated) {
      applyRotatedBone(slots.leftUpLeg, null, 0, alpha, sitQuats);
      applyRotatedBone(slots.rightUpLeg, null, 0, alpha, sitQuats);
      applyRotatedBone(slots.leftLeg, null, 0, alpha, sitQuats);
      applyRotatedBone(slots.rightLeg, null, 0, alpha, sitQuats);

      const typeRipple = isType ? Math.sin(phase * 2.1) * 0.06 : 0;
      const armFwd = isType ? -0.32 : -0.18;
      const foreFwd = isType ? -0.78 : -0.58;
      applyRotatedBone(slots.leftArm, leftArmX, armFwd + typeRipple, alpha);
      applyRotatedBone(slots.rightArm, rightArmX, armFwd - typeRipple, alpha);
      applyRotatedBone(slots.leftForeArm, leftForeArmX, foreFwd - typeRipple, alpha);
      applyRotatedBone(slots.rightForeArm, rightForeArmX, foreFwd + typeRipple, alpha);

      applyRotatedBone(slots.spine, spineX, Math.sin(phase * 0.45) * 0.015, alpha);
      applyRotatedBone(slots.head, headX, isType ? 0.08 : Math.sin(phase * 0.4) * 0.02, alpha);
      return;
    }

    if (isWalk) {
      // Berjalan sinusoidal 1.8 Hz tanpa lompatan (phase maju pada 2*PI*1.8 rad/s)
      const stride = Math.sin(phase);
      const oppStride = -stride;
      const leftThighFwd = -stride * 0.40;
      const rightThighFwd = -oppStride * 0.40;
      const leftKneeBend = Math.max(0, -stride) * 0.46;
      const rightKneeBend = Math.max(0, -oppStride) * 0.46;

      applyRotatedBone(slots.leftUpLeg, leftUpLegX, leftThighFwd, alpha);
      applyRotatedBone(slots.rightUpLeg, rightUpLegX, rightThighFwd, alpha);
      applyRotatedBone(slots.leftLeg, leftLegX, leftKneeBend, alpha);
      applyRotatedBone(slots.rightLeg, rightLegX, rightKneeBend, alpha);

      applyRotatedBone(slots.leftArm, leftArmX, -oppStride * 0.25, alpha);
      applyRotatedBone(slots.rightArm, rightArmX, -stride * 0.25, alpha);
      applyRotatedBone(slots.leftForeArm, leftForeArmX, -0.16, alpha);
      applyRotatedBone(slots.rightForeArm, rightForeArmX, -0.16, alpha);

      applyRotatedBone(slots.spine, spineX, 0.025, alpha);
      applyRotatedBone(slots.head, headX, 0, alpha);
      return;
    }

    applyRotatedBone(slots.leftUpLeg, null, 0, alpha, neutralQuats);
    applyRotatedBone(slots.rightUpLeg, null, 0, alpha, neutralQuats);
    applyRotatedBone(slots.leftLeg, null, 0, alpha, neutralQuats);
    applyRotatedBone(slots.rightLeg, null, 0, alpha, neutralQuats);

    if (isTalk) {
      const gesture = Math.sin(phase * 0.7) * 0.11;
      applyRotatedBone(slots.leftArm, leftArmX, -0.14 + gesture * 0.4, alpha);
      applyRotatedBone(slots.rightArm, rightArmX, -0.22 - gesture * 0.5, alpha);
      applyRotatedBone(slots.leftForeArm, leftForeArmX, -0.45 + gesture, alpha);
      applyRotatedBone(slots.rightForeArm, rightForeArmX, -0.58 - gesture, alpha);
      applyRotatedBone(slots.spine, spineX, Math.sin(phase * 0.35) * 0.02, alpha);
      if (slots.head && headY && headX) {
        tmpRot.setFromAxisAngle(headY, Math.sin(phase * 0.5) * 0.08);
        const base = neutralQuats.get(slots.head)!;
        tmpTarget.copy(tmpRot).multiply(base);
        slots.head.quaternion.slerp(tmpTarget, alpha);
      }
    } else {
      const breath = Math.sin(phase * 0.3) * 0.012;
      applyRotatedBone(slots.leftArm, leftArmX, 0, alpha);
      applyRotatedBone(slots.rightArm, rightArmX, 0, alpha);
      applyRotatedBone(slots.leftForeArm, leftForeArmX, -0.06, alpha);
      applyRotatedBone(slots.rightForeArm, rightForeArmX, -0.06, alpha);
      applyRotatedBone(slots.spine, spineX, breath, alpha);
      applyRotatedBone(slots.head, headX, 0, alpha);
    }
  };

  return {
    hasRig: true,
    slots,
    setPose: (role, phase, dt, glideOnly) => updatePose(role, phase, dt, glideOnly, false),
    resetImmediate: (role) => updatePose(role, 0, 0.016, false, true),
  };
}

function chooseTargetHeightMeters(
  genderHint: 'female' | 'male' | 'neutral',
  seed: number,
): number {
  const u = deterministicFloat(seed);
  if (genderHint === 'female') {
    return 1.58 + u * 0.1; // 1.58 - 1.68 m
  }
  if (genderHint === 'male') {
    return 1.65 + u * 0.13; // 1.65 - 1.78 m
  }
  return 1.58 + u * 0.18; // 1.58 - 1.76 m (dalam rentang 1.55 - 1.80 m)
}

/**
 * Membuat karakter 3D untuk peran tertentu (citizen/staff/guard) secara deterministik dari seed.
 * - Hanya ambil mesh dan skeleton dari GLB; abaikan semua AnimationClip bawaan file model.
 * - Normalisasi skala tinggi pada group akar: perempuan 1.58-1.68 m, laki-laki 1.65-1.78 m.
 * - Retarget klip eksternal dengan penskalaan Hips Y dinamis, penolakan klip jalan melompat, dan grounding telapak per frame.
 */
export function createPerson(
  role: PersonRole,
  seed: number,
  specificPath?: string,
): PersonInstance | null {
  let chosenModel: ReturnType<typeof assetManager.getModel> = null;

  if (specificPath) {
    chosenModel = assetManager.getModelByPath(specificPath);
  }
  if (!chosenModel) {
    const roleOrder = getPersonRolePoolOrder(role);
    for (const r of roleOrder) {
      const m = assetManager.getModel(r, seed);
      if (m) {
        chosenModel = m;
        break;
      }
    }
  }

  if (!chosenModel) {
    return null;
  }

  const entry = chosenModel.entry;
  const transform = assetManager.getTransform(entry.path);
  const targetHeight = chooseTargetHeightMeters(entry.genderHint, seed);
  const heightRatio = targetHeight / 1.7;
  chosenModel.group.scale.setScalar(heightRatio);

  const totalNormMultiplier = heightRatio * transform.scale;
  const ankleSoleOffsetWorld = entry.ankleSoleOffsetNormalized * totalNormMultiplier;
  const toeSoleOffsetWorld = entry.toeSoleOffsetNormalized * totalNormMultiplier;
  const manualOffsetYWorld = transform.offsetY * heightRatio;

  const mixer = new THREE.AnimationMixer(chosenModel.group);
  const actions = new Map<AnimationRole, THREE.AnimationAction>();

  const animRoles: AnimationRole[] = [
    'idle',
    'sitIdle',
    'walk',
    'sit',
    'talk',
    'type',
  ];

  for (const aRole of animRoles) {
    const externalEntries = assetManager.getAnimationEntriesForRole(aRole);
    for (let i = 0; i < externalEntries.length; i++) {
      const item = externalEntries[i];
      const clip = retargetMixamoClip(
        item.clip,
        chosenModel.group,
        `retargeted_${aRole}_${i}`,
        item.sourceScene,
      );
      if (!clip) continue;

      if (aRole === 'walk') {
        const analysis = analyzeWalkClip(
          clip,
          item.clip,
          chosenModel.group,
          1.2,
          ankleSoleOffsetWorld,
          toeSoleOffsetWorld,
        );
        if (analysis.isRunningOrJumping) {
          // Tolak klip jalan yang mengangkat kedua telapak bersamaan (lari/melompat)
          continue;
        }
        const action = mixer.clipAction(clip);
        action.loop = THREE.LoopRepeat;
        action.timeScale = analysis.recommendedTimeScale;
        actions.set(aRole, action);
        break;
      }

      const action = mixer.clipAction(clip);
      action.loop = THREE.LoopRepeat;
      actions.set(aRole, action);
      break;
    }
  }

  const proceduralRig = createProceduralRigController(
    chosenModel.group,
    ankleSoleOffsetWorld,
    targetHeight * transform.scale,
  );

  // Kumpulkan sensor telapak untuk grounding cepat tiap frame tanpa Box3.setFromObject
  const ankleSensors = [
    proceduralRig.slots.leftFoot,
    proceduralRig.slots.rightFoot,
  ].filter((b): b is THREE.Bone => b !== null);
  const toeSensors = [
    proceduralRig.slots.leftToe,
    proceduralRig.slots.rightToe,
  ].filter((b): b is THREE.Bone => b !== null);
  const staticInner = chosenModel.group.children[0] ?? null;
  const staticBottomLocalPoint = new THREE.Vector3(0, entry.baseMinY, 0);

  let currentDesired: AnimationRole = role === 'staff' ? 'sitIdle' : 'idle';
  let activeAction: THREE.AnimationAction | null = null;
  let activeClipRole: AnimationRole | null = null;
  let phase = (Math.abs(seed) * 1.37) % (Math.PI * 2);
  let glideOnly = false;
  let lastCorrectionCm = 0;

  const measureLowestSoleWorldY = (): number => {
    chosenModel.group.updateMatrixWorld(true);
    if (ankleSensors.length > 0 || toeSensors.length > 0) {
      let minSole = Infinity;
      for (const b of ankleSensors) {
        b.getWorldPosition(_v0);
        minSole = Math.min(minSole, _v0.y - ankleSoleOffsetWorld);
      }
      for (const b of toeSensors) {
        b.getWorldPosition(_v0);
        minSole = Math.min(minSole, _v0.y - toeSoleOffsetWorld);
      }
      if (Number.isFinite(minSole)) return minSole;
    }
    if (staticInner) {
      _v0.copy(staticBottomLocalPoint).applyMatrix4(staticInner.matrixWorld);
      return _v0.y;
    }
    chosenModel.group.getWorldPosition(_v0);
    return _v0.y;
  };

  const getHeadWorldY = (): number => {
    chosenModel.group.updateMatrixWorld(true);
    if (proceduralRig.slots.headTop) {
      proceduralRig.slots.headTop.getWorldPosition(_v0);
      return _v0.y;
    }
    if (proceduralRig.slots.head) {
      proceduralRig.slots.head.getWorldPosition(_v0);
      return _v0.y + 0.18 * totalNormMultiplier;
    }
    chosenModel.group.getWorldPosition(_v0);
    return _v0.y + targetHeight * transform.scale;
  };

  const groundToFloor = (localFloorY: number, _isSeated = false, smooth = true) => {
    const lowestSoleWorldY = measureLowestSoleWorldY();
    const parentWorldY = chosenModel.group.parent
      ? chosenModel.group.parent.getWorldPosition(_parentPos).y
      : 0;
    const targetSoleWorldY = parentWorldY + localFloorY + manualOffsetYWorld;
    const deltaY = targetSoleWorldY - lowestSoleWorldY;
    if (!Number.isFinite(deltaY) || Math.abs(deltaY) > 4.0) return;

    const targetRootY = chosenModel.group.position.y + deltaY;
    const nextY = smooth
      ? THREE.MathUtils.lerp(chosenModel.group.position.y, targetRootY, 0.3)
      : targetRootY;
    chosenModel.group.position.y = nextY;
    chosenModel.group.updateMatrixWorld(true);
    lastCorrectionCm = nextY * 100;
  };

  const resolveExternalAction = (
    desired: AnimationRole,
  ): { role: AnimationRole; action: THREE.AnimationAction } | null => {
    const exact = actions.get(desired);
    if (exact) return { role: desired, action: exact };
    if (desired === 'sit' && actions.has('sitIdle')) {
      return { role: 'sitIdle', action: actions.get('sitIdle')! };
    }
    if (desired === 'type' && actions.has('sitIdle')) {
      return { role: 'sitIdle', action: actions.get('sitIdle')! };
    }
    return null;
  };

  const playState = (desired: AnimationRole) => {
    currentDesired = desired;

    const ext =
      glideOnly && desired === 'walk'
        ? resolveExternalAction('idle')
        : resolveExternalAction(desired);

    if (ext) {
      if (activeClipRole !== ext.role || activeAction !== ext.action) {
        if (activeAction && activeAction !== ext.action) {
          activeAction.fadeOut(0.2);
        }
        ext.action.reset().fadeIn(0.2).play();
        activeAction = ext.action;
        activeClipRole = ext.role;
      }
      return;
    }

    if (activeAction) {
      activeAction.fadeOut(0.15);
      activeAction = null;
      activeClipRole = null;
    }
  };

  const setGlideOnly = (glide: boolean) => {
    if (glideOnly === glide) return;
    glideOnly = glide;
    playState(currentDesired);
  };

  proceduralRig.resetImmediate(currentDesired);
  playState(currentDesired);
  if (activeAction) {
    mixer.update(0.016);
  }
  groundToFloor(0, isSeatedRole(currentDesired), false);

  return {
    isProcedural: false,
    modelPath: entry.path,
    genderHint: entry.genderHint,
    root: chosenModel.group,
    mixer: actions.size > 0 ? mixer : null,
    playState,
    setGlideOnly,
    update: (deltaSec: number) => {
      const dt = Math.min(deltaSec, 0.1);
      // 1.8 Hz frekuensi jalan netral (2 * PI * 1.8 ≈ 11.3097 rad/s)
      phase += dt * (Math.PI * 2 * 1.8);
      if (activeAction) {
        mixer.update(dt);
      } else {
        proceduralRig.setPose(currentDesired, phase, dt, glideOnly);
      }
    },
    groundToFloor,
    getLowestSoleWorldY: measureLowestSoleWorldY,
    getHeadWorldY,
    getLastCorrectionCm: () => lastCorrectionCm,
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(chosenModel.group);
    },
  };
}

const PROC_TORSO_GEO = new THREE.CapsuleGeometry(0.15, 0.38, 6, 10);
const PROC_HEAD_GEO = new THREE.SphereGeometry(0.125, 12, 12);
const PROC_ARM_GEO = new THREE.CapsuleGeometry(0.048, 0.42, 4, 8);
const PROC_LEG_GEO = new THREE.CapsuleGeometry(0.062, 0.34, 4, 8);

PROC_ARM_GEO.translate(0, -0.23, 0);
PROC_LEG_GEO.translate(0, -0.19, 0);

const PROC_SUIT_MATS: Record<PersonRole, THREE.MeshStandardMaterial> = {
  citizen: new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.65 }),
  staff: new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.55 }),
  guard: new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.55 }),
};
const PROC_PANTS_MAT = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.72 });
const PROC_SKIN_MAT = new THREE.MeshStandardMaterial({ color: '#e5b88b', roughness: 0.65 });

const PROC_CALF_SOLE_LOCAL = new THREE.Vector3(0, -0.422, 0);

/**
 * Fallback manusia prosedural berartikulasi netral (dipakai saat model GLB belum termuat atau > 60 aktor).
 * Lengan menggantung netral di sisi tubuh (tidak pernah T-pose), berjalan sinusoidal 1.8 Hz, bisa duduk tepat di kursi 0.45 m.
 */
export function createProceduralNeutralPerson(
  role: PersonRole,
  seed: number,
): PersonInstance {
  const root = new THREE.Group();
  const scale = (1.58 + deterministicFloat(seed) * 0.2) / 1.7;
  root.scale.setScalar(scale);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const suitMat = PROC_SUIT_MATS[role];

  const torso = new THREE.Mesh(PROC_TORSO_GEO, suitMat);
  torso.position.set(0, 1.08, 0);
  torso.castShadow = true;
  bodyPivot.add(torso);

  const head = new THREE.Mesh(PROC_HEAD_GEO, PROC_SKIN_MAT);
  head.position.set(0, 1.54, 0);
  head.castShadow = true;
  bodyPivot.add(head);

  const leftArm = new THREE.Mesh(PROC_ARM_GEO, suitMat);
  leftArm.position.set(0.21, 1.32, 0);
  leftArm.rotation.z = 0.08;
  leftArm.castShadow = true;
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Mesh(PROC_ARM_GEO, suitMat);
  rightArm.position.set(-0.21, 1.32, 0);
  rightArm.rotation.z = -0.08;
  rightArm.castShadow = true;
  bodyPivot.add(rightArm);

  const leftThigh = new THREE.Group();
  leftThigh.position.set(0.095, 0.82, 0);
  const leftThighMesh = new THREE.Mesh(PROC_LEG_GEO, PROC_PANTS_MAT);
  leftThighMesh.castShadow = true;
  leftThigh.add(leftThighMesh);
  const leftCalf = new THREE.Group();
  leftCalf.position.set(0, -0.39, 0);
  const leftCalfMesh = new THREE.Mesh(PROC_LEG_GEO, PROC_PANTS_MAT);
  leftCalfMesh.castShadow = true;
  leftCalf.add(leftCalfMesh);
  leftThigh.add(leftCalf);
  bodyPivot.add(leftThigh);

  const rightThigh = new THREE.Group();
  rightThigh.position.set(-0.095, 0.82, 0);
  const rightThighMesh = new THREE.Mesh(PROC_LEG_GEO, PROC_PANTS_MAT);
  rightThighMesh.castShadow = true;
  rightThigh.add(rightThighMesh);
  const rightCalf = new THREE.Group();
  rightCalf.position.set(0, -0.39, 0);
  const rightCalfMesh = new THREE.Mesh(PROC_LEG_GEO, PROC_PANTS_MAT);
  rightCalfMesh.castShadow = true;
  rightCalf.add(rightCalfMesh);
  rightThigh.add(rightCalf);
  bodyPivot.add(rightThigh);

  let currentDesired: AnimationRole = role === 'staff' ? 'sitIdle' : 'idle';
  let phase = (Math.abs(seed) * 1.37) % (Math.PI * 2);
  let glideOnly = false;
  let lastCorrectionCm = 0;

  const updatePose = (dt: number) => {
    const alpha = 1 - Math.exp(-12 * Math.min(dt, 0.1));
    phase += dt * (Math.PI * 2 * 1.8);

    const isSeated = isSeatedRole(currentDesired);
    const isWalk = currentDesired === 'walk' && !glideOnly;
    const isTalk = currentDesired === 'talk';

    const targetHipY = isSeated ? -0.39 : 0;
    bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, targetHipY, alpha);

    if (isSeated) {
      leftThigh.rotation.x = THREE.MathUtils.lerp(leftThigh.rotation.x, -1.5, alpha);
      rightThigh.rotation.x = THREE.MathUtils.lerp(rightThigh.rotation.x, -1.5, alpha);
      leftCalf.rotation.x = THREE.MathUtils.lerp(leftCalf.rotation.x, 1.5, alpha);
      rightCalf.rotation.x = THREE.MathUtils.lerp(rightCalf.rotation.x, 1.5, alpha);
      const armRot = currentDesired === 'type' ? -0.55 + Math.sin(phase * 1.4) * 0.05 : -0.38;
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, armRot, alpha);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, armRot, alpha);
    } else if (isWalk) {
      const s = Math.sin(phase);
      leftThigh.rotation.x = THREE.MathUtils.lerp(leftThigh.rotation.x, s * 0.4, alpha);
      rightThigh.rotation.x = THREE.MathUtils.lerp(rightThigh.rotation.x, -s * 0.4, alpha);
      leftCalf.rotation.x = THREE.MathUtils.lerp(leftCalf.rotation.x, Math.max(0, s) * 0.45, alpha);
      rightCalf.rotation.x = THREE.MathUtils.lerp(rightCalf.rotation.x, Math.max(0, -s) * 0.45, alpha);
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, -s * 0.25, alpha);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, s * 0.25, alpha);
    } else {
      leftThigh.rotation.x = THREE.MathUtils.lerp(leftThigh.rotation.x, 0, alpha);
      rightThigh.rotation.x = THREE.MathUtils.lerp(rightThigh.rotation.x, 0, alpha);
      leftCalf.rotation.x = THREE.MathUtils.lerp(leftCalf.rotation.x, 0, alpha);
      rightCalf.rotation.x = THREE.MathUtils.lerp(rightCalf.rotation.x, 0, alpha);
      const talkArm = isTalk ? -0.32 + Math.sin(phase * 0.7) * 0.12 : 0;
      leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, talkArm * 0.6, alpha);
      rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, talkArm, alpha);
    }
  };

  const measureLowestSoleWorldY = (): number => {
    root.updateMatrixWorld(true);
    _v0.copy(PROC_CALF_SOLE_LOCAL).applyMatrix4(leftCalf.matrixWorld);
    _v1.copy(PROC_CALF_SOLE_LOCAL).applyMatrix4(rightCalf.matrixWorld);
    return Math.min(_v0.y, _v1.y);
  };

  const getHeadWorldY = (): number => {
    root.updateMatrixWorld(true);
    head.getWorldPosition(_v0);
    return _v0.y + 0.125 * scale;
  };

  const groundToFloor = (localFloorY: number, _isSeated = false, smooth = true) => {
    const lowestSoleWorldY = measureLowestSoleWorldY();
    const parentWorldY = root.parent ? root.parent.getWorldPosition(_parentPos).y : 0;
    const targetSoleWorldY = parentWorldY + localFloorY;
    const deltaY = targetSoleWorldY - lowestSoleWorldY;
    if (!Number.isFinite(deltaY) || Math.abs(deltaY) > 4.0) return;

    const targetRootY = root.position.y + deltaY;
    const nextY = smooth ? THREE.MathUtils.lerp(root.position.y, targetRootY, 0.3) : targetRootY;
    root.position.y = nextY;
    root.updateMatrixWorld(true);
    lastCorrectionCm = nextY * 100;
  };

  updatePose(0.5);
  groundToFloor(0, isSeatedRole(currentDesired), false);

  return {
    isProcedural: true,
    modelPath: 'procedural:neutral',
    genderHint: 'neutral',
    root,
    mixer: null,
    playState: (desired: AnimationRole) => {
      currentDesired = desired;
    },
    setGlideOnly: (glide: boolean) => {
      glideOnly = glide;
    },
    update: (deltaSec: number) => {
      updatePose(Math.min(deltaSec, 0.1));
    },
    groundToFloor,
    getLowestSoleWorldY: measureLowestSoleWorldY,
    getHeadWorldY,
    getLastCorrectionCm: () => lastCorrectionCm,
    dispose: () => {
      // Geometri dan material dipakai bersama secara aman; tidak perlu dibuang per instans
    },
  };
}
