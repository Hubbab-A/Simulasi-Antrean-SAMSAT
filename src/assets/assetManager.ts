import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PUBLIC_ASSET_MANIFEST } from './manifest.generated';
import {
  collectSkeletonBones,
  findBoneByAliases,
  resetSkeletonsToBindPose,
  retargetMixamoClip,
} from './retarget';
import {
  detectAssetMetadata,
  getDefaultRoleScaleTarget,
  isImageTextureExtension,
  isModelExtension,
} from './roleDetector';
import type {
  AnimationRole,
  AssetCredit,
  AssetItemRecord,
  AssetLoadProgress,
  AssetRole,
  AssetSummaryCounts,
  LoadedModelEntry,
  MaterialRole,
  MaterialTextureSet,
  ModelTransformOverride,
  PropRole,
  VehicleRole,
} from './types';

THREE.Cache.enabled = true;

const STORAGE_KEY_ROLES = 'samsat_asset_roles_v1';
const STORAGE_KEY_TRANSFORMS = 'samsat_asset_transforms_v1';
const STORAGE_KEY_CREDITS = 'samsat_asset_credits_v1';

const DEFAULT_TRANSFORM: ModelTransformOverride = {
  scale: 1,
  rotationY: 0,
  offsetY: 0,
};

function safeReadStorage<T>(key: string): Record<string, T> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function safeWriteStorage<T>(key: string, data: Record<string, T>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Abaikan kuota localStorage penuh
  }
}

function encodePublicUrl(pathStr: string): string {
  // Encode spasi & karakter khusus per segmen agar aman untuk file seperti "motorcycle (1).glb"
  return pathStr
    .split('/')
    .map((seg, i) => (i === 0 ? seg : encodeURIComponent(seg)))
    .join('/');
}

class AssetManagerImpl {
  private records: AssetItemRecord[] = [];
  private recordByPath = new Map<string, AssetItemRecord>();
  private modelCache = new Map<string, LoadedModelEntry>();
  private textureCache = new Map<string, THREE.Texture>();
  private hdriRawCache = new Map<string, THREE.DataTexture>();
  private hdriPmremCache = new Map<string, THREE.Texture>();
  private materialSets = new Map<MaterialRole, MaterialTextureSet>();

  private roleOverrides: Record<string, AssetRole>;
  private transformOverrides: Record<string, ModelTransformOverride>;
  private creditOverrides: Record<string, AssetCredit>;

  private listeners = new Set<() => void>();
  private progressListeners = new Set<(p: AssetLoadProgress) => void>();
  private preloadPromise: Promise<void> | null = null;
  private loadProgress: AssetLoadProgress = {
    loaded: 0,
    total: 0,
    currentFile: '',
    done: false,
  };

  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private textureLoader: THREE.TextureLoader;
  private rgbeLoader: RGBELoader;

  constructor() {
    this.roleOverrides = safeReadStorage<AssetRole>(STORAGE_KEY_ROLES);
    this.transformOverrides =
      safeReadStorage<ModelTransformOverride>(STORAGE_KEY_TRANSFORMS);
    this.creditOverrides = safeReadStorage<AssetCredit>(STORAGE_KEY_CREDITS);

    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.7/',
    );

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);

    this.textureLoader = new THREE.TextureLoader();
    this.rgbeLoader = new RGBELoader();

    this.initRecordsFromManifest();
  }

  private initRecordsFromManifest(): void {
    this.records = PUBLIC_ASSET_MANIFEST.map((entry) => {
      const meta = detectAssetMetadata(entry);
      const overrideRole = this.roleOverrides[entry.path];
      const effectiveRole = overrideRole ?? meta.detectedRole;
      const transform = this.transformOverrides[entry.path] ?? {
        ...DEFAULT_TRANSFORM,
      };
      const credit = this.creditOverrides[entry.path] ?? {
        author: '',
        license: '',
      };

      const initialStatus =
        effectiveRole === 'unused' || effectiveRole === 'auxiliary:bin'
          ? 'Tidak terpakai'
          : entry.sizeBytes === 0
            ? 'Error'
            : 'Memuat';

      const record: AssetItemRecord = {
        path: entry.path,
        relativePath: entry.relativePath,
        name: entry.name,
        ext: entry.ext,
        sizeBytes: entry.sizeBytes,
        detectedRole: meta.detectedRole,
        effectiveRole,
        textureFolder: meta.textureFolder,
        textureMapKind: meta.textureMapKind,
        resolutionRank: meta.resolutionRank,
        status: initialStatus,
        errorMessage:
          entry.sizeBytes === 0 && initialStatus === 'Error'
            ? 'Berkas kosong (0 byte)'
            : undefined,
        transform,
        credit,
      };
      this.recordByPath.set(record.path, record);
      return record;
    });
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeProgress(
    listener: (p: AssetLoadProgress) => void,
  ): () => void {
    this.progressListeners.add(listener);
    listener(this.loadProgress);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  private notify(): void {
    for (const l of this.listeners) l();
  }

  private notifyProgress(): void {
    for (const l of this.progressListeners) l({ ...this.loadProgress });
  }

  public getProgress(): AssetLoadProgress {
    return { ...this.loadProgress };
  }

  public getRecords(): readonly AssetItemRecord[] {
    return this.records;
  }

  public getHdriPaths(): string[] {
    return this.records
      .filter((r) => r.effectiveRole === 'hdri:environment' && r.status !== 'Error')
      .map((r) => r.path);
  }

  public getSummaryCounts(): AssetSummaryCounts {
    const animations: Record<AnimationRole, number> = {
      idle: 0,
      sitIdle: 0,
      walk: 0,
      sit: 0,
      talk: 0,
      type: 0,
    };
    const props: Record<PropRole, number> = {
      chair: 0,
      waitingChair: 0,
      desk: 0,
      cabinet: 0,
      plant: 0,
      bin: 0,
      ac: 0,
      monitor: 0,
      unused: 0,
    };
    const vehicles: Record<VehicleRole, number> = {
      motor: 0,
      car: 0,
      general: 0,
    };

    let citizen = 0;
    let staff = 0;
    let guard = 0;
    let textures = 0;
    let hdri = 0;
    let loadedFiles = 0;
    let errorFiles = 0;

    for (const r of this.records) {
      if (r.status === 'Termuat') loadedFiles++;
      if (r.status === 'Error') errorFiles++;

      if (r.effectiveRole === 'person:citizen') citizen++;
      else if (r.effectiveRole === 'person:staff') staff++;
      else if (r.effectiveRole === 'person:guard') guard++;
      else if (r.effectiveRole.startsWith('anim:')) {
        const sub = r.effectiveRole.slice(5) as AnimationRole;
        animations[sub] = (animations[sub] ?? 0) + 1;
      } else if (r.effectiveRole.startsWith('prop:')) {
        const sub = r.effectiveRole.slice(5) as PropRole;
        props[sub] = (props[sub] ?? 0) + 1;
      } else if (r.effectiveRole.startsWith('vehicle:')) {
        const sub = r.effectiveRole.slice(8) as VehicleRole;
        vehicles[sub] = (vehicles[sub] ?? 0) + 1;
      } else if (r.effectiveRole.startsWith('material:')) {
        textures++;
      } else if (r.effectiveRole === 'hdri:environment') {
        hdri++;
      }
    }

    return {
      citizen,
      staff,
      guard,
      animations,
      props,
      vehicles,
      textures,
      hdri,
      totalFiles: this.records.length,
      loadedFiles,
      errorFiles,
    };
  }

  private stripStraySceneObjects(root: THREE.Group, isPerson: boolean): void {
    if (!isPerson) return;
    const toRemove: THREE.Object3D[] = [];
    root.traverse((obj) => {
      if (obj === root) return;
      const asLight = obj as THREE.Light;
      const asCam = obj as THREE.Camera;
      if (asLight.isLight || asCam.isCamera) {
        toRemove.push(obj);
        return;
      }
      if (/^(light|camera)$/i.test(obj.name)) {
        let hasContent = false;
        obj.traverse((child) => {
          if ((child as THREE.Mesh).isMesh || (child as THREE.Bone).isBone) {
            hasContent = true;
          }
        });
        if (!hasContent) {
          toRemove.push(obj);
        }
      }
    });
    for (const obj of toRemove) {
      obj.parent?.remove(obj);
    }
  }

  /**
   * Memindahkan skala non-1 dari node akar / armature ke group pembungkus (atau bake ke tulang bila bersaudara),
   * agar skala armature/node internal kembali ke 1 tanpa mengubah file asli.
   */
  private normalizeRootAndArmatureScales(rawScene: THREE.Group): THREE.Group {
    const wrapper = new THREE.Group();
    wrapper.name = rawScene.name ? `${rawScene.name}_Normalized` : 'NormalizedModelRoot';
    wrapper.add(rawScene);

    // Kumpulkan semua mesh & bone untuk mengecek apakah sebuah node adalah leluhur tunggal seluruhnya
    const allImportant: THREE.Object3D[] = [];
    rawScene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Bone).isBone) {
        allImportant.push(o);
      }
    });

    const isAncestorOfAll = (candidate: THREE.Object3D): boolean => {
      if (allImportant.length === 0) return false;
      for (const imp of allImportant) {
        let cur: THREE.Object3D | null = imp;
        let found = false;
        while (cur) {
          if (cur === candidate) {
            found = true;
            break;
          }
          cur = cur.parent;
        }
        if (!found) return false;
      }
      return true;
    };

    const uniformScaleOf = (obj: THREE.Object3D): number | null => {
      const sx = obj.scale.x;
      const sy = obj.scale.y;
      const sz = obj.scale.z;
      if (Math.abs(sx - sy) < 1e-3 && Math.abs(sy - sz) < 1e-3 && sx > 1e-5) {
        return sx;
      }
      return null;
    };

    // 1. Angkat skala leluhur bersama (mis. Sketchfab_model 0.01 / 1.793 atau Armature berisi mesh) ke wrapper
    const toCheck: THREE.Object3D[] = [];
    rawScene.traverse((o) => {
      if (isAncestorOfAll(o)) {
        toCheck.push(o);
      }
    });

    let liftedScale = 1;
    for (const node of toCheck) {
      const u = uniformScaleOf(node);
      if (u !== null && Math.abs(u - 1) > 1e-4) {
        liftedScale *= u;
        node.scale.set(1, 1, 1);
        // Jika node di bawah leluhur lain yang skalanya baru diangkat, posisinya tetap benar karena
        // posisi node berada di ruang induknya dan kini wrapper menanggung skala total.
      }
    }
    wrapper.scale.setScalar(liftedScale);

    // 2. Jika masih ada Armature/node bertulang yang punya skala != 1 (bersaudara dengan SkinnedMesh), bake ke tulang
    resetSkeletonsToBindPose(wrapper);
    const armCandidates: THREE.Object3D[] = [];
    wrapper.traverse((o) => {
      if (o === wrapper) return;
      const u = uniformScaleOf(o);
      if (u !== null && Math.abs(u - 1) > 1e-4) {
        let hasBones = false;
        let hasMeshes = false;
        o.traverse((c) => {
          if ((c as THREE.Bone).isBone) hasBones = true;
          if ((c as THREE.Mesh).isMesh) hasMeshes = true;
        });
        if (hasBones && !hasMeshes) {
          armCandidates.push(o);
        }
      }
    });

    for (const arm of armCandidates) {
      const sArm = uniformScaleOf(arm);
      if (!sArm || Math.abs(sArm - 1) <= 1e-4) continue;
      arm.scale.set(1, 1, 1);
      arm.traverse((c) => {
        if (c === arm) return;
        c.position.multiplyScalar(sArm);
      });
      wrapper.updateMatrixWorld(true);
      wrapper.traverse((o) => {
        const sk = o as THREE.SkinnedMesh;
        if (sk.isSkinnedMesh && sk.skeleton) {
          sk.skeleton.calculateInverses();
          sk.skeleton.update();
        }
      });
    }

    wrapper.updateMatrixWorld(true);
    return wrapper;
  }

  /**
   * Menghitung batas geometri sebenarnya dalam world-space pada pose diam (bind pose),
   * menggunakan transformasi tulang vertex langsung untuk SkinnedMesh (tanpa Box3.setFromObject).
   */
  private computeExactPoseBounds(scene: THREE.Object3D): THREE.Box3 {
    resetSkeletonsToBindPose(scene);
    const box = new THREE.Box3();
    const v = new THREE.Vector3();

    scene.traverse((obj) => {
      const sk = obj as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh && sk.geometry?.attributes?.position) {
        const pos = sk.geometry.attributes.position;
        const step = pos.count > 8000 ? Math.max(1, Math.floor(pos.count / 4000)) : 1;
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i);
          sk.applyBoneTransform(i, v);
          v.applyMatrix4(sk.matrixWorld);
          box.expandByPoint(v);
        }
        return;
      }

      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && mesh.geometry?.attributes?.position) {
        const pos = mesh.geometry.attributes.position;
        const step = pos.count > 8000 ? Math.max(1, Math.floor(pos.count / 4000)) : 1;
        for (let i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i);
          v.applyMatrix4(mesh.matrixWorld);
          box.expandByPoint(v);
        }
      }
    });

    return box;
  }

  private detectGenderHint(pathStr: string, scene: THREE.Object3D): 'female' | 'male' | 'neutral' {
    let haystack = pathStr.toLowerCase();
    scene.traverse((o) => {
      if (o.name) haystack += ` ${o.name.toLowerCase()}`;
    });
    if (/(female|woman|girl|perempuan|wanita|ibu|lady|cewek|she\b|her\b)/i.test(haystack)) {
      return 'female';
    }
    if (/(male|man\b|boy\b|pria|laki|bapak|pak\b|police|guard|satpam|mike)/i.test(haystack)) {
      return 'male';
    }
    return 'neutral';
  }

  private computeNormalization(
    scene: THREE.Group,
    role: AssetRole,
    pathStr = '',
  ): {
    baseNormalizeScale: number;
    baseCenterOffset: [number, number, number];
    baseMinY: number;
    nativeSize: [number, number, number];
    hasSkeleton: boolean;
    soleOffsetNormalized: number;
    ankleSoleOffsetNormalized: number;
    toeSoleOffsetNormalized: number;
    measuredHeightMeters: number;
    neutralGroundCorrectionMeters: number;
    genderHint: 'female' | 'male' | 'neutral';
  } {
    const isPerson = role.startsWith('person:');
    const bones = collectSkeletonBones(scene);
    const hasSkeleton = bones.length >= 6;
    const genderHint = isPerson ? this.detectGenderHint(pathStr, scene) : 'neutral';

    // Untuk manusia atau objek ber-skeleton, hitung batas vertex bind-pose tepat (bukan Box3.setFromObject)
    const exactBox =
      isPerson || hasSkeleton
        ? this.computeExactPoseBounds(scene)
        : (() => {
            scene.updateMatrixWorld(true);
            return new THREE.Box3().setFromObject(scene);
          })();

    if (exactBox.isEmpty()) {
      return {
        baseNormalizeScale: 1,
        baseCenterOffset: [0, 0, 0],
        baseMinY: 0,
        nativeSize: [1, 1, 1],
        hasSkeleton,
        soleOffsetNormalized: 0,
        ankleSoleOffsetNormalized: 0,
        toeSoleOffsetNormalized: 0,
        measuredHeightMeters: 1.7,
        neutralGroundCorrectionMeters: 0,
        genderHint,
      };
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    exactBox.getSize(size);
    exactBox.getCenter(center);

    let measuredHeight = size.y;
    let soleOffsetRaw = 0;
    let ankleSoleOffsetRaw = 0;
    let toeSoleOffsetRaw = 0;

    if (isPerson && hasSkeleton) {
      resetSkeletonsToBindPose(scene);
      const v = new THREE.Vector3();
      const head = findBoneByAliases(bones, 'head');
      const headTop = findBoneByAliases(bones, 'headtopend', 'headend');
      const leftFoot = findBoneByAliases(bones, 'leftfoot', 'leftankle');
      const rightFoot = findBoneByAliases(bones, 'rightfoot', 'rightankle');
      const leftToe = findBoneByAliases(bones, 'lefttoebase', 'lefttoeend', 'leftankleend');
      const rightToe = findBoneByAliases(bones, 'righttoebase', 'righttoeend', 'rightankleend');

      const ankleYs: number[] = [];
      for (const b of [leftFoot, rightFoot]) {
        if (b) {
          b.getWorldPosition(v);
          ankleYs.push(v.y);
        }
      }
      const toeYs: number[] = [];
      for (const b of [leftToe, rightToe]) {
        if (b) {
          b.getWorldPosition(v);
          toeYs.push(v.y);
        }
      }
      const allFootYs = [...ankleYs, ...toeYs];

      if (head && allFootYs.length > 0) {
        head.getWorldPosition(v);
        const headY = v.y;
        const minFootY = Math.min(...allFootYs);
        const span = headY - minFootY;

        if (span > 0.05) {
          let headOffset = span * 0.125;
          if (headTop) {
            headTop.getWorldPosition(v);
            if (v.y > headY) {
              headOffset = Math.min(0.22 * span, Math.max(0.08 * span, v.y - headY));
            }
          }
          measuredHeight = span + headOffset;
        }

        const minAnkleY = ankleYs.length > 0 ? Math.min(...ankleYs) : minFootY;
        const minToeY = toeYs.length > 0 ? Math.min(...toeYs) : minFootY;

        soleOffsetRaw = minFootY - exactBox.min.y;
        ankleSoleOffsetRaw = minAnkleY - exactBox.min.y;
        toeSoleOffsetRaw = minToeY - exactBox.min.y;
      }
    }

    const spec = getDefaultRoleScaleTarget(role);
    let scale = 1;
    if (spec) {
      let refDim = Math.max(size.x, size.y, size.z);
      if (isPerson && spec.axis === 'height') {
        refDim = measuredHeight;
      } else if (spec.axis === 'height') {
        refDim = size.y;
      } else if (spec.axis === 'width' || spec.axis === 'length') {
        refDim = Math.max(size.x, size.z);
      }
      if (refDim > 1e-4) {
        scale = spec.targetMeters / refDim;
      }
    }

    return {
      baseNormalizeScale: scale,
      baseCenterOffset: [-center.x * scale, -exactBox.min.y * scale, -center.z * scale],
      baseMinY: exactBox.min.y,
      nativeSize: [size.x, size.y, size.z],
      hasSkeleton,
      soleOffsetNormalized: soleOffsetRaw * scale,
      ankleSoleOffsetNormalized: ankleSoleOffsetRaw * scale,
      toeSoleOffsetNormalized: toeSoleOffsetRaw * scale,
      measuredHeightMeters: measuredHeight,
      neutralGroundCorrectionMeters: 0,
      genderHint,
    };
  }

  private updateCalibrationRecordFields(rec: AssetItemRecord, entry: LoadedModelEntry): void {
    const t = rec.transform;
    const isPerson = rec.effectiveRole.startsWith('person:');
    const baseHeight = isPerson ? 1.7 : (rec.nativeSize?.[1] ?? 1) * entry.baseNormalizeScale;
    const finalHeight = baseHeight * t.scale;
    const corrCm = -t.offsetY * 100 + entry.neutralGroundCorrectionMeters * 100;

    rec.measuredHeightMeters = baseHeight;
    rec.finalHeightMeters = finalHeight;
    rec.soleOffsetMeters = entry.soleOffsetNormalized * t.scale;
    rec.groundCorrectionCm = corrCm;

    if (isPerson) {
      const warnings: string[] = [];
      if (Math.abs(corrCm) > 5) {
        warnings.push(`|koreksi| = ${Math.abs(corrCm).toFixed(1)} cm (> 5 cm)`);
      }
      if (finalHeight < 1.5 || finalHeight > 1.85) {
        warnings.push(`tinggi akhir ${finalHeight.toFixed(2)} m di luar 1.50–1.85 m`);
      }
      rec.calibrationWarning = warnings.length > 0 ? warnings.join(' · ') : undefined;
    } else {
      rec.calibrationWarning = undefined;
    }
  }

  private renormalizeCachedModel(pathStr: string, role: AssetRole): void {
    const cached = this.modelCache.get(pathStr);
    const rec = this.recordByPath.get(pathStr);
    if (!cached || !rec) return;
    const norm = this.computeNormalization(cached.scene, role, pathStr);
    cached.role = role;
    cached.baseNormalizeScale = norm.baseNormalizeScale;
    cached.baseCenterOffset = norm.baseCenterOffset;
    cached.baseMinY = norm.baseMinY;
    cached.hasSkeleton = norm.hasSkeleton;
    cached.soleOffsetNormalized = norm.soleOffsetNormalized;
    cached.ankleSoleOffsetNormalized = norm.ankleSoleOffsetNormalized;
    cached.toeSoleOffsetNormalized = norm.toeSoleOffsetNormalized;
    cached.neutralGroundCorrectionMeters = norm.neutralGroundCorrectionMeters;
    cached.genderHint = norm.genderHint;
    rec.nativeSize = norm.nativeSize;
    rec.normalizedScale = norm.baseNormalizeScale;
    this.updateCalibrationRecordFields(rec, cached);
  }

  public async preloadAll(): Promise<void> {
    if (this.preloadPromise) return this.preloadPromise;

    this.preloadPromise = (async () => {
      const loadable = this.records.filter(
        (r) =>
          r.effectiveRole !== 'unused' &&
          r.effectiveRole !== 'auxiliary:bin' &&
          r.sizeBytes > 0,
      );

      this.loadProgress = {
        loaded: 0,
        total: loadable.length,
        currentFile: loadable[0]?.name ?? '',
        done: loadable.length === 0,
      };
      this.notifyProgress();

      // Muat model, tekstur, dan HDRI secara berurutan/terkelola dengan fallback aman
      for (let i = 0; i < loadable.length; i++) {
        const rec = loadable[i];
        this.loadProgress = {
          loaded: i,
          total: loadable.length,
          currentFile: rec.name,
          done: false,
        };
        this.notifyProgress();

        try {
          if (isModelExtension(rec.ext)) {
            await this.loadSingleModel(rec);
          } else if (rec.ext === '.hdr') {
            await this.loadSingleHdri(rec);
          } else if (isImageTextureExtension(rec.ext)) {
            await this.loadSingleTexture(rec);
          } else {
            rec.status = 'Tidak terpakai';
          }
        } catch (err) {
          rec.status = 'Error';
          rec.errorMessage =
            err instanceof Error ? err.message : 'Gagal memuat berkas';
        }
      }

      this.rebuildMaterialSets();
      this.calibratePersonIdleGroundings();

      this.loadProgress = {
        loaded: loadable.length,
        total: loadable.length,
        currentFile: '',
        done: true,
      };
      this.notifyProgress();
      this.notify();
    })();

    return this.preloadPromise;
  }

  private calibratePersonIdleGroundings(): void {
    const idleEntries = this.getAnimationEntriesForRole('idle');
    if (idleEntries.length === 0) return;

    const v = new THREE.Vector3();
    for (const rec of this.records) {
      if (!rec.effectiveRole.startsWith('person:') || rec.status !== 'Termuat') continue;
      const entry = this.modelCache.get(rec.path);
      if (!entry || !entry.hasSkeleton) continue;

      const probe = this.wrapEntryInstance(entry).group;
      for (const item of idleEntries) {
        const clip = retargetMixamoClip(item.clip, probe, 'calib_idle', item.sourceScene);
        if (!clip) continue;
        const mixer = new THREE.AnimationMixer(probe);
        const action = mixer.clipAction(clip);
        action.play();
        mixer.setTime(0.05);
        probe.updateMatrixWorld(true);

        const bones = collectSkeletonBones(probe);
        const leftFoot = findBoneByAliases(bones, 'leftfoot', 'leftankle');
        const rightFoot = findBoneByAliases(bones, 'rightfoot', 'rightankle');
        const leftToe = findBoneByAliases(bones, 'lefttoebase', 'lefttoeend', 'leftankleend');
        const rightToe = findBoneByAliases(bones, 'righttoebase', 'righttoeend', 'rightankleend');
        const t = rec.transform;
        const ankleOff = entry.ankleSoleOffsetNormalized * t.scale;
        const toeOff = entry.toeSoleOffsetNormalized * t.scale;

        let minSole = Infinity;
        for (const b of [leftFoot, rightFoot]) {
          if (b) {
            b.getWorldPosition(v);
            minSole = Math.min(minSole, v.y - ankleOff);
          }
        }
        for (const b of [leftToe, rightToe]) {
          if (b) {
            b.getWorldPosition(v);
            minSole = Math.min(minSole, v.y - toeOff);
          }
        }
        mixer.stopAllAction();
        mixer.uncacheRoot(probe);

        if (Number.isFinite(minSole)) {
          entry.neutralGroundCorrectionMeters = -minSole + t.offsetY;
          this.updateCalibrationRecordFields(rec, entry);
        }
        break;
      }
    }
  }

  private async loadSingleModel(rec: AssetItemRecord): Promise<void> {
    const url = encodePublicUrl(rec.path);
    const gltf = await new Promise<{
      scene: THREE.Group;
      animations: THREE.AnimationClip[];
    }>((resolve, reject) => {
      this.gltfLoader.load(url, resolve, undefined, reject);
    });

    const isPerson = rec.effectiveRole.startsWith('person:');
    const isAnim = rec.effectiveRole.startsWith('anim:');
    const isCar =
      rec.effectiveRole === 'vehicle:car' || rec.effectiveRole === 'vehicle:general';

    this.stripStraySceneObjects(gltf.scene, isPerson);

    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const mats = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (std.map) {
              std.map.colorSpace = THREE.SRGBColorSpace;
            }
            // Hapus emissive berlebih pada model orang (aturan A) atau interior mobil yang terlalu terang
            if (isPerson || isCar) {
              if (std.emissiveIntensity !== undefined && std.emissiveIntensity > 0.15) {
                std.emissiveIntensity = 0;
              }
              if (
                std.emissive &&
                (std.emissive.r > 0.15 || std.emissive.g > 0.15 || std.emissive.b > 0.15)
              ) {
                const matNameLower = (m.name || '').toLowerCase();
                if (!matNameLower.includes('light') && !matNameLower.includes('lamp')) {
                  std.emissive.setHex(0x000000);
                  std.emissiveIntensity = 0;
                }
              }
            }
            // Gelapkan kaca mobil agar pengemudi di dalam tidak terlihat
            if (isCar) {
              const matNameLower = (m.name || '').toLowerCase();
              const meshNameLower = (mesh.name || '').toLowerCase();
              if (
                matNameLower.includes('glass') ||
                matNameLower.includes('window') ||
                matNameLower.includes('windshield') ||
                matNameLower.includes('kaca') ||
                meshNameLower.includes('glass') ||
                meshNameLower.includes('window')
              ) {
                std.color?.setHex(0x0f172a);
                std.transparent = true;
                std.opacity = 0.92;
                std.roughness = 0.08;
                std.metalness = 0.45;
              }
            }
          }
        }
      }
    });

    // Untuk klip animasi, pertahankan scene sumber apa adanya agar rest pose Hips sumber sesuai track klip
    const normalizedScene = isAnim
      ? gltf.scene
      : this.normalizeRootAndArmatureScales(gltf.scene);

    const norm = this.computeNormalization(normalizedScene, rec.effectiveRole, rec.path);
    const entry: LoadedModelEntry = {
      path: rec.path,
      role: rec.effectiveRole,
      scene: normalizedScene,
      animations: gltf.animations ?? [],
      baseNormalizeScale: norm.baseNormalizeScale,
      baseCenterOffset: norm.baseCenterOffset,
      baseMinY: norm.baseMinY,
      hasSkeleton: norm.hasSkeleton,
      soleOffsetNormalized: norm.soleOffsetNormalized,
      ankleSoleOffsetNormalized: norm.ankleSoleOffsetNormalized,
      toeSoleOffsetNormalized: norm.toeSoleOffsetNormalized,
      neutralGroundCorrectionMeters: norm.neutralGroundCorrectionMeters,
      genderHint: norm.genderHint,
    };
    this.modelCache.set(rec.path, entry);

    rec.nativeSize = norm.nativeSize;
    rec.normalizedScale = norm.baseNormalizeScale;
    this.updateCalibrationRecordFields(rec, entry);
    rec.status = 'Termuat';
    rec.errorMessage = undefined;
  }

  private async loadSingleHdri(rec: AssetItemRecord): Promise<void> {
    const url = encodePublicUrl(rec.path);
    const tex = await new Promise<THREE.DataTexture>((resolve, reject) => {
      this.rgbeLoader.load(url, resolve, undefined, reject);
    });
    tex.mapping = THREE.EquirectangularReflectionMapping;
    this.hdriRawCache.set(rec.path, tex);
    rec.status = 'Termuat';
    rec.errorMessage = undefined;
  }

  private async loadSingleTexture(rec: AssetItemRecord): Promise<void> {
    const url = encodePublicUrl(rec.path);
    const tex = await new Promise<THREE.Texture>((resolve, reject) => {
      this.textureLoader.load(url, resolve, undefined, reject);
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace =
      rec.textureMapKind === 'map'
        ? THREE.SRGBColorSpace
        : THREE.NoColorSpace;
    tex.needsUpdate = true;
    this.textureCache.set(rec.path, tex);
    rec.status = 'Termuat';
    rec.errorMessage = undefined;
  }

  private rebuildMaterialSets(): void {
    this.materialSets.clear();
    const candidates = this.records.filter(
      (r) =>
        r.effectiveRole.startsWith('material:') &&
        r.status === 'Termuat' &&
        this.textureCache.has(r.path),
    );

    // Urutkan agar varian 1k mendapat prioritas lebih tinggi
    candidates.sort(
      (a, b) => (a.resolutionRank ?? 50) - (b.resolutionRank ?? 50),
    );

    for (const rec of candidates) {
      const role = rec.effectiveRole.slice(9) as MaterialRole;
      let set = this.materialSets.get(role);
      if (!set) {
        set = {
          role,
          folderName: rec.textureFolder ?? role,
        };
        this.materialSets.set(role, set);
      }
      const tex = this.textureCache.get(rec.path);
      if (!tex) continue;

      if (rec.textureMapKind === 'map' && !set.map) set.map = tex;
      else if (rec.textureMapKind === 'normalMap' && !set.normalMap)
        set.normalMap = tex;
      else if (rec.textureMapKind === 'roughnessMap' && !set.roughnessMap)
        set.roughnessMap = tex;
      else if (rec.textureMapKind === 'aoMap' && !set.aoMap) set.aoMap = tex;
      else if (rec.textureMapKind === 'displacementMap' && !set.displacementMap)
        set.displacementMap = tex;
      else if (rec.textureMapKind === 'armMap') {
        if (!set.roughnessMap) set.roughnessMap = tex;
        if (!set.aoMap) set.aoMap = tex;
      }
    }
  }

  public getHdriEnvironmentTexture(
    hdriPath: string,
    renderer: THREE.WebGLRenderer,
  ): THREE.Texture | null {
    const cacheKey = `${hdriPath}::${renderer.domElement ? 'gl' : 'none'}`;
    const existing = this.hdriPmremCache.get(cacheKey);
    if (existing) return existing;

    const raw = this.hdriRawCache.get(hdriPath);
    if (!raw) return null;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envTex = pmrem.fromEquirectangular(raw).texture;
    pmrem.dispose();
    this.hdriPmremCache.set(cacheKey, envTex);
    return envTex;
  }

  public getMaterialSet(role: MaterialRole): MaterialTextureSet | null {
    return this.materialSets.get(role) ?? null;
  }

  public getLoadedModelsForRole(role: AssetRole): LoadedModelEntry[] {
    const out: LoadedModelEntry[] = [];
    for (const rec of this.records) {
      if (rec.effectiveRole === role && rec.status === 'Termuat') {
        const entry = this.modelCache.get(rec.path);
        if (entry) out.push(entry);
      }
    }
    return out;
  }

  public getAnimationClipsForRole(
    animRole: AnimationRole,
  ): THREE.AnimationClip[] {
    const targetRole: AssetRole = `anim:${animRole}`;
    const clips: THREE.AnimationClip[] = [];
    for (const rec of this.records) {
      if (rec.effectiveRole === targetRole && rec.status === 'Termuat') {
        const entry = this.modelCache.get(rec.path);
        if (entry && entry.animations.length > 0) {
          clips.push(...entry.animations);
        }
      }
    }
    return clips;
  }

  public getAnimationEntriesForRole(
    animRole: AnimationRole,
  ): Array<{ clip: THREE.AnimationClip; sourceScene: THREE.Group; path: string }> {
    const targetRole: AssetRole = `anim:${animRole}`;
    const out: Array<{ clip: THREE.AnimationClip; sourceScene: THREE.Group; path: string }> = [];
    for (const rec of this.records) {
      if (rec.effectiveRole === targetRole && rec.status === 'Termuat') {
        const entry = this.modelCache.get(rec.path);
        if (entry && entry.animations.length > 0) {
          for (const clip of entry.animations) {
            out.push({ clip, sourceScene: entry.scene, path: entry.path });
          }
        }
      }
    }
    return out;
  }

  public getTransform(pathStr: string): ModelTransformOverride {
    return this.transformOverrides[pathStr] ?? { ...DEFAULT_TRANSFORM };
  }

  private wrapEntryInstance(entry: LoadedModelEntry): {
    group: THREE.Group;
    animations: THREE.AnimationClip[];
    entry: LoadedModelEntry;
  } {
    const transform = this.getTransform(entry.path);
    const cloned = SkeletonUtils.clone(entry.scene) as THREE.Group;
    const s = entry.baseNormalizeScale * transform.scale;
    cloned.scale.multiplyScalar(s);
    cloned.position.set(
      entry.baseCenterOffset[0] * transform.scale,
      entry.baseCenterOffset[1] * transform.scale + transform.offsetY,
      entry.baseCenterOffset[2] * transform.scale,
    );
    cloned.rotation.y = (transform.rotationY * Math.PI) / 180;

    const wrapper = new THREE.Group();
    wrapper.name = `asset_${entry.path}`;
    wrapper.add(cloned);

    return {
      group: wrapper,
      animations: entry.animations,
      entry,
    };
  }

  public getModelByPath(pathStr: string): {
    group: THREE.Group;
    animations: THREE.AnimationClip[];
    entry: LoadedModelEntry;
  } | null {
    const entry = this.modelCache.get(pathStr);
    if (!entry) return null;
    return this.wrapEntryInstance(entry);
  }

  /**
   * Mengambil klon model ternormalisasi + override skala/rotasi Y/offset Y, atau null bila tidak tersedia.
   */
  public getModel(
    role: AssetRole,
    seed = 0,
  ): {
    group: THREE.Group;
    animations: THREE.AnimationClip[];
    entry: LoadedModelEntry;
  } | null {
    const pool = this.getLoadedModelsForRole(role);
    if (pool.length === 0) return null;
    const idx = Math.abs(seed) % pool.length;
    return this.wrapEntryInstance(pool[idx]);
  }

  public setRoleOverride(pathStr: string, nextRole: AssetRole): void {
    const rec = this.recordByPath.get(pathStr);
    if (!rec) return;

    if (nextRole === rec.detectedRole) {
      delete this.roleOverrides[pathStr];
    } else {
      this.roleOverrides[pathStr] = nextRole;
    }
    safeWriteStorage(STORAGE_KEY_ROLES, this.roleOverrides);

    rec.effectiveRole = nextRole;
    if (nextRole === 'unused' || nextRole === 'auxiliary:bin') {
      rec.status = 'Tidak terpakai';
    } else if (rec.sizeBytes === 0) {
      rec.status = 'Error';
      rec.errorMessage = 'Berkas kosong (0 byte)';
    } else if (this.modelCache.has(pathStr)) {
      this.renormalizeCachedModel(pathStr, nextRole);
      rec.status = 'Termuat';
    } else if (
      this.textureCache.has(pathStr) ||
      this.hdriRawCache.has(pathStr)
    ) {
      rec.status = 'Termuat';
    } else {
      // Coba muat apabila sebelumnya ditandai tidak terpakai
      rec.status = 'Memuat';
      void this.tryLoadSingleRecord(rec).then(() => {
        this.rebuildMaterialSets();
        this.notify();
      });
    }

    this.rebuildMaterialSets();
    this.notify();
  }

  private async tryLoadSingleRecord(rec: AssetItemRecord): Promise<void> {
    try {
      if (isModelExtension(rec.ext)) await this.loadSingleModel(rec);
      else if (rec.ext === '.hdr') await this.loadSingleHdri(rec);
      else if (isImageTextureExtension(rec.ext))
        await this.loadSingleTexture(rec);
      else rec.status = 'Tidak terpakai';
    } catch (err) {
      rec.status = 'Error';
      rec.errorMessage =
        err instanceof Error ? err.message : 'Gagal memuat berkas';
    }
  }

  public saveTransformOverride(
    pathStr: string,
    transform: ModelTransformOverride,
  ): void {
    const rec = this.recordByPath.get(pathStr);
    if (!rec) return;
    const clean: ModelTransformOverride = {
      scale: Number.isFinite(transform.scale) && transform.scale > 0 ? transform.scale : 1,
      rotationY: Number.isFinite(transform.rotationY) ? transform.rotationY : 0,
      offsetY: Number.isFinite(transform.offsetY) ? transform.offsetY : 0,
    };
    this.transformOverrides[pathStr] = clean;
    rec.transform = clean;
    const entry = this.modelCache.get(pathStr);
    if (entry) {
      this.updateCalibrationRecordFields(rec, entry);
    }
    safeWriteStorage(STORAGE_KEY_TRANSFORMS, this.transformOverrides);
    this.notify();
  }

  public saveCredit(pathStr: string, credit: AssetCredit): void {
    const rec = this.recordByPath.get(pathStr);
    if (!rec) return;
    const clean: AssetCredit = {
      author: credit.author.trim(),
      license: credit.license.trim(),
    };
    this.creditOverrides[pathStr] = clean;
    rec.credit = clean;
    safeWriteStorage(STORAGE_KEY_CREDITS, this.creditOverrides);
    this.notify();
  }
}

export const assetManager = new AssetManagerImpl();
