import type * as THREE from 'three';

export type PersonRole = 'citizen' | 'staff' | 'guard';
export type AnimationRole = 'idle' | 'sitIdle' | 'walk' | 'sit' | 'talk' | 'type';
export type PropRole =
  | 'chair'
  | 'waitingChair'
  | 'desk'
  | 'cabinet'
  | 'plant'
  | 'bin'
  | 'ac'
  | 'monitor'
  | 'unused';
export type VehicleRole = 'motor' | 'car' | 'general';
export type MaterialRole =
  | 'floor'
  | 'wall'
  | 'asphalt'
  | 'paving'
  | 'grass'
  | 'roof'
  | 'concrete';

export type TextureMapKind =
  | 'map'
  | 'normalMap'
  | 'roughnessMap'
  | 'aoMap'
  | 'displacementMap'
  | 'armMap'
  | 'other';

export type AssetRole =
  | 'person:citizen'
  | 'person:staff'
  | 'person:guard'
  | 'anim:idle'
  | 'anim:sitIdle'
  | 'anim:walk'
  | 'anim:sit'
  | 'anim:talk'
  | 'anim:type'
  | 'prop:chair'
  | 'prop:waitingChair'
  | 'prop:desk'
  | 'prop:cabinet'
  | 'prop:plant'
  | 'prop:bin'
  | 'prop:ac'
  | 'prop:monitor'
  | 'prop:unused'
  | 'vehicle:motor'
  | 'vehicle:car'
  | 'vehicle:general'
  | 'material:floor'
  | 'material:wall'
  | 'material:asphalt'
  | 'material:paving'
  | 'material:grass'
  | 'material:roof'
  | 'material:concrete'
  | 'hdri:environment'
  | 'auxiliary:bin'
  | 'unused';

export type AssetLoadStatus = 'Memuat' | 'Termuat' | 'Error' | 'Tidak terpakai';

export interface ModelTransformOverride {
  scale: number;
  rotationY: number;
  offsetY: number;
}

export interface AssetCredit {
  author: string;
  license: string;
}

export interface AssetItemRecord {
  path: string;
  relativePath: string;
  name: string;
  ext: string;
  sizeBytes: number;
  detectedRole: AssetRole;
  effectiveRole: AssetRole;
  textureFolder?: string;
  textureMapKind?: TextureMapKind;
  resolutionRank?: number;
  status: AssetLoadStatus;
  errorMessage?: string;
  transform: ModelTransformOverride;
  credit: AssetCredit;
  nativeSize?: [number, number, number];
  normalizedScale?: number;
  measuredHeightMeters?: number;
  finalHeightMeters?: number;
  soleOffsetMeters?: number;
  groundCorrectionCm?: number;
  calibrationWarning?: string;
}

export interface LoadedModelEntry {
  path: string;
  role: AssetRole;
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  baseNormalizeScale: number;
  baseCenterOffset: [number, number, number];
  baseMinY: number;
  hasSkeleton: boolean;
  /** Jarak dari tulang telapak terendah ke dasar sepatu (pada skala dasar ternormalisasi 1.70 m) */
  soleOffsetNormalized: number;
  /** Jarak dari tulang pergelangan (LeftFoot/RightFoot) ke dasar sepatu (skala 1.70 m) */
  ankleSoleOffsetNormalized: number;
  /** Jarak dari tulang ujung telapak (LeftToeBase/RightToeBase) ke dasar sepatu (skala 1.70 m) */
  toeSoleOffsetNormalized: number;
  /** Koreksi vertikal netral (m) agar telapak berdiri tepat di y = 0 */
  neutralGroundCorrectionMeters: number;
  genderHint: 'female' | 'male' | 'neutral';
}

export interface MaterialTextureSet {
  role: MaterialRole;
  folderName: string;
  map?: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  aoMap?: THREE.Texture;
  displacementMap?: THREE.Texture;
}

export interface AssetSummaryCounts {
  citizen: number;
  staff: number;
  guard: number;
  animations: Record<AnimationRole, number>;
  props: Record<PropRole, number>;
  vehicles: Record<VehicleRole, number>;
  textures: number;
  hdri: number;
  totalFiles: number;
  loadedFiles: number;
  errorFiles: number;
}

export interface AssetLoadProgress {
  loaded: number;
  total: number;
  currentFile: string;
  done: boolean;
}
