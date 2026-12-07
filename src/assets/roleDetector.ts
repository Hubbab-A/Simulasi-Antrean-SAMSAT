import type { PublicAssetEntry } from './manifest.generated';
import type {
  AssetRole,
  MaterialRole,
  TextureMapKind,
} from './types';

export const ALL_EDITABLE_ASSET_ROLES: ReadonlyArray<{
  value: AssetRole;
  label: string;
}> = [
  { value: 'person:citizen', label: 'Orang · Warga' },
  { value: 'person:staff', label: 'Orang · Petugas' },
  { value: 'person:guard', label: 'Orang · Satpam' },
  { value: 'anim:idle', label: 'Animasi · Idle' },
  { value: 'anim:sitIdle', label: 'Animasi · Sit Idle' },
  { value: 'anim:walk', label: 'Animasi · Walk' },
  { value: 'anim:sit', label: 'Animasi · Sit' },
  { value: 'anim:talk', label: 'Animasi · Talk' },
  { value: 'anim:type', label: 'Animasi · Type' },
  { value: 'prop:chair', label: 'Properti · Kursi' },
  { value: 'prop:waitingChair', label: 'Properti · Kursi Tunggu' },
  { value: 'prop:desk', label: 'Properti · Meja Kerja' },
  { value: 'prop:cabinet', label: 'Properti · Lemari/Arsip' },
  { value: 'prop:plant', label: 'Properti · Tanaman' },
  { value: 'prop:bin', label: 'Properti · Tempat Sampah' },
  { value: 'prop:ac', label: 'Properti · AC' },
  { value: 'prop:monitor', label: 'Properti · TV/Monitor' },
  { value: 'prop:unused', label: 'Properti · Tak Berperan (Dekor)' },
  { value: 'vehicle:motor', label: 'Kendaraan · Motor' },
  { value: 'vehicle:car', label: 'Kendaraan · Mobil' },
  { value: 'vehicle:general', label: 'Kendaraan · Umum' },
  { value: 'material:floor', label: 'Tekstur · Lantai' },
  { value: 'material:wall', label: 'Tekstur · Dinding' },
  { value: 'material:asphalt', label: 'Tekstur · Aspal' },
  { value: 'material:paving', label: 'Tekstur · Paving' },
  { value: 'material:grass', label: 'Tekstur · Rumput' },
  { value: 'material:roof', label: 'Tekstur · Atap' },
  { value: 'material:concrete', label: 'Tekstur · Beton' },
  { value: 'hdri:environment', label: 'HDRI · Lingkungan' },
  { value: 'auxiliary:bin', label: 'Pendamping · Binary (.bin)' },
  { value: 'unused', label: 'Tidak terpakai' },
];

function normalizeToken(input: string): string {
  return input.toLowerCase().replace(/[\s_-]+/g, '');
}

export function detectAnimationRoleFromName(
  filename: string,
): AssetRole {
  const norm = normalizeToken(filename);
  if (norm.includes('sit') && norm.includes('idle')) return 'anim:sitIdle';
  if (norm.includes('walk')) return 'anim:walk';
  if (norm.includes('idle')) return 'anim:idle';
  if (norm.includes('sit')) return 'anim:sit';
  if (norm.includes('talk')) return 'anim:talk';
  if (norm.includes('typing') || norm.includes('type')) return 'anim:type';
  return 'anim:idle';
}

export function detectPropRoleFromName(filename: string): AssetRole {
  const lower = filename.toLowerCase();
  const hasWait = lower.includes('wait') || lower.includes('tunggu') || lower.includes('bench');
  if (lower.includes('chair') || lower.includes('kursi') || lower.includes('bench')) {
    return hasWait ? 'prop:waitingChair' : 'prop:chair';
  }
  if (lower.includes('desk') || lower.includes('table') || lower.includes('meja')) {
    return 'prop:desk';
  }
  if (
    lower.includes('cabinet') ||
    lower.includes('filing') ||
    lower.includes('lemari') ||
    lower.includes('drawer')
  ) {
    return 'prop:cabinet';
  }
  if (lower.includes('plant') || lower.includes('pot') || lower.includes('tanaman')) {
    return 'prop:plant';
  }
  if (lower.includes('bin') || lower.includes('trash') || lower.includes('sampah')) {
    return 'prop:bin';
  }
  if (
    /\bac\b/.test(lower) ||
    lower.includes('_ac_') ||
    lower.includes('aircon') ||
    lower.includes('air_conditioner') ||
    lower.includes('conditioner')
  ) {
    return 'prop:ac';
  }
  if (lower.includes('tv') || lower.includes('monitor') || lower.includes('screen')) {
    return 'prop:monitor';
  }
  return 'prop:unused';
}

export function detectVehicleRoleFromName(filename: string): AssetRole {
  const lower = filename.toLowerCase();
  if (
    lower.includes('motor') ||
    lower.includes('bike') ||
    lower.includes('scooter')
  ) {
    return 'vehicle:motor';
  }
  if (
    lower.includes('car') ||
    lower.includes('mobil') ||
    lower.includes('transporter') ||
    lower.includes('van') ||
    lower.includes('sedan')
  ) {
    return 'vehicle:car';
  }
  return 'vehicle:general';
}

export function detectMaterialRoleFromFolder(folderName: string): MaterialRole | null {
  const lower = folderName.toLowerCase();
  if (lower.includes('granite') || lower.includes('floor') || lower.includes('tile')) {
    return 'floor';
  }
  if (lower.includes('plaster') || lower.includes('wall')) {
    return 'wall';
  }
  if (lower.includes('asphalt')) {
    return 'asphalt';
  }
  if (lower.includes('paving') || lower.includes('brick')) {
    return 'paving';
  }
  if (lower.includes('grass')) {
    return 'grass';
  }
  if (lower.includes('roof')) {
    return 'roof';
  }
  if (lower.includes('concrete')) {
    return 'concrete';
  }
  return null;
}

export function detectTextureMapKind(filename: string): TextureMapKind {
  const lower = filename.toLowerCase();
  if (
    lower.includes('diff') ||
    lower.includes('diffuse') ||
    lower.includes('color') ||
    lower.includes('albedo')
  ) {
    return 'map';
  }
  if (lower.includes('nor_gl') || lower.includes('normal_gl')) {
    return 'normalMap';
  }
  if (lower.includes('nor') || lower.includes('normal')) {
    return 'normalMap';
  }
  if (lower.includes('rough')) {
    return 'roughnessMap';
  }
  if (lower.includes('arm')) {
    return 'armMap';
  }
  if (lower.includes('ao') || lower.includes('ambient')) {
    return 'aoMap';
  }
  if (lower.includes('disp') || lower.includes('height')) {
    return 'displacementMap';
  }
  return 'other';
}

export function detectResolutionRank(filename: string): number {
  const lower = filename.toLowerCase();
  // Prefer 1k > 2k > 512 > 4k > others; prefer nor_gl slightly over nor_dx
  let rank = 50;
  if (lower.includes('1k')) rank = 10;
  else if (lower.includes('2k')) rank = 20;
  else if (lower.includes('512')) rank = 30;
  else if (lower.includes('4k')) rank = 40;
  if (lower.includes('nor_dx')) rank += 5;
  return rank;
}

export function isModelExtension(ext: string): boolean {
  return ext === '.glb' || ext === '.gltf';
}

export function isImageTextureExtension(ext: string): boolean {
  return ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp';
}

export function detectAssetMetadata(entry: PublicAssetEntry): {
  detectedRole: AssetRole;
  textureFolder?: string;
  textureMapKind?: TextureMapKind;
  resolutionRank?: number;
} {
  const rel = entry.relativePath;
  const parts = rel.split('/');
  const lowerRel = rel.toLowerCase();
  const lowerName = entry.name.toLowerCase();

  // 1. HDRI
  if (entry.ext === '.hdr' || entry.ext === '.exr' || lowerRel.startsWith('hdri/')) {
    return { detectedRole: 'hdri:environment' };
  }

  // 2. Companion .bin files for .gltf
  if (entry.ext === '.bin') {
    return { detectedRole: 'auxiliary:bin' };
  }

  // 3. Textures folder: public/textures/<folder>/*
  if (parts[0]?.toLowerCase() === 'textures' && parts.length >= 3 && isImageTextureExtension(entry.ext)) {
    const folder = parts[1];
    const matRole = detectMaterialRoleFromFolder(folder);
    const mapKind = detectTextureMapKind(entry.name);
    const resolutionRank = detectResolutionRank(entry.name);
    return {
      detectedRole: matRole ? (`material:${matRole}` as AssetRole) : 'unused',
      textureFolder: folder,
      textureMapKind: mapKind,
      resolutionRank,
    };
  }

  // 4. Models structured folders
  if (lowerRel.includes('models/people/citizen/')) {
    return { detectedRole: 'person:citizen' };
  }
  if (lowerRel.includes('models/people/staff/')) {
    return { detectedRole: 'person:staff' };
  }
  if (lowerRel.includes('models/people/guard/')) {
    return { detectedRole: 'person:guard' };
  }
  if (lowerRel.includes('models/people/animations/')) {
    return { detectedRole: detectAnimationRoleFromName(entry.name) };
  }
  if (lowerRel.includes('models/props/')) {
    return { detectedRole: detectPropRoleFromName(entry.name) };
  }
  if (lowerRel.includes('models/vehicles/')) {
    return { detectedRole: detectVehicleRoleFromName(entry.name) };
  }

  // 5. Fallback heuristic for models placed directly in public/models/ or public/texture/
  if (isModelExtension(entry.ext)) {
    // Check vehicle first (so police_car.glb doesn't get classified as guard!)
    if (
      lowerName.includes('car') ||
      lowerName.includes('mobil') ||
      lowerName.includes('motor') ||
      lowerName.includes('bike') ||
      lowerName.includes('scooter') ||
      lowerName.includes('transporter') ||
      lowerName.includes('vehicle')
    ) {
      return { detectedRole: detectVehicleRoleFromName(entry.name) };
    }

    // Check animation keywords if placed outside folder
    const norm = normalizeToken(entry.name);
    if (norm.includes('anim') || norm.includes('sitidle')) {
      return { detectedRole: detectAnimationRoleFromName(entry.name) };
    }

    // Check guard / staff / citizen
    if (
      lowerName.includes('guard') ||
      lowerName.includes('satpam') ||
      lowerName.includes('police') ||
      lowerName.includes('security')
    ) {
      return { detectedRole: 'person:guard' };
    }
    if (
      lowerName.includes('staff') ||
      lowerName.includes('petugas') ||
      lowerName.includes('clerk')
    ) {
      return { detectedRole: 'person:staff' };
    }
    if (
      lowerName.includes('citizen') ||
      lowerName.includes('warga') ||
      lowerName.includes('human') ||
      lowerName.includes('person')
    ) {
      return { detectedRole: 'person:citizen' };
    }

    // Otherwise check prop keywords (for e.g. SchoolChair_01_2k.gltf, potted_plant_02_2k.gltf)
    return { detectedRole: detectPropRoleFromName(entry.name) };
  }

  return { detectedRole: 'unused' };
}

export function getDefaultRoleScaleTarget(role: AssetRole): {
  axis: 'height' | 'width' | 'length' | 'max';
  targetMeters: number;
} | null {
  switch (role) {
    case 'person:citizen':
    case 'person:staff':
    case 'person:guard':
      return { axis: 'height', targetMeters: 1.7 };
    case 'prop:chair':
      return { axis: 'width', targetMeters: 0.48 };
    case 'prop:waitingChair':
      return { axis: 'width', targetMeters: 1.65 };
    case 'prop:desk':
      return { axis: 'width', targetMeters: 1.32 };
    case 'prop:cabinet':
      return { axis: 'height', targetMeters: 1.25 };
    case 'prop:plant':
      return { axis: 'height', targetMeters: 1.1 };
    case 'prop:bin':
      return { axis: 'height', targetMeters: 0.65 };
    case 'prop:ac':
      return { axis: 'width', targetMeters: 1.05 };
    case 'prop:monitor':
      return { axis: 'width', targetMeters: 0.55 };
    case 'prop:unused':
      return { axis: 'max', targetMeters: 0.9 };
    case 'vehicle:motor':
      return { axis: 'length', targetMeters: 1.85 };
    case 'vehicle:car':
    case 'vehicle:general':
      return { axis: 'length', targetMeters: 4.2 };
    default:
      return null;
  }
}
