import type { SimOutputEvent } from '../sim';
import {
  MAX_COUNTERS_PER_ZONE,
  TICKET_MACHINE_POS,
  ZONE_WAITING_CHAIRS,
  getCounterServiceSpot,
  getQueueSlotPosition,
  type WaitingChairSpec,
} from './layout';
import {
  NAV_ANCHORS,
  findPath,
  getChairNodeId,
  getCounterNodeId,
  getQueueSlotNodeId,
  getZoneEntryNodeId,
  measurePathLength,
} from './navigation';
import { PARKING_SLOTS, SITE_CONFIG, type ParkingSlotSpec } from './siteConfig';

export type VehicleMode = 'motor' | 'car' | 'walk';

export type CitizenVisualState =
  | 'drivingToPark'
  | 'parking'
  | 'dismounting'
  | 'walkingToKiosk'
  | 'atKiosk'
  | 'walkingToQueue'
  | 'queuedStand'
  | 'sittingDown'
  | 'queuedSit'
  | 'standingUp'
  | 'waitingCounterClear'
  | 'goingToCounter'
  | 'serving'
  | 'counterClearing'
  | 'walkingToExitDoor'
  | 'boardingExit'
  | 'drivingToExit';

export interface CitizenActor {
  id: number;
  queueNumber: number;
  incompleteDoc: boolean;
  vehicleMode: VehicleMode;
  vehicleColorIndex: number;
  parkingSlot: ParkingSlotSpec | null;
  chair: WaitingChairSpec | null;
  arrivalEngineTime: number;
  x: number;
  z: number;
  rotY: number;
  waypoints: [number, number][];
  state: CitizenVisualState;
  stage: number;
  counterIndex: number | null;
  serviceStartSimTime: number;
  serviceDurationSim: number;
  arrivedAtCounterSimTime: number | null;
  stateTimerSimSec: number;
  speedFactor: number;
  walkPhase: number;
  isMoving: boolean;
  /** Akumulasi waktu tunggu (detik simulasi) sejauh ini di tampilan visual */
  waitSecondsVisual: number;
  /** Penanda setelah warga menyelesaikan kedatangan di kios nomor */
  hasClearedKiosk: boolean;
  /** Penanda jika event serviceStart untuk tahap berjalan sudah diterima saat masih berjalan ke zona */
  pendingCall: {
    stage: number;
    counterIndex: number;
    startTime: number;
    duration: number;
  } | null;
  pendingExitAfterService: boolean;
  pendingNextStageAfterClear: number | null;
  /** Target lanjutan setelah berdiri dari kursi (untuk masuk slot berdiri Z1 atau ke loket) */
  afterStandUpTarget:
    | { kind: 'counter'; stage: number; counterIndex: number }
    | { kind: 'standSlot'; stage: number; slotIdx: number }
    | null;
}

interface ScheduledRoadSpawn {
  spawnTimeV: number;
  event: Extract<SimOutputEvent, { type: 'arrival' }>;
  vehicleMode: VehicleMode;
  parkingSlot: ParkingSlotSpec | null;
  spawnPos: [number, number];
  initialRotY: number;
  drivePath: [number, number][];
  walkPath: [number, number][];
  speedFactor: number;
}

export interface CitizenHudSnapshot {
  id: number;
  queueNumber: number;
  vehicleMode: VehicleMode;
  stageLabel: string;
  waitMinutes: number;
  incompleteDoc: boolean;
  state: CitizenVisualState;
}

function deterministicHash(seed: number, id: number): number {
  let h = (seed * 374761393 + id * 668265263) >>> 0;
  h = ((h ^ (h >> 13)) * 1274126177) >>> 0;
  return (h ^ (h >> 16)) >>> 0;
}

/**
 * Pengelola state aktor 3D dan sinkronisasi waktu visual tV = tSim - D (D = 150 dtk simulasi).
 * Seluruh gerakan memakai graf navigasi A*, kecepatan fisik nyata, dan aturan kursi/loket.
 */
export class SceneActorStore {
  public actors = new Map<number, CitizenActor>();
  public stageStanders: [number[], number[], number[]] = [[], [], []];
  public stageSitters: [number[], number[], number[]] = [[], [], []];

  private reservedParking = new Map<string, number>();
  private reservedChairs = new Map<string, number>();
  private counterClearUntilV = new Map<string, number>();

  private scheduledSpawns: ScheduledRoadSpawn[] = [];
  private pendingEvents: SimOutputEvent[] = [];

  public runSeed = 1;
  public engineTime = 0;
  public visualTime = 0;
  public engineFinished = false;

  public visualCalledNumbers: [number, number, number] = [0, 0, 0];
  public visualQueueLengths: [number, number, number] = [0, 0, 0];
  public visualCounterOpen: boolean[][] = [
    Array(MAX_COUNTERS_PER_ZONE).fill(false),
    Array(MAX_COUNTERS_PER_ZONE).fill(false),
    Array(MAX_COUNTERS_PER_ZONE).fill(false),
  ];
  public visualCounterBusy: boolean[][] = [
    Array(MAX_COUNTERS_PER_ZONE).fill(false),
    Array(MAX_COUNTERS_PER_ZONE).fill(false),
    Array(MAX_COUNTERS_PER_ZONE).fill(false),
  ];
  public guardPos: { x: number; z: number } | null = null;

  private version = 0;
  private screenVersion = 0;

  public get actorListVersion(): number {
    return this.version;
  }

  public get visualScreenVersion(): number {
    return this.screenVersion;
  }

  public reset(seed = 1, initialCounters?: readonly number[]): void {
    this.actors.clear();
    this.stageStanders = [[], [], []];
    this.stageSitters = [[], [], []];
    this.reservedParking.clear();
    this.reservedChairs.clear();
    this.counterClearUntilV.clear();
    this.scheduledSpawns = [];
    this.pendingEvents = [];

    this.runSeed = seed;
    this.engineTime = 0;
    this.visualTime = 0;
    this.engineFinished = false;
    this.visualCalledNumbers = [0, 0, 0];
    this.visualQueueLengths = [0, 0, 0];

    for (let s = 0; s < 3; s++) {
      const openCount = initialCounters?.[s] ?? 0;
      for (let c = 0; c < MAX_COUNTERS_PER_ZONE; c++) {
        this.visualCounterOpen[s][c] = c < openCount;
        this.visualCounterBusy[s][c] = false;
      }
    }

    this.version++;
    this.screenVersion++;
  }

  public getVisualLagSeconds(): number {
    return Math.max(0, (this.engineTime - this.visualTime) * 60);
  }

  public isAllVisualFinished(): boolean {
    return (
      this.engineFinished &&
      this.scheduledSpawns.length === 0 &&
      this.pendingEvents.length === 0 &&
      this.actors.size === 0
    );
  }

  public isSlotReservedByCitizen(slotId: string): boolean {
    return this.reservedParking.has(slotId);
  }

  public getReservedSlotIds(): ReadonlySet<string> {
    return new Set(this.reservedParking.keys());
  }

  public getCitizenVehicleStats(): {
    totalVehicles: number;
    canopyMotor: number;
    openMotor: number;
    car: number;
  } {
    let totalVehicles = 0;
    let canopyMotor = 0;
    let openMotor = 0;
    let car = 0;
    for (const actor of this.actors.values()) {
      if (actor.vehicleMode === 'walk') continue;
      totalVehicles++;
      if (actor.parkingSlot) {
        if (actor.parkingSlot.mode === 'car') car++;
        else if (actor.parkingSlot.zone === 'canopy') canopyMotor++;
        else openMotor++;
      }
    }
    return { totalVehicles, canopyMotor, openMotor, car };
  }

  private reserveNearestParkingSlot(
    mode: 'motor' | 'car',
    citizenId: number,
  ): ParkingSlotSpec | null {
    const isTaken = (id: string) => this.reservedParking.has(id);

    // 1. Prioritaskan slot reguler sesuai moda kendaraan (terdekat ke tangga pintu masuk)
    const primaryPool = PARKING_SLOTS.filter(
      (slot) => slot.mode === mode && !slot.isOverflow && !isTaken(slot.id),
    );

    let pool: ParkingSlotSpec[] = primaryPool;

    // 2. Fallback bila area utama penuh: motor boleh memakai slot mobil kosong, mobil memakai cadangan tepi
    if (pool.length === 0) {
      if (mode === 'car') {
        pool = PARKING_SLOTS.filter(
          (slot) => slot.mode === 'car' && slot.isOverflow && !isTaken(slot.id),
        );
      } else {
        pool = PARKING_SLOTS.filter((slot) => !isTaken(slot.id));
      }
    }

    if (pool.length === 0) return null;

    let best = pool[0];
    let bestScore = Infinity;
    for (const c of pool) {
      const distToEntrance = Math.hypot(c.x - -4.8, c.z - 16.0);
      if (distToEntrance < bestScore) {
        bestScore = distToEntrance;
        best = c;
      }
    }
    this.reservedParking.set(best.id, citizenId);
    return best;
  }

  private releaseParkingSlot(actor: CitizenActor): void {
    if (actor.parkingSlot) {
      const holder = this.reservedParking.get(actor.parkingSlot.id);
      if (holder === actor.id) {
        this.reservedParking.delete(actor.parkingSlot.id);
      }
    }
  }

  private reserveNearestChair(stage: number, citizenId: number): WaitingChairSpec | null {
    const chairs = ZONE_WAITING_CHAIRS[stage] ?? [];
    for (const ch of chairs) {
      if (!this.reservedChairs.has(ch.id)) {
        this.reservedChairs.set(ch.id, citizenId);
        return ch;
      }
    }
    return null;
  }

  private releaseChair(actor: CitizenActor): void {
    if (actor.chair) {
      const holder = this.reservedChairs.get(actor.chair.id);
      if (holder === actor.id) {
        this.reservedChairs.delete(actor.chair.id);
      }
      actor.chair = null;
    }
  }

  private syncQueueLengths(): void {
    for (let s = 0; s < 3; s++) {
      this.visualQueueLengths[s] = this.stageStanders[s].length + this.stageSitters[s].length;
    }
  }

  private computeVehicleTravelInfo(
    vehicleMode: VehicleMode,
    slot: ParkingSlotSpec | null,
    citizenId: number,
  ): {
    spawnPos: [number, number];
    initialRotY: number;
    drivePath: [number, number][];
    walkPath: [number, number][];
    nominalTravelSec: number;
  } {
    const motion = SITE_CONFIG.motion;
    const fromWest = citizenId % 2 === 0;

    if (vehicleMode === 'walk' || !slot) {
      const spawnNode = fromWest ? NAV_ANCHORS.WALK_ROAD_WEST : NAV_ANCHORS.WALK_ROAD_EAST;
      const walkPath = findPath(spawnNode, NAV_ANCHORS.KIOSK_FRONT, 'walk');
      const spawnPt = walkPath[0] ?? (fromWest ? [-32, SITE_CONFIG.site.fenceZ + 1.2] : [32, SITE_CONFIG.site.fenceZ + 1.2]);
      const dist = measurePathLength(walkPath);
      const nominalTravelSec = dist / motion.walkSpeedMps;
      return {
        spawnPos: [spawnPt[0], spawnPt[1]],
        initialRotY: fromWest ? Math.PI / 2 : -Math.PI / 2,
        drivePath: [],
        walkPath: walkPath.slice(1),
        nominalTravelSec,
      };
    }

    const roadStart = fromWest ? NAV_ANCHORS.ROAD_WEST_IN : NAV_ANCHORS.ROAD_EAST_IN;
    const slotNode = `park:${slot.id}`;
    const drivePath = findPath(roadStart, slotNode, 'vehicle');
    const walkPath = findPath(slotNode, NAV_ANCHORS.KIOSK_FRONT, 'walk');

    const spawnPt = drivePath[0] ?? (fromWest ? [-52, 38.6] : [52, 43.4]);
    const roadThresholdZ = SITE_CONFIG.site.fenceZ + 0.2;
    // Pisahkan estimasi waktu jalan raya (z > fenceZ) vs halaman parkir (z <= fenceZ)
    let roadDist = 0;
    let lotDist = 0;
    for (let i = 1; i < drivePath.length; i++) {
      const segLen = Math.hypot(
        drivePath[i][0] - drivePath[i - 1][0],
        drivePath[i][1] - drivePath[i - 1][1],
      );
      if (drivePath[i - 1][1] > roadThresholdZ || drivePath[i][1] > roadThresholdZ) {
        roadDist += segLen;
      } else {
        lotDist += segLen;
      }
    }
    const lotSpeed = vehicleMode === 'motor' ? motion.motorSpeedMps : motion.carSpeedMps;
    const walkDist = measurePathLength(walkPath);
    const nominalTravelSec =
      roadDist / motion.roadSpeedMps +
      lotDist / lotSpeed +
      motion.parkManeuverSeconds +
      motion.mountDismountSeconds +
      walkDist / motion.walkSpeedMps;

    return {
      spawnPos: [spawnPt[0], spawnPt[1]],
      initialRotY: fromWest ? Math.PI / 2 : -Math.PI / 2,
      drivePath: drivePath.slice(1),
      walkPath: walkPath.slice(1),
      nominalTravelSec,
    };
  }

  /**
   * Menerima event langsung dari Simulation (berjalan pada tSim).
   * - Kedatangan bukan awal dijadwalkan untuk muncul lebih awal di jalan raya.
   * - Event lain ditahan di buffer hingga tV >= ev.time.
   */
  public handleSimEvent(event: SimOutputEvent, _simSpeed?: number): void {
    this.engineTime = Math.max(this.engineTime, event.time);

    if (event.type === 'arrival') {
      if (event.isInitial) {
        this.pendingEvents.push(event);
        return;
      }

      const h = deterministicHash(this.runSeed, event.citizenId);
      const mod = h % 100;
      const vehicleMode: VehicleMode = mod < 70 ? 'motor' : mod < 95 ? 'car' : 'walk';

      const slot =
        vehicleMode === 'walk'
          ? null
          : this.reserveNearestParkingSlot(vehicleMode, event.citizenId);

      // Jika parkir sangat penuh (jarang), fallback jalan kaki
      const effectiveMode: VehicleMode =
        vehicleMode !== 'walk' && !slot ? 'walk' : vehicleMode;

      const info = this.computeVehicleTravelInfo(effectiveMode, slot, event.citizenId);
      const naturalJitter = 0.9 + ((h >> 8) % 21) * 0.01; // 0.90 .. 1.10
      const desiredTimeV = event.time;
      const idealDurationMin = (info.nominalTravelSec * naturalJitter) / 60;
      const spawnTimeV = Math.max(this.visualTime, desiredTimeV - idealDurationMin);
      const actualAvailSec = Math.max(4, (desiredTimeV - spawnTimeV) * 60);
      const rawFactor = info.nominalTravelSec / actualAvailSec;
      const speedFactor = Math.min(1.3, Math.max(0.7, rawFactor));

      this.scheduledSpawns.push({
        spawnTimeV,
        event,
        vehicleMode: effectiveMode,
        parkingSlot: slot,
        spawnPos: info.spawnPos,
        initialRotY: info.initialRotY,
        drivePath: info.drivePath,
        walkPath: info.walkPath,
        speedFactor,
      });

      this.pendingEvents.push(event);
      return;
    }

    this.pendingEvents.push(event);
  }

  private spawnRoadCitizen(item: ScheduledRoadSpawn): void {
    const ev = item.event;
    if (this.actors.has(ev.citizenId)) return;

    const isWalk = item.vehicleMode === 'walk';
    const actor: CitizenActor = {
      id: ev.citizenId,
      queueNumber: ev.queueNumber,
      incompleteDoc: ev.incompleteDoc,
      vehicleMode: item.vehicleMode,
      vehicleColorIndex: deterministicHash(this.runSeed + 7, ev.citizenId) % 6,
      parkingSlot: item.parkingSlot,
      chair: null,
      arrivalEngineTime: ev.time,
      x: item.spawnPos[0],
      z: item.spawnPos[1],
      rotY: item.initialRotY,
      waypoints: isWalk ? [...item.walkPath] : [...item.drivePath],
      state: isWalk ? 'walkingToKiosk' : 'drivingToPark',
      stage: 0,
      counterIndex: null,
      serviceStartSimTime: 0,
      serviceDurationSim: 0,
      arrivedAtCounterSimTime: null,
      stateTimerSimSec: 0,
      speedFactor: item.speedFactor,
      walkPhase: (ev.citizenId * 1.37) % (Math.PI * 2),
      isMoving: true,
      waitSecondsVisual: 0,
      hasClearedKiosk: false,
      pendingCall: null,
      pendingExitAfterService: false,
      pendingNextStageAfterClear: null,
      afterStandUpTarget: null,
    };

    this.actors.set(actor.id, actor);
    this.version++;
  }

  private enterStageWaiting(actor: CitizenActor, stage: number): void {
    actor.stage = stage;
    actor.counterIndex = null;
    actor.arrivedAtCounterSimTime = null;
    this.releaseChair(actor);

    // Jika event serviceStart untuk tahap ini sudah datang lebih awal, langsung layani!
    if (actor.pendingCall && actor.pendingCall.stage === stage) {
      const call = actor.pendingCall;
      actor.pendingCall = null;
      this.dispatchToCounter(actor, call.stage, call.counterIndex, call.startTime, call.duration);
      return;
    }

    const standers = this.stageStanders[stage];
    const sitters = this.stageSitters[stage];
    const maxStand = stage === 0 ? 4 : 0;

    if (standers.length < maxStand) {
      const slotIdx = standers.length;
      standers.push(actor.id);
      actor.state = 'walkingToQueue';
      actor.waypoints = findPath([actor.x, actor.z], getQueueSlotNodeId(stage, slotIdx), 'walk');
      actor.isMoving = actor.waypoints.length > 0;
    } else {
      const chair = this.reserveNearestChair(stage, actor.id);
      if (chair) {
        actor.chair = chair;
        sitters.push(actor.id);
        actor.state = 'walkingToQueue';
        actor.waypoints = findPath([actor.x, actor.z], getChairNodeId(chair.id), 'walk');
        actor.isMoving = actor.waypoints.length > 0;
      } else {
        // Semua 16 kursi penuh -> berdiri di jalur antrean
        const slotIdx = standers.length;
        standers.push(actor.id);
        actor.state = 'walkingToQueue';
        const targetPos = getQueueSlotPosition(stage, slotIdx);
        actor.waypoints =
          slotIdx < 12
            ? findPath([actor.x, actor.z], getQueueSlotNodeId(stage, slotIdx), 'walk')
            : [
                ...findPath([actor.x, actor.z], getZoneEntryNodeId(stage), 'walk'),
                targetPos,
              ];
        actor.isMoving = actor.waypoints.length > 0;
      }
    }

    this.syncQueueLengths();
    this.screenVersion++;
  }

  private removeFromStageWaiting(stage: number, citizenId: number): boolean {
    const standers = this.stageStanders[stage];
    const sitters = this.stageSitters[stage];

    const sIdx = standers.indexOf(citizenId);
    if (sIdx !== -1) {
      standers.splice(sIdx, 1);

      // Majukan warga berdiri di belakangnya
      for (let i = sIdx; i < standers.length; i++) {
        const follower = this.actors.get(standers[i]);
        if (follower && (follower.state === 'queuedStand' || follower.state === 'walkingToQueue')) {
          follower.waypoints = findPath(
            [follower.x, follower.z],
            i < 12 ? getQueueSlotNodeId(stage, i) : getQueueSlotPosition(stage, i),
            'walk',
          );
          follower.state = 'walkingToQueue';
          follower.isMoving = follower.waypoints.length > 0;
        }
      }

      // Di Tahap 1, jika slot berdiri < 4 dan ada warga duduk, warga duduk terdepan berdiri & masuk antrean
      if (stage === 0 && standers.length < 4 && sitters.length > 0) {
        const promotedId = sitters.shift()!;
        const promoted = this.actors.get(promotedId);
        if (promoted) {
          this.releaseChair(promoted);
          const nextSlotIdx = standers.length;
          standers.push(promotedId);
          if (promoted.state === 'queuedSit' || promoted.state === 'sittingDown') {
            promoted.state = 'standingUp';
            promoted.stateTimerSimSec = SITE_CONFIG.motion.sitStandSeconds;
            promoted.isMoving = false;
            promoted.afterStandUpTarget = {
              kind: 'standSlot',
              stage: 0,
              slotIdx: nextSlotIdx,
            };
          } else {
            promoted.state = 'walkingToQueue';
            promoted.waypoints = findPath(
              [promoted.x, promoted.z],
              getQueueSlotNodeId(0, nextSlotIdx),
              'walk',
            );
            promoted.isMoving = promoted.waypoints.length > 0;
          }
        }
      }

      this.syncQueueLengths();
      this.screenVersion++;
      return true;
    }

    const sitIdx = sitters.indexOf(citizenId);
    if (sitIdx !== -1) {
      sitters.splice(sitIdx, 1);
      const actor = this.actors.get(citizenId);
      if (actor) this.releaseChair(actor);
      this.syncQueueLengths();
      this.screenVersion++;
      return true;
    }

    return false;
  }

  private dispatchToCounter(
    actor: CitizenActor,
    stage: number,
    counterIndex: number,
    startTime: number,
    duration: number,
  ): void {
    actor.stage = stage;
    actor.counterIndex = counterIndex;
    actor.serviceStartSimTime = startTime;
    actor.serviceDurationSim = duration;
    actor.arrivedAtCounterSimTime = null;

    this.visualCalledNumbers[stage] = actor.queueNumber;
    this.screenVersion++;

    const counterKey = `${stage}-${counterIndex}`;
    const clearUntil = this.counterClearUntilV.get(counterKey) ?? 0;

    if (actor.state === 'queuedSit' || actor.state === 'sittingDown') {
      actor.state = 'standingUp';
      actor.stateTimerSimSec = SITE_CONFIG.motion.sitStandSeconds;
      actor.isMoving = false;
      actor.afterStandUpTarget = { kind: 'counter', stage, counterIndex };
      return;
    }

    if (this.visualTime < clearUntil) {
      actor.state = 'waitingCounterClear';
      actor.isMoving = false;
      return;
    }

    this.startWalkToCounter(actor, stage, counterIndex);
  }

  private startWalkToCounter(actor: CitizenActor, stage: number, counterIndex: number): void {
    actor.state = 'goingToCounter';
    actor.waypoints = findPath(
      [actor.x, actor.z],
      getCounterNodeId(stage, counterIndex),
      'walk',
    );
    actor.isMoving = actor.waypoints.length > 0;
    if (actor.waypoints.length === 0) {
      actor.state = 'serving';
      actor.rotY = Math.PI;
      actor.arrivedAtCounterSimTime = this.visualTime;
      this.visualCounterBusy[stage][counterIndex] = true;
    }
  }

  private startExitJourney(actor: CitizenActor): void {
    this.releaseChair(actor);
    actor.counterIndex = null;
    actor.arrivedAtCounterSimTime = null;
    actor.state = 'walkingToExitDoor';
    actor.pendingExitAfterService = false;

    if (actor.vehicleMode === 'walk' || !actor.parkingSlot) {
      const roadOut =
        actor.id % 2 === 0 ? NAV_ANCHORS.WALK_ROAD_WEST : NAV_ANCHORS.WALK_ROAD_EAST;
      // Dari keluar gedung (8.5, 10.35) -> plaza -> gerbang keluar -> trotoar
      actor.waypoints = findPath([actor.x, actor.z], NAV_ANCHORS.EXIT_GATE_OUT, 'walk');
      actor.waypoints.push(...findPath(NAV_ANCHORS.EXIT_GATE_OUT, roadOut, 'walk').slice(1));
    } else {
      actor.waypoints = findPath(
        [actor.x, actor.z],
        `park:${actor.parkingSlot.id}`,
        'walk',
      );
    }
    actor.isMoving = actor.waypoints.length > 0;
  }

  private executeVisualEvent(
    event: SimOutputEvent,
    onCallDing?: (stage: number, counterIndex: number, queueNumber: number) => void,
  ): void {
    switch (event.type) {
      case 'arrival': {
        if (event.isInitial) {
          const standers = this.stageStanders[0];
          let initX = 0;
          let initZ = 0;
          let initRotY = Math.PI;
          let initState: CitizenVisualState = 'queuedStand';
          let chair: WaitingChairSpec | null = null;

          if (standers.length < 4) {
            const slotPos = getQueueSlotPosition(0, standers.length);
            initX = slotPos[0];
            initZ = slotPos[1];
            standers.push(event.citizenId);
          } else {
            chair = this.reserveNearestChair(0, event.citizenId);
            if (chair) {
              initX = chair.x;
              initZ = chair.z;
              initRotY = chair.rotY;
              initState = 'queuedSit';
              this.stageSitters[0].push(event.citizenId);
            } else {
              const slotPos = getQueueSlotPosition(0, standers.length);
              initX = slotPos[0];
              initZ = slotPos[1];
              standers.push(event.citizenId);
            }
          }

          const actor: CitizenActor = {
            id: event.citizenId,
            queueNumber: event.queueNumber,
            incompleteDoc: event.incompleteDoc,
            vehicleMode: 'walk',
            vehicleColorIndex: 0,
            parkingSlot: null,
            chair,
            arrivalEngineTime: event.time,
            x: initX,
            z: initZ,
            rotY: initRotY,
            waypoints: [],
            state: initState,
            stage: 0,
            counterIndex: null,
            serviceStartSimTime: 0,
            serviceDurationSim: 0,
            arrivedAtCounterSimTime: null,
            stateTimerSimSec: 0,
            speedFactor: 1,
            walkPhase: (event.citizenId * 1.37) % (Math.PI * 2),
            isMoving: false,
            waitSecondsVisual: 0,
            hasClearedKiosk: true,
            pendingCall: null,
            pendingExitAfterService: false,
            pendingNextStageAfterClear: null,
            afterStandUpTarget: null,
          };
          this.actors.set(actor.id, actor);
          this.syncQueueLengths();
          this.version++;
          this.screenVersion++;
        } else {
          // Pastikan bila warga jalan raya belum muncul (mis. di 60x), langsung spawn & selesaikan kios
          const actor = this.actors.get(event.citizenId);
          if (actor) {
            actor.hasClearedKiosk = true;
            // Jika sudah dekat kios atau masih berjalan jauh pada kecepatan tinggi, dorong ke antrean saat selesai kios
            if (actor.state === 'walkingToKiosk' && actor.waypoints.length <= 2) {
              // biarkan menyelesaikan beberapa meter ke kios lalu masuk
            }
          }
        }
        break;
      }

      case 'serviceStart': {
        const actor = this.actors.get(event.citizenId);
        if (!actor) break;

        onCallDing?.(event.stage, event.counterIndex, actor.queueNumber);

        // Bila warga masih di jalan/parkiran atau belum melewati kios pada Tahap 1,
        // tempatkan di depan kios agar tidak berjalan kaki dari luar kendaraan menuju loket
        if (
          actor.state === 'drivingToPark' ||
          actor.state === 'parking' ||
          actor.state === 'dismounting'
        ) {
          actor.hasClearedKiosk = true;
          actor.x = TICKET_MACHINE_POS[0];
          actor.z = TICKET_MACHINE_POS[1] + 0.72;
        } else if (!actor.hasClearedKiosk && event.stage === 0) {
          actor.hasClearedKiosk = true;
        }

        const wasQueued = this.removeFromStageWaiting(event.stage, event.citizenId);
        if (!wasQueued && actor.state === 'walkingToQueue') {
          this.releaseChair(actor);
        }

        this.dispatchToCounter(
          actor,
          event.stage,
          event.counterIndex,
          event.time,
          event.serviceDuration,
        );
        break;
      }

      case 'serviceEnd': {
        const actor = this.actors.get(event.citizenId);
        if (!actor) break;

        const cIdx = event.counterIndex;
        const counterKey = `${event.stage}-${cIdx}`;
        this.visualCounterBusy[event.stage][cIdx] = false;
        this.counterClearUntilV.set(
          counterKey,
          this.visualTime + SITE_CONFIG.motion.counterClearSeconds / 60,
        );

        // Jika warga belum sampai ke loket saat layanan selesai, langsung putar balik ke tahap berikutnya (tanpa jeda loket)
        const reachedCounter = actor.state === 'serving' || actor.arrivedAtCounterSimTime !== null;
        if (!reachedCounter) {
          actor.counterIndex = null;
          actor.afterStandUpTarget = null;
          this.releaseChair(actor);
          if (event.stage < 2) {
            this.enterStageWaiting(actor, event.stage + 1);
          } else if (actor.pendingExitAfterService) {
            this.startExitJourney(actor);
          }
          break;
        }

        // Sudah berada di loket -> jeda bersihkan loket 2 detik sebelum melangkah ke tahap berikutnya
        actor.counterIndex = null;
        actor.state = 'counterClearing';
        actor.stateTimerSimSec = SITE_CONFIG.motion.counterClearSeconds;
        actor.isMoving = false;
        actor.pendingNextStageAfterClear = event.stage < 2 ? event.stage + 1 : null;
        break;
      }

      case 'exit': {
        const actor = this.actors.get(event.citizenId);
        if (!actor) break;
        if (actor.state === 'counterClearing') {
          actor.pendingExitAfterService = true;
          actor.pendingNextStageAfterClear = null;
        } else {
          this.startExitJourney(actor);
        }
        break;
      }

      case 'counterOpened': {
        const cIdx = event.counterId - 1;
        if (this.visualCounterOpen[event.stage] && cIdx >= 0 && cIdx < MAX_COUNTERS_PER_ZONE) {
          this.visualCounterOpen[event.stage][cIdx] = true;
          this.screenVersion++;
        }
        break;
      }

      case 'counterClosed': {
        const cIdx = event.counterId - 1;
        if (this.visualCounterOpen[event.stage] && cIdx >= 0 && cIdx < MAX_COUNTERS_PER_ZONE) {
          this.visualCounterOpen[event.stage][cIdx] = false;
          this.visualCounterBusy[event.stage][cIdx] = false;
          this.screenVersion++;
        }
        break;
      }
    }
  }

  private advanceWaypointList(actor: CitizenActor, maxStepMeters: number): boolean {
    let remaining = maxStepMeters;
    while (actor.waypoints.length > 0 && remaining > 1e-5) {
      const target = actor.waypoints[0];
      const dx = target[0] - actor.x;
      const dz = target[1] - actor.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= remaining) {
        actor.x = target[0];
        actor.z = target[1];
        if (dist > 0.01) {
          actor.rotY = Math.atan2(dx, dz);
        }
        remaining -= dist;
        actor.waypoints.shift();
      } else {
        actor.x += (dx / dist) * remaining;
        actor.z += (dz / dist) * remaining;
        actor.rotY = Math.atan2(dx, dz);
        remaining = 0;
      }
    }
    return actor.waypoints.length === 0;
  }

  /**
   * Memajukan jam visual tV serta menggerakkan seluruh aktor & event buffer.
   */
  public stepVisualSimulation(
    dtSimMinutes: number,
    realDeltaSec: number,
    simSpeed: number,
    onCallDing?: (stage: number, counterIndex: number, queueNumber: number) => void,
  ): boolean {
    const delayMin = SITE_CONFIG.motion.travelDelaySeconds / 60;
    const targetVisualTime = this.engineFinished
      ? this.engineTime
      : Math.max(0, this.engineTime - delayMin);

    if (dtSimMinutes > 0) {
      this.visualTime = Math.min(targetVisualTime, this.visualTime + dtSimMinutes);
    } else if (!this.engineFinished) {
      this.visualTime = Math.max(this.visualTime, targetVisualTime);
    }

    // Jika mode fast-forward / selesai mesin, pastikan visualTime mengikuti dtSimMinutes sampai mengejar engineTime
    if (this.engineFinished && this.visualTime < this.engineTime) {
      this.visualTime = Math.min(this.engineTime, this.visualTime + Math.max(dtSimMinutes, 0.01));
    }

    // 1. Spawn warga yang waktunya tiba di jalan raya (visualTime >= spawnTimeV)
    if (this.scheduledSpawns.length > 0) {
      const remainingSpawns: ScheduledRoadSpawn[] = [];
      for (const item of this.scheduledSpawns) {
        if (item.spawnTimeV <= this.visualTime) {
          this.spawnRoadCitizen(item);
        } else {
          remainingSpawns.push(item);
        }
      }
      this.scheduledSpawns = remainingSpawns;
    }

    // 2. Jalankan event buffer yang sudah mencapai waktu visual tV
    while (this.pendingEvents.length > 0 && this.pendingEvents[0].time <= this.visualTime) {
      const ev = this.pendingEvents.shift()!;
      this.executeVisualEvent(ev, onCallDing);
    }

    // 3. Gerakkan seluruh aktor aktif memakai detik simulasi (dtSimSec = dtSimMinutes * 60)
    const dtSimSec = Math.max(0, dtSimMinutes * 60);
    const motion = SITE_CONFIG.motion;
    const realDt = Math.min(realDeltaSec, 0.1);
    const animRate = Math.min(3, Math.max(0.5, simSpeed));

    let removedAny = false;

    for (const [id, actor] of this.actors) {
      // Akumulasi waktu tunggu saat menunggu di antrean/kursi
      if (
        actor.state === 'queuedStand' ||
        actor.state === 'sittingDown' ||
        actor.state === 'queuedSit' ||
        actor.state === 'standingUp' ||
        actor.state === 'waitingCounterClear'
      ) {
        actor.waitSecondsVisual += dtSimSec;
      }

      if (dtSimSec <= 0) continue;

      switch (actor.state) {
        case 'drivingToPark': {
          const isOnRoad = actor.z > SITE_CONFIG.site.fenceZ + 0.2;
          const baseSpeed = isOnRoad
            ? motion.roadSpeedMps
            : actor.vehicleMode === 'motor'
              ? motion.motorSpeedMps
              : motion.carSpeedMps;
          const stepMeters = baseSpeed * actor.speedFactor * dtSimSec;
          const arrived = this.advanceWaypointList(actor, stepMeters);
          actor.isMoving = !arrived;
          if (arrived) {
            actor.state = 'parking';
            actor.stateTimerSimSec = motion.parkManeuverSeconds;
            if (actor.parkingSlot) actor.rotY = actor.parkingSlot.rotY;
          }
          break;
        }

        case 'parking': {
          actor.isMoving = false;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            actor.state = 'dismounting';
            actor.stateTimerSimSec = motion.mountDismountSeconds;
          }
          break;
        }

        case 'dismounting': {
          actor.isMoving = false;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            actor.state = 'walkingToKiosk';
            const fromNode = actor.parkingSlot ? `park:${actor.parkingSlot.id}` : NAV_ANCHORS.WALK_ENTRY_PLAZA;
            actor.waypoints = findPath(fromNode, NAV_ANCHORS.KIOSK_FRONT, 'walk').slice(1);
            actor.isMoving = actor.waypoints.length > 0;
          }
          break;
        }

        case 'walkingToKiosk': {
          const stepMeters = motion.walkSpeedMps * actor.speedFactor * dtSimSec;
          const arrived = this.advanceWaypointList(actor, stepMeters);
          actor.walkPhase += realDt * 7.2 * animRate;
          actor.isMoving = !arrived;
          if (arrived) {
            actor.state = 'atKiosk';
            actor.stateTimerSimSec = motion.kioskDwellSeconds;
            actor.rotY = Math.PI; // Menghadap layar kios (-Z)
          }
          break;
        }

        case 'atKiosk': {
          actor.isMoving = false;
          actor.rotY = Math.PI;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            actor.hasClearedKiosk = true;
            this.enterStageWaiting(actor, 0);
          }
          break;
        }

        case 'walkingToQueue': {
          const stepMeters = motion.walkSpeedMps * dtSimSec;
          const arrived = this.advanceWaypointList(actor, stepMeters);
          actor.walkPhase += realDt * 7.2 * animRate;
          actor.isMoving = !arrived;
          if (arrived) {
            if (actor.chair) {
              actor.state = 'sittingDown';
              actor.stateTimerSimSec = motion.sitStandSeconds;
              actor.rotY = actor.chair.rotY;
            } else {
              actor.state = 'queuedStand';
              actor.rotY = Math.PI;
            }
          }
          break;
        }

        case 'sittingDown': {
          actor.isMoving = false;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            actor.state = 'queuedSit';
          }
          break;
        }

        case 'standingUp': {
          actor.isMoving = false;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            const target = actor.afterStandUpTarget;
            actor.afterStandUpTarget = null;
            if (target?.kind === 'counter') {
              const key = `${target.stage}-${target.counterIndex}`;
              const clearUntil = this.counterClearUntilV.get(key) ?? 0;
              if (this.visualTime < clearUntil) {
                actor.state = 'waitingCounterClear';
              } else {
                this.startWalkToCounter(actor, target.stage, target.counterIndex);
              }
            } else if (target?.kind === 'standSlot') {
              actor.state = 'walkingToQueue';
              actor.waypoints = findPath(
                [actor.x, actor.z],
                getQueueSlotNodeId(target.stage, target.slotIdx),
                'walk',
              );
              actor.isMoving = actor.waypoints.length > 0;
            } else {
              actor.state = 'queuedStand';
            }
          }
          break;
        }

        case 'waitingCounterClear': {
          actor.isMoving = false;
          if (actor.counterIndex !== null) {
            const key = `${actor.stage}-${actor.counterIndex}`;
            const clearUntil = this.counterClearUntilV.get(key) ?? 0;
            if (this.visualTime >= clearUntil) {
              this.startWalkToCounter(actor, actor.stage, actor.counterIndex);
            }
          }
          break;
        }

        case 'goingToCounter': {
          const stepMeters = motion.walkSpeedMps * dtSimSec;
          const arrived = this.advanceWaypointList(actor, stepMeters);
          actor.walkPhase += realDt * 7.2 * animRate;
          actor.isMoving = !arrived;
          if (arrived) {
            actor.state = 'serving';
            actor.rotY = Math.PI;
            actor.arrivedAtCounterSimTime = this.visualTime;
            if (actor.counterIndex !== null) {
              this.visualCounterBusy[actor.stage][actor.counterIndex] = true;
            }
          }
          break;
        }

        case 'serving': {
          actor.isMoving = false;
          actor.rotY = Math.PI;
          break;
        }

        case 'counterClearing': {
          actor.isMoving = false;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            const nextStage = actor.pendingNextStageAfterClear;
            actor.pendingNextStageAfterClear = null;
            if (nextStage !== null) {
              this.enterStageWaiting(actor, nextStage);
            } else if (actor.pendingExitAfterService) {
              this.startExitJourney(actor);
            } else {
              // Menunggu event exit bila belum tiba
              actor.state = 'queuedStand';
            }
          }
          break;
        }

        case 'walkingToExitDoor': {
          const stepMeters = motion.walkSpeedMps * dtSimSec;
          const arrived = this.advanceWaypointList(actor, stepMeters);
          actor.walkPhase += realDt * 7.2 * animRate;
          actor.isMoving = !arrived;
          if (arrived) {
            if (actor.vehicleMode === 'walk' || !actor.parkingSlot) {
              this.releaseParkingSlot(actor);
              this.actors.delete(id);
              removedAny = true;
            } else {
              actor.state = 'boardingExit';
              actor.stateTimerSimSec = motion.mountDismountSeconds;
              actor.rotY = actor.parkingSlot.rotY;
            }
          }
          break;
        }

        case 'boardingExit': {
          actor.isMoving = false;
          actor.stateTimerSimSec -= dtSimSec;
          if (actor.stateTimerSimSec <= 0) {
            actor.state = 'drivingToExit';
            const fromNode = actor.parkingSlot
              ? `park:${actor.parkingSlot.id}`
              : NAV_ANCHORS.EXIT_GATE_IN;
            const outRoad =
              actor.id % 2 === 0 ? NAV_ANCHORS.ROAD_EAST_OUT : NAV_ANCHORS.ROAD_WEST_OUT;
            actor.waypoints = findPath(fromNode, outRoad, 'vehicle').slice(1);
            actor.isMoving = actor.waypoints.length > 0;
          }
          break;
        }

        case 'drivingToExit': {
          const isOnRoad = actor.z > SITE_CONFIG.site.fenceZ + 0.2;
          const baseSpeed = isOnRoad
            ? motion.roadSpeedMps
            : actor.vehicleMode === 'motor'
              ? motion.motorSpeedMps
              : motion.carSpeedMps;
          const stepMeters = baseSpeed * dtSimSec;
          const arrived = this.advanceWaypointList(actor, stepMeters);
          actor.isMoving = !arrived;
          if (arrived) {
            this.releaseParkingSlot(actor);
            this.actors.delete(id);
            removedAny = true;
          }
          break;
        }

        case 'queuedStand':
        case 'queuedSit':
          actor.isMoving = false;
          break;
      }
    }

    if (removedAny) {
      this.version++;
    }
    return removedAny;
  }

  /**
   * Mempercepat sisa visualisasi hingga tuntas (misal saat mode regresi kecepatan maksimum).
   */
  public drainFastForward(): void {
    const stepMin = 0.05;
    let guard = 0;
    while (!this.isAllVisualFinished() && guard < 20000) {
      this.stepVisualSimulation(stepMin, 0.05, 60);
      guard++;
    }
  }

  public getCitizenHudSnapshot(citizenId: number): CitizenHudSnapshot | null {
    const actor = this.actors.get(citizenId);
    if (!actor) return null;

    let stageLabel = 'Area Parkir';
    if (actor.state === 'walkingToKiosk' || actor.state === 'atKiosk') {
      stageLabel = 'Kios Pengambil Nomor';
    } else if (actor.state === 'walkingToExitDoor' || actor.state === 'boardingExit' || actor.state === 'drivingToExit') {
      stageLabel = 'Menuju Gerbang Keluar';
    } else if (actor.state === 'serving' && actor.counterIndex !== null) {
      stageLabel = `Tahap ${actor.stage + 1} · Loket T${actor.stage + 1}-0${actor.counterIndex + 1}`;
    } else if (actor.stage === 0) {
      stageLabel = 'Tahap 1 · Pemeriksaan Berkas';
    } else if (actor.stage === 1) {
      stageLabel = 'Tahap 2 · Penetapan & Pajak';
    } else if (actor.stage === 2) {
      stageLabel = 'Tahap 3 · Pengesahan STNK';
    }

    return {
      id: actor.id,
      queueNumber: actor.queueNumber,
      vehicleMode: actor.vehicleMode,
      stageLabel,
      waitMinutes: actor.waitSecondsVisual / 60,
      incompleteDoc: actor.incompleteDoc,
      state: actor.state,
    };
  }
}
