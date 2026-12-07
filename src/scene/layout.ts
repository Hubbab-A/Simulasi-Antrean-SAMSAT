import { SITE_CONFIG } from './siteConfig';

export const ROOM_WIDTH = 26;
export const ROOM_DEPTH = 18;
export const ZONE_WIDTH = 8.4;

/** Zona 1: x -13..-4.5 | Zona 2: x -4.5..4.5 | Zona 3: x 4.5..13 */
export const ZONE_CENTERS: readonly [number, number, number] = [-8.75, 0, 8.75];

export const ZONE_LABELS: readonly [string, string, string] = [
  '1 Pemeriksaan Berkas',
  '2 Pajak dan Pembayaran',
  '3 Pengesahan dan STNK',
];

export const ENTRANCE_POS: readonly [number, number] = [
  SITE_CONFIG.slidingDoors[0].x,
  SITE_CONFIG.slidingDoors[0].z,
];
export const TICKET_MACHINE_POS: readonly [number, number] = [
  SITE_CONFIG.interior.kioskPos[0],
  SITE_CONFIG.interior.kioskPos[1],
];
export const EXIT_POS: readonly [number, number] = [
  SITE_CONFIG.slidingDoors[1].x,
  SITE_CONFIG.slidingDoors[1].z,
];

export const MAX_COUNTERS_PER_ZONE = 5;
export const COUNTER_SPACING = 1.4;
/** Sekat loket berada tepat di z = -8 */
export const COUNTER_WALL_Z = -8.0;
/** Titik berdiri warga tepat di depan meja konter loket */
export const COUNTER_SERVICE_Z = -7.05;

export const CITIZEN_COLORS: readonly [string, string, string] = [
  '#2563eb', // Biru
  '#0d9488', // Teal
  '#7c3aed', // Ungu
];

export type CameraPresetId =
  | 'eksterior'
  | 'parkiran'
  | 'udara'
  | 'pintu-masuk'
  | 'masuk-gedung'
  | 'jelajah'
  | 'potong-atap'
  | 'zona-1'
  | 'zona-2'
  | 'zona-3';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export const CAMERA_PRESETS: readonly CameraPreset[] = [
  {
    id: 'eksterior',
    label: 'Eksterior',
    position: [30, 19, 54],
    target: [4, 3.0, 14],
  },
  {
    id: 'parkiran',
    label: 'Parkiran',
    position: [-56, 36, 56],
    target: [-8, 0, 2],
  },
  {
    id: 'udara',
    label: 'Udara',
    position: [-7, 96, 4.01],
    target: [-7, 0, 4],
  },
  {
    id: 'pintu-masuk',
    label: 'Pintu masuk',
    position: [-4.8, 1.65, 20.8],
    target: [-4.8, 2.2, 12.88],
  },
  {
    id: 'masuk-gedung',
    label: 'Masuk ke gedung',
    position: [-4.8, 1.65, 20.8],
    target: [-4.8, 1.8, 12.88],
  },
  {
    id: 'jelajah',
    label: 'Jelajah',
    position: [0, 1.65, 6.0],
    target: [0, 1.65, -2.0],
  },
  {
    id: 'potong-atap',
    label: 'Potong atap',
    position: [0, 27, 25],
    target: [0, 5.2, -3],
  },
  {
    id: 'zona-1',
    label: 'Zona 1',
    position: [-8.75, 2.6, 3.8],
    target: [-8.75, 2.1, -7.8],
  },
  {
    id: 'zona-2',
    label: 'Zona 2',
    position: [0, 2.6, 3.8],
    target: [0, 2.1, -7.8],
  },
  {
    id: 'zona-3',
    label: 'Zona 3',
    position: [8.75, 2.6, 3.8],
    target: [8.75, 2.1, -7.8],
  },
];

/**
 * Posisi loket ke-i (0..4) pada zona (0..2) di sekat z = -8, jarak 1.4 m.
 */
export function getCounterPosition(stageIndex: number, counterIndex: number): [number, number] {
  const cx = ZONE_CENTERS[stageIndex] ?? 0;
  const x = cx + (counterIndex - 2) * COUNTER_SPACING;
  return [x, COUNTER_WALL_Z];
}

/**
 * Titik berdiri warga di depan jendela loket ke-i (1-based counterId dari mesin).
 */
export function getCounterServiceSpot(stageIndex: number, counterId: number): [number, number] {
  const cx = ZONE_CENTERS[stageIndex] ?? 0;
  const counterIndex = counterId - 1;
  const x = cx + (counterIndex - 2) * COUNTER_SPACING;
  return [x, COUNTER_SERVICE_Z];
}

/**
 * Titik slot antrean ke-slotIndex (0-based) pada zona stageIndex:
 * - 12 slot pertama (0..11) berderet lurus menuju loket (jarak 0.75 m, z = -5.4 .. +2.85)
 * - Slot ke-13 dst. berbelok ke samping membentuk antrean ular di dalam aula (tetap z <= 3.6)
 */
export function getQueueSlotPosition(stageIndex: number, slotIndex: number): [number, number] {
  const cx = ZONE_CENTERS[stageIndex] ?? 0;

  if (slotIndex < 12) {
    return [cx, -5.4 + slotIndex * 0.75];
  }

  const overflow = slotIndex - 12;
  const slotsPerLeg = 10;
  const leg = Math.floor(overflow / slotsPerLeg);
  const posInLeg = overflow % slotsPerLeg;

  // Jalur ular bolak-balik di sisi kiri/kanan koridor utama
  const isGoingNorth = leg % 2 === 0;
  const z = isGoingNorth ? 3.2 - posInLeg * 0.75 : -3.55 + posInLeg * 0.75;

  const sideOffsets = [1.45, -1.45, 2.35, -2.35, 3.15, -3.15];
  const xOffset = sideOffsets[leg % sideOffsets.length] ?? 1.45;

  return [cx + xOffset, z];
}

export interface WaitingChairSpec {
  id: string;
  stage: number;
  side: 'left' | 'right' | 'backup';
  index: number;
  x: number;
  z: number;
  /** Arah menghadap karakter & sandaran kursi (Math.PI = -Z menuju loket) */
  rotY: number;
  /** Titik berdiri di koridor samping sebelum/sesudah duduk */
  approachX: number;
  approachZ: number;
}

/**
 * Kursi tunggu di dalam ruang tiap tahap (Section F):
 * 8 kursi sisi kiri + 8 kursi sisi kanan jalur antrean = 16 kursi per tahap (48 total),
 * jarak antar kursi 0.55 m, menghadap loket dengan sedikit kemiringan ke jalur antrean.
 * Diurutkan dari yang terdekat ke loket terlebih dahulu.
 */
export function buildZoneWaitingChairs(): WaitingChairSpec[][] {
  const perStage: WaitingChairSpec[][] = [[], [], []];
  const lateralOffset = 1.58;
  const approachOffset = 1.05;
  const zStart = -4.6;
  const zStep = 0.55;

  for (let s = 0; s < 3; s++) {
    const cx = ZONE_CENTERS[s] ?? 0;
    const list: WaitingChairSpec[] = [];
    for (let i = 0; i < 8; i++) {
      const z = Number((zStart + i * zStep).toFixed(2));
      // Sisi kiri menghadap -Z miring sedikit ke kanan (+X, ke jalur antrean)
      list.push({
        id: `z${s + 1}-L${i}`,
        stage: s,
        side: 'left',
        index: i,
        x: Number((cx - lateralOffset).toFixed(2)),
        z,
        rotY: Math.PI - 0.32,
        approachX: Number((cx - approachOffset).toFixed(2)),
        approachZ: z,
      });
      // Sisi kanan menghadap -Z miring sedikit ke kiri (-X, ke jalur antrean)
      list.push({
        id: `z${s + 1}-R${i}`,
        stage: s,
        side: 'right',
        index: i,
        x: Number((cx + lateralOffset).toFixed(2)),
        z,
        rotY: Math.PI + 0.32,
        approachX: Number((cx + approachOffset).toFixed(2)),
        approachZ: z,
      });
    }
    perStage[s] = list;
  }
  return perStage;
}

export const ZONE_WAITING_CHAIRS: readonly (readonly WaitingChairSpec[])[] =
  buildZoneWaitingChairs();

/**
 * Mengubah waktu simulasi (menit sejak 08.00) ke format jam HH:MM.
 */
export function formatSimClock(simMinutes: number): string {
  const totalMinutes = Math.max(0, Math.floor(8 * 60 + simMinutes));
  const hours = Math.floor(totalMinutes / 60) % 24;
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Memformat durasi detik ke MM:SS (mis. "02:30").
 */
export function formatMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
