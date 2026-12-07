import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import {
  createPerson,
  createProceduralNeutralPerson,
  type PersonInstance,
} from '../assets';
import type { SceneActorStore } from './actorStore';
import { findPath, NAV_ANCHORS } from './navigation';
import { getGroundHeightAt, PARKING_SLOTS, SITE_CONFIG, type ParkingSlotSpec } from './siteConfig';
import {
  buildVehicleVariantPool,
  CIVILIAN_CAR_COLORS,
  CIVILIAN_MOTOR_COLORS,
  QUALITY_BACKGROUND_FACTOR,
  type QualityLevel,
  type VehicleVariantSpec,
} from './vehicleVariants';

export interface ParkingAreaDebugCounts {
  occupied: number;
  free: number;
  total: number;
}

export interface ParkingDebugStats {
  bgVehicleCount: number;
  citizenVehicleCount: number;
  ambientRiderCount: number;
  bgTrianglesEstimate: number;
  fps: number;
  areas: {
    canopy: ParkingAreaDebugCounts;
    openMotor: ParkingAreaDebugCounts;
    car: ParkingAreaDebugCounts;
  };
}

/**
 * PRNG deterministik khusus lapisan tampilan (terpisah total dari RNG mesin src/sim/).
 */
export function createDisplayPrng(seed: number): () => number {
  let a = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Kurva okupansi parkir latar mengikuti jam visual tV (menit 0 = 08.00, 420 = 15.00):
 * - 08.00 (~0 mnt): 55%
 * - 10.00–11.30 (120–210 mnt): naik ke ~85%
 * - 15.00 (420 mnt): turun kembali ke ~55%
 */
export function getTargetOccupancyFraction(visualMinutes: number): number {
  const t = Math.max(0, Math.min(420, visualMinutes));
  if (t <= 120) {
    return 0.55 + (t / 120) * 0.3;
  }
  if (t <= 210) {
    return 0.85;
  }
  return 0.85 - ((t - 210) / 210) * 0.3;
}

type ParkingAreaKey = 'canopy' | 'openMotor' | 'car';

interface BgParkedVehicle {
  id: number;
  slot: ParkingSlotSpec;
  area: ParkingAreaKey;
  variantIdx: number;
  colorHex: string;
  scale: number;
  yaw: number;
  leanRad: number;
  px: number;
  pz: number;
  hasHelmet: boolean;
  helmetColorHex: string;
}

interface BgMovingVehicle {
  id: number;
  mode: 'motor' | 'car';
  area: ParkingAreaKey;
  variantIdx: number;
  colorHex: string;
  scale: number;
  leanRad: number;
  hasHelmet: boolean;
  helmetColorHex: string;
  phase: 'arriving' | 'departing';
  slot: ParkingSlotSpec;
  x: number;
  z: number;
  rotY: number;
  waypoints: [number, number][];
  speedMps: number;
  yawJitter: number;
  xJitter: number;
  zJitter: number;
}

interface AmbientRiderAgent {
  id: number;
  x: number;
  z: number;
  rotY: number;
  waypoints: [number, number][];
  walkPhase: number;
  person: PersonInstance;
}

const HELMET_COLORS = ['#0f172a', '#dc2626', '#f8fafc', '#1d4ed8', '#eab308'] as const;

const _mat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

const AREA_SLOTS = (() => {
  const canopy: ParkingSlotSpec[] = [];
  const openMotor: ParkingSlotSpec[] = [];
  const car: ParkingSlotSpec[] = [];
  for (const s of PARKING_SLOTS) {
    if (s.isOverflow) continue;
    if (s.zone === 'canopy') canopy.push(s);
    else if (s.zone === 'left-open' && s.mode === 'motor') openMotor.push(s);
    else if (s.mode === 'car') car.push(s);
  }
  return { canopy, openMotor, car };
})();

function shuffleWithPrng<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function getSlotAreaKey(slot: ParkingSlotSpec): ParkingAreaKey | null {
  if (slot.isOverflow) return null;
  if (slot.zone === 'canopy') return 'canopy';
  if (slot.zone === 'left-open' && slot.mode === 'motor') return 'openMotor';
  if (slot.mode === 'car') return 'car';
  return null;
}

interface BackgroundParkingLayerProps {
  actorStore: SceneActorStore;
  runSeed: number;
  quality: QualityLevel;
  density: number; // 0..1
  shadowsEnabled: boolean;
  assetRevision: number;
  simSpeed: number;
  isPlaying: boolean;
  onDebugStats?: (stats: ParkingDebugStats) => void;
}

export function BackgroundParkingLayer({
  actorStore,
  runSeed,
  quality,
  density,
  shadowsEnabled,
  assetRevision,
  simSpeed,
  isPlaying,
  onDebugStats,
}: BackgroundParkingLayerProps) {
  const { camera } = useThree();

  const pool = useMemo(() => {
    void assetRevision;
    return buildVehicleVariantPool();
  }, [assetRevision]);

  useEffect(() => {
    return () => {
      pool.dispose();
    };
  }, [pool]);

  // Ref `InstancedMesh` terpisah per varian & jarak (<= 40m castShadow, 40-60m no shadow)
  const nearMotorPaintRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const nearMotorDarkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const midMotorPaintRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const midMotorDarkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  const nearCarPaintRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const nearCarDarkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const midCarPaintRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const midCarDarkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  const farMotorLodRef = useRef<THREE.InstancedMesh | null>(null);
  const farCarLodRef = useRef<THREE.InstancedMesh | null>(null);
  const helmetRef = useRef<THREE.InstancedMesh | null>(null);

  // State internal simulasi latar belakang (tidak memengaruhi RNG mesin)
  const bgStateRef = useRef<{
    seed: number;
    rng: () => number;
    nextId: number;
    parkedBySlot: Map<string, BgParkedVehicle>;
    moving: BgMovingVehicle[];
    slotPriority: Record<ParkingAreaKey, ParkingSlotSpec[]>;
    lastVisualMin: number;
    turnoverAccumMin: number;
    riderAccumMin: number;
    riders: AmbientRiderAgent[];
    fpsEma: number;
    lastDebugEmitSec: number;
  } | null>(null);

  const [riderRenderList, setRiderRenderList] = useState<AmbientRiderAgent[]>([]);

  // Fungsi pembuat metadata visual deterministik sebuah kendaraan latar
  const createVehicleSpec = (
    slot: ParkingSlotSpec,
    area: ParkingAreaKey,
    id: number,
    rng: () => number,
  ): BgParkedVehicle => {
    const isMotor = slot.mode === 'motor';
    const variants = isMotor ? pool.motorVariants : pool.carVariants;
    const colors = isMotor ? CIVILIAN_MOTOR_COLORS : CIVILIAN_CAR_COLORS;
    const variantIdx = Math.floor(rng() * Math.max(1, variants.length));
    const colorHex = colors[Math.floor(rng() * colors.length)] ?? '#334155';
    const scale = 0.95 + rng() * 0.1; // 0.95..1.05
    const yawJitter = ((rng() - 0.5) * 6 * Math.PI) / 180; // ±3 derajat
    const xJitter = (rng() - 0.5) * 0.08; // 0..4 cm
    const zJitter = (rng() - 0.5) * 0.08;
    const isSideStand = isMotor && rng() < 0.75; // ~75% standar samping miring 8-10°
    const leanDeg = isSideStand ? (8 + rng() * 2) * (rng() < 0.5 ? 1 : -1) : 0;
    const hasHelmet = isMotor && rng() < 0.36;
    const helmetColorHex = HELMET_COLORS[Math.floor(rng() * HELMET_COLORS.length)] ?? '#0f172a';

    return {
      id,
      slot,
      area,
      variantIdx,
      colorHex,
      scale,
      yaw: slot.rotY + yawJitter,
      leanRad: (leanDeg * Math.PI) / 180,
      px: slot.x + xJitter,
      pz: slot.z + zJitter,
      hasHelmet,
      helmetColorHex,
    };
  };

  // Inisialisasi ulang ketika `runSeed` berubah atau pool berubah
  useEffect(() => {
    const prevRiders = bgStateRef.current?.riders ?? [];
    for (const r of prevRiders) r.person.dispose();

    const rng = createDisplayPrng(runSeed + 9001);
    const slotPriority: Record<ParkingAreaKey, ParkingSlotSpec[]> = {
      canopy: shuffleWithPrng(AREA_SLOTS.canopy, rng),
      openMotor: shuffleWithPrng(AREA_SLOTS.openMotor, rng),
      car: shuffleWithPrng(AREA_SLOTS.car, rng),
    };

    const st = {
      seed: runSeed,
      rng,
      nextId: 1,
      parkedBySlot: new Map<string, BgParkedVehicle>(),
      moving: [] as BgMovingVehicle[],
      slotPriority,
      lastVisualMin: actorStore.visualTime,
      turnoverAccumMin: 0,
      riderAccumMin: 0,
      riders: [] as AmbientRiderAgent[],
      fpsEma: 60,
      lastDebugEmitSec: -1,
    };

    // Isi awal pada tV saat ini (08:00 -> ~55%, disisakan minimal 15% kosong per area)
    const occ = getTargetOccupancyFraction(actorStore.visualTime);
    const factor = QUALITY_BACKGROUND_FACTOR[quality] * density;
    const minFreeFrac = SITE_CONFIG.parking.minFreeFractionPerArea;

    (['canopy', 'openMotor', 'car'] as ParkingAreaKey[]).forEach((area) => {
      const list = slotPriority[area];
      const minFree = Math.ceil(list.length * minFreeFrac);
      const maxAllowed = Math.max(0, list.length - minFree);
      const targetCount = Math.min(maxAllowed, Math.round(list.length * occ * factor));
      let placed = 0;
      for (const slot of list) {
        if (placed >= targetCount) break;
        if (actorStore.isSlotReservedByCitizen(slot.id)) continue;
        const veh = createVehicleSpec(slot, area, st.nextId++, rng);
        st.parkedBySlot.set(slot.id, veh);
        placed++;
      }
    });

    bgStateRef.current = st;
    setRiderRenderList([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runSeed, pool]);

  // Sinkronkan jumlah slot bila preset kualitas atau slider kepadatan berubah langsung
  useEffect(() => {
    const st = bgStateRef.current;
    if (!st) return;

    const occ = getTargetOccupancyFraction(actorStore.visualTime);
    const factor = QUALITY_BACKGROUND_FACTOR[quality] * density;
    const minFreeFrac = SITE_CONFIG.parking.minFreeFractionPerArea;

    const countArea = (area: ParkingAreaKey) => {
      let c = 0;
      for (const v of st.parkedBySlot.values()) if (v.area === area) c++;
      for (const m of st.moving) if (m.area === area && m.phase === 'arriving') c++;
      return c;
    };

    const citizenCounts = actorStore.getCitizenVehicleStats();
    const citizenByArea: Record<ParkingAreaKey, number> = {
      canopy: citizenCounts.canopyMotor,
      openMotor: citizenCounts.openMotor,
      car: citizenCounts.car,
    };

    (['canopy', 'openMotor', 'car'] as ParkingAreaKey[]).forEach((area) => {
      const list = st.slotPriority[area];
      const minFree = Math.ceil(list.length * minFreeFrac);
      const maxBgAllowed = Math.max(0, list.length - minFree - citizenByArea[area]);
      const target = Math.min(maxBgAllowed, Math.round(list.length * occ * factor));
      let cur = countArea(area);

      // Kurangi jika terlalu penuh
      if (cur > target) {
        for (let i = list.length - 1; i >= 0 && cur > target; i--) {
          const slot = list[i];
          if (st.parkedBySlot.has(slot.id)) {
            st.parkedBySlot.delete(slot.id);
            cur--;
          }
        }
        // Hapus kendaraan bergerak yang akan masuk bila masih melebihi target
        for (let i = st.moving.length - 1; i >= 0 && cur > target; i--) {
          if (st.moving[i].area === area && st.moving[i].phase === 'arriving') {
            st.moving.splice(i, 1);
            cur--;
          }
        }
      } else if (cur < target) {
        const reservedSet = new Set(st.moving.map((m) => m.slot.id));
        for (let i = 0; i < list.length && cur < target; i++) {
          const slot = list[i];
          if (
            st.parkedBySlot.has(slot.id) ||
            reservedSet.has(slot.id) ||
            actorStore.isSlotReservedByCitizen(slot.id)
          ) {
            continue;
          }
          const veh = createVehicleSpec(slot, area, st.nextId++, st.rng);
          st.parkedBySlot.set(slot.id, veh);
          cur++;
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, density]);

  // Bersihkan seluruh PersonInstance milik pengendara ambien saat unmount
  useEffect(() => {
    return () => {
      const riders = bgStateRef.current?.riders ?? [];
      for (const r of riders) r.person.dispose();
    };
  }, []);

  const spawnArrivingMovingVehicle = (area: ParkingAreaKey, st: NonNullable<typeof bgStateRef.current>) => {
    const busySet = new Set(st.moving.map((m) => m.slot.id));
    const slot = st.slotPriority[area].find(
      (s) =>
        !st.parkedBySlot.has(s.id) &&
        !busySet.has(s.id) &&
        !actorStore.isSlotReservedByCitizen(s.id),
    );
    if (!slot) return false;

    const spec = createVehicleSpec(slot, area, st.nextId++, st.rng);
    const roadStart = st.rng() < 0.5 ? NAV_ANCHORS.ROAD_WEST_IN : NAV_ANCHORS.ROAD_EAST_IN;
    const drivePath = findPath(roadStart, `park:${slot.id}`, 'vehicle');
    if (drivePath.length === 0) {
      st.parkedBySlot.set(slot.id, spec);
      return true;
    }

    const startPt = drivePath[0];
    const nextPt = drivePath[1] ?? [slot.x, slot.z];
    st.moving.push({
      id: spec.id,
      mode: slot.mode,
      area,
      variantIdx: spec.variantIdx,
      colorHex: spec.colorHex,
      scale: spec.scale,
      leanRad: spec.leanRad,
      hasHelmet: spec.hasHelmet,
      helmetColorHex: spec.helmetColorHex,
      phase: 'arriving',
      slot,
      x: startPt[0],
      z: startPt[1],
      rotY: Math.atan2(nextPt[0] - startPt[0], nextPt[1] - startPt[1]),
      waypoints: drivePath.slice(1),
      speedMps: slot.mode === 'motor' ? SITE_CONFIG.motion.motorSpeedMps : SITE_CONFIG.motion.carSpeedMps,
      yawJitter: spec.yaw - slot.rotY,
      xJitter: spec.px - slot.x,
      zJitter: spec.pz - slot.z,
    });
    return true;
  };

  const spawnDepartingMovingVehicle = (area: ParkingAreaKey, st: NonNullable<typeof bgStateRef.current>) => {
    let victim: BgParkedVehicle | null = null;
    for (let i = st.slotPriority[area].length - 1; i >= 0; i--) {
      const slot = st.slotPriority[area][i];
      const v = st.parkedBySlot.get(slot.id);
      if (v) {
        victim = v;
        break;
      }
    }
    if (!victim) return false;

    st.parkedBySlot.delete(victim.slot.id);
    const roadOut = st.rng() < 0.5 ? NAV_ANCHORS.ROAD_EAST_OUT : NAV_ANCHORS.ROAD_WEST_OUT;
    const exitPath = findPath(`park:${victim.slot.id}`, roadOut, 'vehicle');
    if (exitPath.length < 2) return true;

    st.moving.push({
      id: victim.id,
      mode: victim.slot.mode,
      area,
      variantIdx: victim.variantIdx,
      colorHex: victim.colorHex,
      scale: victim.scale,
      leanRad: victim.leanRad,
      hasHelmet: victim.hasHelmet,
      helmetColorHex: victim.helmetColorHex,
      phase: 'departing',
      slot: victim.slot,
      x: victim.slot.x,
      z: victim.slot.z,
      rotY: victim.slot.rotY,
      waypoints: exitPath.slice(1),
      speedMps:
        victim.slot.mode === 'motor'
          ? SITE_CONFIG.motion.motorSpeedMps
          : SITE_CONFIG.motion.carSpeedMps,
      yawJitter: victim.yaw - victim.slot.rotY,
      xJitter: victim.px - victim.slot.x,
      zJitter: victim.pz - victim.slot.z,
    });
    return true;
  };

  useFrame(({ clock }, delta) => {
    const st = bgStateRef.current;
    if (!st) return;

    const realDt = Math.min(delta, 0.1);
    if (realDt > 0.0005) {
      const instFps = Math.min(120, 1 / realDt);
      st.fpsEma = st.fpsEma * 0.9 + instFps * 0.1;
    }

    // 1. Segera kosongkan slot parkir latar apabila baru saja dipesan oleh warga simulasi
    for (const [slotId] of st.parkedBySlot) {
      if (actorStore.isSlotReservedByCitizen(slotId)) {
        st.parkedBySlot.delete(slotId);
      }
    }
    for (let i = st.moving.length - 1; i >= 0; i--) {
      const m = st.moving[i];
      if (m.phase === 'arriving' && actorStore.isSlotReservedByCitizen(m.slot.id)) {
        st.moving.splice(i, 1);
      }
    }

    const curVisualMin = actorStore.visualTime;
    const wasResetBackwards = curVisualMin + 0.2 < st.lastVisualMin;
    if (wasResetBackwards) {
      for (const r of st.riders) r.person.dispose();
      st.riders.length = 0;
      st.moving.length = 0;
      st.parkedBySlot.clear();
      st.turnoverAccumMin = 0;
      st.riderAccumMin = 0;
      st.rng = createDisplayPrng(st.seed + 9001);
      const occReset = getTargetOccupancyFraction(curVisualMin);
      const factorReset = QUALITY_BACKGROUND_FACTOR[quality] * density;
      const minFreeFracReset = SITE_CONFIG.parking.minFreeFractionPerArea;
      (['canopy', 'openMotor', 'car'] as ParkingAreaKey[]).forEach((area) => {
        const list = st.slotPriority[area];
        const minFree = Math.ceil(list.length * minFreeFracReset);
        const maxAllowed = Math.max(0, list.length - minFree);
        const targetCount = Math.min(maxAllowed, Math.round(list.length * occReset * factorReset));
        let placed = 0;
        for (const slot of list) {
          if (placed >= targetCount) break;
          if (actorStore.isSlotReservedByCitizen(slot.id)) continue;
          st.parkedBySlot.set(slot.id, createVehicleSpec(slot, area, st.nextId++, st.rng));
          placed++;
        }
      });
      setRiderRenderList([]);
    }

    const dtVisualMin = Math.max(0, curVisualMin - st.lastVisualMin);
    st.lastVisualMin = curVisualMin;
    const dtSimSec = dtVisualMin * 60;

    const occ = getTargetOccupancyFraction(curVisualMin);
    const factor = QUALITY_BACKGROUND_FACTOR[quality] * density;
    const minFreeFrac = SITE_CONFIG.parking.minFreeFractionPerArea;
    const citizenStats = actorStore.getCitizenVehicleStats();
    const citizenByArea: Record<ParkingAreaKey, number> = {
      canopy: citizenStats.canopyMotor,
      openMotor: citizenStats.openMotor,
      car: citizenStats.car,
    };

    // 2. Pergerakan kendaraan latar yang sedang melaju di jalan & lorong (tanpa berhenti di tengah jalan)
    if (isPlaying && dtSimSec > 0) {
      const fenceZ = SITE_CONFIG.site.fenceZ;
      for (let i = st.moving.length - 1; i >= 0; i--) {
        const m = st.moving[i];
        const isRoad = m.z > fenceZ + 0.2;
        const speed = isRoad ? SITE_CONFIG.motion.roadSpeedMps : m.speedMps;
        let rem = speed * dtSimSec;

        while (m.waypoints.length > 0 && rem > 1e-4) {
          const tgt = m.waypoints[0];
          const dx = tgt[0] - m.x;
          const dz = tgt[1] - m.z;
          const d = Math.hypot(dx, dz);
          if (d <= rem) {
            m.x = tgt[0];
            m.z = tgt[1];
            if (d > 0.01) m.rotY = Math.atan2(dx, dz);
            rem -= d;
            m.waypoints.shift();
          } else {
            m.x += (dx / d) * rem;
            m.z += (dz / d) * rem;
            m.rotY = Math.atan2(dx, dz);
            rem = 0;
          }
        }

        if (m.waypoints.length === 0) {
          st.moving.splice(i, 1);
          if (m.phase === 'arriving' && !actorStore.isSlotReservedByCitizen(m.slot.id)) {
            st.parkedBySlot.set(m.slot.id, {
              id: m.id,
              slot: m.slot,
              area: m.area,
              variantIdx: m.variantIdx,
              colorHex: m.colorHex,
              scale: m.scale,
              yaw: m.slot.rotY + m.yawJitter,
              leanRad: m.leanRad,
              px: m.slot.x + m.xJitter,
              pz: m.slot.z + m.zJitter,
              hasHelmet: m.hasHelmet,
              helmetColorHex: m.helmetColorHex,
            });
          }
        }
      }

      // 3. Penyesuaian okupansi kurva waktu + perputaran alami (~8 kendaraan/jam)
      if (dtVisualMin > 0.8) {
        // Loncatan cepat (kecepatan maksimum): langsung sinkronkan tanpa membanjiri kendaraan jalan
        st.moving.length = 0;
      }

      const activeCounts: Record<ParkingAreaKey, number> = { canopy: 0, openMotor: 0, car: 0 };
      for (const v of st.parkedBySlot.values()) activeCounts[v.area]++;
      for (const m of st.moving) if (m.phase === 'arriving') activeCounts[m.area]++;

      (['canopy', 'openMotor', 'car'] as ParkingAreaKey[]).forEach((area) => {
        const list = st.slotPriority[area];
        const minFree = Math.ceil(list.length * minFreeFrac);
        const maxBgAllowed = Math.max(0, list.length - minFree - citizenByArea[area]);
        const target = Math.min(maxBgAllowed, Math.round(list.length * occ * factor));

        if (dtVisualMin > 0.8) {
          while (activeCounts[area] > target) {
            const victim = Array.from(st.parkedBySlot.values()).find((v) => v.area === area);
            if (!victim) break;
            st.parkedBySlot.delete(victim.slot.id);
            activeCounts[area]--;
          }
          for (const slot of list) {
            if (activeCounts[area] >= target) break;
            if (!st.parkedBySlot.has(slot.id) && !actorStore.isSlotReservedByCitizen(slot.id)) {
              st.parkedBySlot.set(slot.id, createVehicleSpec(slot, area, st.nextId++, st.rng));
              activeCounts[area]++;
            }
          }
        } else {
          // Keluar/masuk bertahap maksimal 2 per area agar aliran lalu lintas halus
          let diff = target - activeCounts[area];
          let steps = 0;
          while (diff > 0 && st.moving.length < 10 && steps < 2) {
            if (!spawnArrivingMovingVehicle(area, st)) break;
            diff--;
            steps++;
          }
          while (diff < 0 && st.moving.length < 10 && steps < 2) {
            if (!spawnDepartingMovingVehicle(area, st)) break;
            diff++;
            steps++;
          }
        }
      });

      // Pergantian alami pelan (~6-10 kendaraan/jam, rata-rata 8/jam -> tiap ~7.5 menit simulasi)
      st.turnoverAccumMin += dtVisualMin * (0.65 + occ * 0.6);
      if (st.turnoverAccumMin >= 7.5 && factor > 0.05 && st.moving.length < 8) {
        st.turnoverAccumMin = 0;
        const roll = st.rng();
        const area: ParkingAreaKey = roll < 0.38 ? 'canopy' : roll < 0.7 ? 'openMotor' : 'car';
        spawnDepartingMovingVehicle(area, st);
        spawnArrivingMovingVehicle(area, st);
      }

      // 4. Pengendara motor latar jam puncak (maks 15 orang, berjalan antara motor & pintu gedung)
      const peakWeight =
        curVisualMin >= 45 && curVisualMin <= 255
          ? Math.sin(((curVisualMin - 45) / 210) * Math.PI)
          : 0;
      const targetRiderCap = Math.min(15, Math.round(15 * peakWeight * factor));

      for (let i = st.riders.length - 1; i >= 0; i--) {
        const r = st.riders[i];
        let rem = SITE_CONFIG.motion.walkSpeedMps * dtSimSec;
        while (r.waypoints.length > 0 && rem > 1e-4) {
          const tgt = r.waypoints[0];
          const dx = tgt[0] - r.x;
          const dz = tgt[1] - r.z;
          const d = Math.hypot(dx, dz);
          if (d <= rem) {
            r.x = tgt[0];
            r.z = tgt[1];
            if (d > 0.01) r.rotY = Math.atan2(dx, dz);
            rem -= d;
            r.waypoints.shift();
          } else {
            r.x += (dx / d) * rem;
            r.z += (dz / d) * rem;
            r.rotY = Math.atan2(dx, dz);
            rem = 0;
          }
        }
        r.walkPhase += realDt * 7.2 * Math.min(3, Math.max(0.5, simSpeed));
        const gy = getGroundHeightAt(r.x, r.z);
        r.person.root.position.set(r.x, gy, r.z);
        r.person.root.rotation.y = r.rotY;
        r.person.update(realDt * Math.min(3, Math.max(0.5, simSpeed)));
        r.person.groundToFloor(0, false, true);

        if (r.waypoints.length === 0) {
          r.person.dispose();
          st.riders.splice(i, 1);
          setRiderRenderList([...st.riders]);
        }
      }

      st.riderAccumMin += dtVisualMin;
      if (st.riderAccumMin >= 1.2 && st.riders.length < targetRiderCap && dtVisualMin < 0.8) {
        st.riderAccumMin = 0;
        // Pilih motor yang sedang terparkir sebagai asal atau tujuan pejalan kaki ambien
        const motorParked: BgParkedVehicle[] = [];
        for (const v of st.parkedBySlot.values()) {
          if (v.slot.mode === 'motor') motorParked.push(v);
        }
        if (motorParked.length > 0) {
          const picked = motorParked[Math.floor(st.rng() * motorParked.length)];
          const isEntering = st.rng() < 0.5;
          const startNode = isEntering ? `park:${picked.slot.id}` : NAV_ANCHORS.EXIT_OUTER;
          const endNode = isEntering ? NAV_ANCHORS.ENTRANCE_OUTER : `park:${picked.slot.id}`;
          const path = findPath(startNode, endNode, 'walk');
          if (path.length >= 2) {
            const pId = 10000 + st.nextId++;
            const person = createPerson('citizen', pId) ?? createProceduralNeutralPerson('citizen', pId);
            person.playState('walk');
            const sp = path[0];
            const np = path[1];
            const gy = getGroundHeightAt(sp[0], sp[1]);
            person.root.position.set(sp[0], gy, sp[1]);
            person.root.rotation.y = Math.atan2(np[0] - sp[0], np[1] - sp[1]);
            const agent: AmbientRiderAgent = {
              id: pId,
              x: sp[0],
              z: sp[1],
              rotY: Math.atan2(np[0] - sp[0], np[1] - sp[1]),
              waypoints: path.slice(1),
              walkPhase: 0,
              person,
            };
            st.riders.push(agent);
            setRiderRenderList([...st.riders]);
          }
        }
      }
    }

    // 5. Perbarui seluruh InstancedMesh dengan pemisahan bayangan (<= 40m) dan siluet LOD (> 60m)
    const extY = SITE_CONFIG.interior.exteriorGroundY;
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;

    const mCount = pool.motorVariants.length;
    const cCount = pool.carVariants.length;

    const nearMotorCounts = new Int32Array(mCount);
    const midMotorCounts = new Int32Array(mCount);
    const nearCarCounts = new Int32Array(cCount);
    const midCarCounts = new Int32Array(cCount);
    let farMotorCount = 0;
    let farCarCount = 0;
    let helmetCount = 0;

    let bgTriTotal = 0;

    const pushInstance = (
      mode: 'motor' | 'car',
      variantIdx: number,
      x: number,
      z: number,
      yaw: number,
      leanRad: number,
      scaleVal: number,
      colorHex: string,
      hasHelmet: boolean,
      helmetColorHex: string,
    ) => {
      const dx = x - camX;
      const dy = extY - camY;
      const dz = z - camZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      _pos.set(x, extY, z);
      _euler.set(0, yaw, leanRad);
      _quat.setFromEuler(_euler);
      _scale.setScalar(scaleVal);
      _mat.compose(_pos, _quat, _scale);
      _color.set(colorHex);

      if (distSq > 3600) {
        // Jarak > 60 m -> kotak siluet LOD (100-250 tris) tanpa castShadow
        if (mode === 'motor') {
          const lodMesh = farMotorLodRef.current;
          if (lodMesh && farMotorCount < lodMesh.instanceMatrix.count) {
            lodMesh.setMatrixAt(farMotorCount, _mat);
            lodMesh.setColorAt(farMotorCount, _color);
            farMotorCount++;
            bgTriTotal += 96;
          }
        } else {
          const lodMesh = farCarLodRef.current;
          if (lodMesh && farCarCount < lodMesh.instanceMatrix.count) {
            lodMesh.setMatrixAt(farCarCount, _mat);
            lodMesh.setColorAt(farCarCount, _color);
            farCarCount++;
            bgTriTotal += 96;
          }
        }
        return;
      }

      const isNear = distSq <= 1600; // <= 40 m -> castShadow aktif
      if (mode === 'motor') {
        const idx = variantIdx % mCount;
        const paintMesh = isNear ? nearMotorPaintRefs.current[idx] : midMotorPaintRefs.current[idx];
        const darkMesh = isNear ? nearMotorDarkRefs.current[idx] : midMotorDarkRefs.current[idx];
        const bucketIdx = isNear ? nearMotorCounts[idx] : midMotorCounts[idx];
        if (paintMesh && darkMesh && bucketIdx < paintMesh.instanceMatrix.count) {
          paintMesh.setMatrixAt(bucketIdx, _mat);
          paintMesh.setColorAt(bucketIdx, _color);
          darkMesh.setMatrixAt(bucketIdx, _mat);
          if (isNear) nearMotorCounts[idx]++;
          else midMotorCounts[idx]++;
          bgTriTotal += pool.motorVariants[idx]?.triangleCount ?? 260;
        }
        if (hasHelmet && helmetRef.current && helmetCount < helmetRef.current.instanceMatrix.count) {
          // Tempatkan helm di atas jok/spion motor terparkir
          const sinY = Math.sin(yaw);
          const cosY = Math.cos(yaw);
          const hx = x + cosY * 0.02 - sinY * 0.12;
          const hz = z - sinY * 0.02 - cosY * 0.12;
          _pos.set(hx, extY + 0.78 * scaleVal, hz);
          _euler.set(0, yaw, leanRad * 0.6);
          _quat.setFromEuler(_euler);
          _scale.setScalar(scaleVal);
          _mat.compose(_pos, _quat, _scale);
          _color.set(helmetColorHex);
          helmetRef.current.setMatrixAt(helmetCount, _mat);
          helmetRef.current.setColorAt(helmetCount, _color);
          helmetCount++;
          bgTriTotal += 64;
        }
      } else {
        const idx = variantIdx % cCount;
        const paintMesh = isNear ? nearCarPaintRefs.current[idx] : midCarPaintRefs.current[idx];
        const darkMesh = isNear ? nearCarDarkRefs.current[idx] : midCarDarkRefs.current[idx];
        const bucketIdx = isNear ? nearCarCounts[idx] : midCarCounts[idx];
        if (paintMesh && darkMesh && bucketIdx < paintMesh.instanceMatrix.count) {
          paintMesh.setMatrixAt(bucketIdx, _mat);
          paintMesh.setColorAt(bucketIdx, _color);
          darkMesh.setMatrixAt(bucketIdx, _mat);
          if (isNear) nearCarCounts[idx]++;
          else midCarCounts[idx]++;
          bgTriTotal += pool.carVariants[idx]?.triangleCount ?? 300;
        }
      }
    };

    for (const v of st.parkedBySlot.values()) {
      pushInstance(
        v.slot.mode,
        v.variantIdx,
        v.px,
        v.pz,
        v.yaw,
        v.leanRad,
        v.scale,
        v.colorHex,
        v.hasHelmet,
        v.helmetColorHex,
      );
    }
    for (const m of st.moving) {
      pushInstance(
        m.mode,
        m.variantIdx,
        m.x,
        m.z,
        m.rotY,
        0,
        m.scale,
        m.colorHex,
        false,
        m.helmetColorHex,
      );
    }

    const flushInst = (inst: THREE.InstancedMesh | null, count: number, hasColor: boolean) => {
      if (!inst) return;
      inst.count = count;
      inst.instanceMatrix.needsUpdate = true;
      if (hasColor && inst.instanceColor) inst.instanceColor.needsUpdate = true;
    };

    for (let i = 0; i < mCount; i++) {
      flushInst(nearMotorPaintRefs.current[i] ?? null, nearMotorCounts[i], true);
      flushInst(nearMotorDarkRefs.current[i] ?? null, nearMotorCounts[i], false);
      flushInst(midMotorPaintRefs.current[i] ?? null, midMotorCounts[i], true);
      flushInst(midMotorDarkRefs.current[i] ?? null, midMotorCounts[i], false);
    }
    for (let i = 0; i < cCount; i++) {
      flushInst(nearCarPaintRefs.current[i] ?? null, nearCarCounts[i], true);
      flushInst(nearCarDarkRefs.current[i] ?? null, nearCarCounts[i], false);
      flushInst(midCarPaintRefs.current[i] ?? null, midCarCounts[i], true);
      flushInst(midCarDarkRefs.current[i] ?? null, midCarCounts[i], false);
    }
    flushInst(farMotorLodRef.current, farMotorCount, true);
    flushInst(farCarLodRef.current, farCarCount, true);
    flushInst(helmetRef.current, helmetCount, true);

    // 6. Emit statistik debug ter-throttle (~3x/detik)
    if (onDebugStats && clock.elapsedTime - st.lastDebugEmitSec >= 0.35) {
      st.lastDebugEmitSec = clock.elapsedTime;
      let bgCanopy = 0;
      let bgOpenMotor = 0;
      let bgCar = 0;
      for (const v of st.parkedBySlot.values()) {
        if (v.area === 'canopy') bgCanopy++;
        else if (v.area === 'openMotor') bgOpenMotor++;
        else bgCar++;
      }

      const canopyOcc = bgCanopy + citizenByArea.canopy;
      const openOcc = bgOpenMotor + citizenByArea.openMotor;
      const carOcc = bgCar + citizenByArea.car;

      onDebugStats({
        bgVehicleCount: st.parkedBySlot.size + st.moving.length,
        citizenVehicleCount: citizenStats.totalVehicles,
        ambientRiderCount: st.riders.length,
        bgTrianglesEstimate: bgTriTotal,
        fps: Math.round(st.fpsEma),
        areas: {
          canopy: {
            occupied: canopyOcc,
            free: Math.max(0, AREA_SLOTS.canopy.length - canopyOcc),
            total: AREA_SLOTS.canopy.length,
          },
          openMotor: {
            occupied: openOcc,
            free: Math.max(0, AREA_SLOTS.openMotor.length - openOcc),
            total: AREA_SLOTS.openMotor.length,
          },
          car: {
            occupied: carOcc,
            free: Math.max(0, AREA_SLOTS.car.length - carOcc),
            total: AREA_SLOTS.car.length,
          },
        },
      });
    }
  });

  const maxMotors = AREA_SLOTS.canopy.length + AREA_SLOTS.openMotor.length + 12;
  const maxCars = AREA_SLOTS.car.length + 12;

  const renderVariantPair = (
    v: VehicleVariantSpec,
    idx: number,
    maxCap: number,
    castShadow: boolean,
    paintRefs: MutableRefObject<Array<THREE.InstancedMesh | null>>,
    darkRefs: MutableRefObject<Array<THREE.InstancedMesh | null>>,
  ) => (
    <group key={`${v.id}-${castShadow ? 'near' : 'mid'}`}>
      <instancedMesh
        ref={(el) => {
          paintRefs.current[idx] = el;
          if (el) el.count = 0;
        }}
        args={[v.paintGeo, undefined, maxCap]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.36} metalness={0.28} />
      </instancedMesh>
      <instancedMesh
        ref={(el) => {
          darkRefs.current[idx] = el;
          if (el) el.count = 0;
        }}
        args={[v.darkGeo, undefined, maxCap]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
      >
        <meshStandardMaterial color="#111827" roughness={0.62} metalness={0.25} />
      </instancedMesh>
    </group>
  );

  return (
    <group>
      {/* Motor <= 40 m (castShadow aktif bila shadowsEnabled) */}
      {pool.motorVariants.map((v, idx) =>
        renderVariantPair(
          v,
          idx,
          maxMotors,
          shadowsEnabled,
          nearMotorPaintRefs,
          nearMotorDarkRefs,
        ),
      )}
      {/* Motor 40..60 m (tanpa castShadow) */}
      {pool.motorVariants.map((v, idx) =>
        renderVariantPair(v, idx, maxMotors, false, midMotorPaintRefs, midMotorDarkRefs),
      )}

      {/* Mobil <= 40 m (castShadow aktif bila shadowsEnabled) */}
      {pool.carVariants.map((v, idx) =>
        renderVariantPair(
          v,
          idx,
          maxCars,
          shadowsEnabled,
          nearCarPaintRefs,
          nearCarDarkRefs,
        ),
      )}
      {/* Mobil 40..60 m (tanpa castShadow) */}
      {pool.carVariants.map((v, idx) =>
        renderVariantPair(v, idx, maxCars, false, midCarPaintRefs, midCarDarkRefs),
      )}

      {/* Siluet LOD jarak jauh (> 60 m) */}
      <instancedMesh
        ref={(el) => {
          farMotorLodRef.current = el;
          if (el) el.count = 0;
        }}
        args={[pool.motorLodGeo, undefined, maxMotors]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.55} metalness={0.15} />
      </instancedMesh>
      <instancedMesh
        ref={(el) => {
          farCarLodRef.current = el;
          if (el) el.count = 0;
        }}
        args={[pool.carLodGeo, undefined, maxCars]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.5} metalness={0.2} />
      </instancedMesh>

      {/* Helm diletakkan di jok/spion sebagian motor terparkir */}
      <instancedMesh
        ref={(el) => {
          helmetRef.current = el;
          if (el) el.count = 0;
        }}
        args={[pool.helmetGeo, undefined, maxMotors]}
        frustumCulled={false}
      >
        <meshStandardMaterial roughness={0.32} metalness={0.15} />
      </instancedMesh>

      {/* Pengendara motor jam puncak (maks 15 pejalan kaki ambien, tidak ikut antrean) */}
      {riderRenderList.map((r) => (
        <primitive key={`amb-rider-${r.id}`} object={r.person.root} />
      ))}
    </group>
  );
}
