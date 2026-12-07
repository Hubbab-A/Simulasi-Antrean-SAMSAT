import { SIM_CONFIG } from './config';
import { evaluatePass } from './evaluation';
import { EventPriorityQueue } from './priorityQueue';
import { createRandomStreams, sampleExponential, sampleLogNormal, samplePoisson } from './rng';
import type {
  LiveSimStats,
  QueueTimeSeriesPoint,
  ReplicationResult,
  ResolvedSimulationConfig,
  SimEventListener,
  SimEventType,
  SimOutputEvent,
} from './types';

interface Citizen {
  id: number;
  queueNumber: number;
  arrivalTime: number;
  isInitial: boolean;
  incompleteDoc: boolean;
  /** Durasi layanan yang sudah di-pre-generate per tahap */
  serviceDurations: number[];
  stageEnqueueTimes: number[];
  stageWaitTimes: number[];
  exitTime: number | null;
}

interface CounterState {
  id: number;
  stage: number;
  isDynamic: boolean;
  isOpen: boolean;
  isBusy: boolean;
  pendingClose: boolean;
  currentCitizen: Citizen | null;
  serviceStartTime: number;
  totalBusyTime: number;
  peakBusyTime: number;
}

interface StageState {
  index: number;
  queue: Citizen[];
  counters: CounterState[];
  activeCounterCount: number;
  lastCounterChangeTime: number;
  activeCounterIntegral: number;
  peakActiveCounterIntegral: number;
  maxQueueLength: number;
}

type InternalEventKind = 'ARRIVAL' | 'SERVICE_END' | 'DYNAMIC_CHECK' | 'CLOSE_DOOR';

interface InternalEvent {
  id: number;
  time: number;
  kind: InternalEventKind;
  citizen?: Citizen;
  stage?: number;
  counterId?: number;
}

function computePercentile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = p * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sortedAsc[lo] * (1 - frac) + sortedAsc[hi] * frac;
}

export class Simulation {
  public readonly config: ResolvedSimulationConfig;
  public readonly seed: number;

  private fel = new EventPriorityQueue<InternalEvent>();
  private nextEventId = 1;
  private currentTime = 0;

  private stages: StageState[] = [];
  private listeners = new Map<SimEventType, Set<SimEventListener>>();
  private anyListeners = new Set<SimEventListener>();

  private initialCount = 0;
  private arrivedAfterOpenCount = 0;
  private totalEnteredCount = 0;
  private exitedCitizens: Citizen[] = [];
  private lastExitTime = 0;

  private doorClosed = false;
  private remainingAtClose = 0;

  private queueTimeSeries: QueueTimeSeriesPoint[] = [];
  private nextSampleTime = 0;
  private maxTotalQueueLength = 0;
  private peakQueueTime = 0;
  private lastCalledNumberPerStage: number[] = [];
  private stageWaitSum: number[] = [];
  private stageServedCount: number[] = [];
  private initialized = false;

  constructor(config: ResolvedSimulationConfig, seed: number, initialListener?: SimEventListener) {
    this.config = config;
    this.seed = seed;
    if (initialListener) {
      this.anyListeners.add(initialListener);
    }
    this.setup();
  }

  public get now(): number {
    return this.currentTime;
  }

  public on<K extends SimEventType>(
    type: K,
    listener: SimEventListener<Extract<SimOutputEvent, { type: K }>>,
  ): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    const wrapped = listener as SimEventListener;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }

  public onAny(listener: SimEventListener): () => void {
    this.anyListeners.add(listener);
    return () => {
      this.anyListeners.delete(listener);
    };
  }

  private emit(event: SimOutputEvent): void {
    const typedSet = this.listeners.get(event.type);
    if (typedSet) {
      for (const listener of typedSet) {
        listener(event);
      }
    }
    for (const listener of this.anyListeners) {
      listener(event);
    }
  }

  private schedule(kind: InternalEventKind, time: number, extra?: Omit<InternalEvent, 'id' | 'time' | 'kind'>): void {
    this.fel.push({
      id: this.nextEventId++,
      time,
      kind,
      ...extra,
    });
  }

  private setup(): void {
    const streams = createRandomStreams(this.seed);
    const { numStages, countersPerStage, dynamicCounter } = this.config;

    // Inisialisasi setiap tahap dan loketnya
    this.stages = [];
    this.lastCalledNumberPerStage = new Array(numStages).fill(0);
    this.stageWaitSum = new Array(numStages).fill(0);
    this.stageServedCount = new Array(numStages).fill(0);
    for (let s = 0; s < numStages; s++) {
      const baseCount = countersPerStage[s];
      const counters: CounterState[] = [];
      for (let c = 0; c < baseCount; c++) {
        counters.push({
          id: c + 1,
          stage: s,
          isDynamic: false,
          isOpen: true,
          isBusy: false,
          pendingClose: false,
          currentCitizen: null,
          serviceStartTime: 0,
          totalBusyTime: 0,
          peakBusyTime: 0,
        });
      }

      if (dynamicCounter && dynamicCounter.stageIndex === s) {
        counters.push({
          id: baseCount + 1,
          stage: s,
          isDynamic: true,
          isOpen: false,
          isBusy: false,
          pendingClose: false,
          currentCitizen: null,
          serviceStartTime: 0,
          totalBusyTime: 0,
          peakBusyTime: 0,
        });
      }

      this.stages.push({
        index: s,
        queue: [],
        counters,
        activeCounterCount: baseCount,
        lastCounterChangeTime: 0,
        activeCounterIntegral: 0,
        peakActiveCounterIntegral: 0,
        maxQueueLength: 0,
      });
    }

    // Helper pre-generate atribut warga agar CRN konsisten antar skenario
    const generateCitizenAttributes = (): { incompleteDoc: boolean; serviceDurations: number[] } => {
      const incompleteDoc =
        this.config.incompleteDocProbability > 0
          ? streams.completeness() < this.config.incompleteDocProbability
          : false;

      const serviceDurations: number[] = [];
      for (let s = 0; s < numStages; s++) {
        const mean = this.config.stageMeanServiceMinutes[s] * this.config.serviceFactor;
        const baseDur =
          this.config.serviceDistribution === 'exponential'
            ? sampleExponential(streams.service, 1 / mean)
            : sampleLogNormal(streams.service, mean, this.config.serviceCV);
        serviceDurations.push(baseDur);
      }

      // Selalu tarik aliran layanan untuk durasi tambahan berkas tidak lengkap
      // sehingga urutan penarikan angka acak tetap selaras untuk CRN.
      const extraMean = this.config.incompleteDocExtraMeanMinutes * this.config.serviceFactor;
      const extraDur =
        extraMean > 0 && this.config.incompleteDocProbability > 0
          ? this.config.serviceDistribution === 'exponential'
            ? sampleExponential(streams.service, 1 / extraMean)
            : sampleLogNormal(streams.service, extraMean, this.config.serviceCV)
          : 0;

      if (incompleteDoc) {
        serviceDurations[0] += extraDur;
      }

      return { incompleteDoc, serviceDurations };
    };

    // (d) Kondisi awal N0 pada pukul 08.00 (t = 0)
    const n0 =
      this.config.initialQueueMean > 0
        ? samplePoisson(streams.initialQueue, this.config.initialQueueMean)
        : 0;

    let nextCitizenId = 1;
    this.initialCount = n0;

    const initialCitizens: Citizen[] = [];
    for (let i = 0; i < n0; i++) {
      const attrs = generateCitizenAttributes();
      initialCitizens.push({
        id: nextCitizenId,
        queueNumber: nextCitizenId,
        arrivalTime: 0,
        isInitial: true,
        incompleteDoc: attrs.incompleteDoc,
        serviceDurations: attrs.serviceDurations,
        stageEnqueueTimes: new Array(numStages).fill(0),
        stageWaitTimes: new Array(numStages).fill(0),
        exitTime: null,
      });
      nextCitizenId++;
    }

    // (a) Kedatangan proses Poisson tak homogen dengan thinning
    const arrivalCutoff = this.config.closingTime ?? this.config.horizonTime;
    const scaledRates = this.config.hourlyArrivalRates.map((r) => r * this.config.arrivalFactor);
    const effectiveMaxRatePerHour = Math.max(this.config.maxArrivalRatePerHour, ...scaledRates);
    const maxRatePerMinute = effectiveMaxRatePerHour / 60;

    let tCandidate = 0;
    while (true) {
      tCandidate += sampleExponential(streams.arrivals, maxRatePerMinute);
      if (tCandidate >= arrivalCutoff) break;

      const uThin = streams.arrivals();
      // Selalu pre-generate atribut per kandidat kedatangan (aturan CRN)
      const attrs = generateCitizenAttributes();

      const hourIdx = Math.min(
        Math.floor(tCandidate / 60),
        this.config.hourlyArrivalRates.length - 1,
      );
      const acceptProb =
        (this.config.hourlyArrivalRates[hourIdx] * this.config.arrivalFactor) /
        effectiveMaxRatePerHour;

      if (uThin < acceptProb) {
        this.arrivedAfterOpenCount++;
        const citizen: Citizen = {
          id: nextCitizenId,
          queueNumber: nextCitizenId,
          arrivalTime: tCandidate,
          isInitial: false,
          incompleteDoc: attrs.incompleteDoc,
          serviceDurations: attrs.serviceDurations,
          stageEnqueueTimes: new Array(numStages).fill(0),
          stageWaitTimes: new Array(numStages).fill(0),
          exitTime: null,
        };
        nextCitizenId++;
        this.schedule('ARRIVAL', tCandidate, { citizen });
      }
    }

    // Jadwalkan tutup pintu ambil nomor bila ada
    if (this.config.closingTime !== null) {
      this.schedule('CLOSE_DOOR', this.config.closingTime);
    }

    // Jadwalkan pemeriksaan loket dinamis (Skenario C) tiap 1 menit pada [0, 180]
    if (dynamicCounter) {
      const { checkIntervalMinutes, activeStartMinute, activeEndMinute } = dynamicCounter;
      for (
        let m = activeStartMinute + checkIntervalMinutes;
        m <= activeEndMinute;
        m += checkIntervalMinutes
      ) {
        this.schedule('DYNAMIC_CHECK', m);
      }
    }

    // Proses kedatangan awal N0 pada t = 0
    for (const citizen of initialCitizens) {
      this.handleArrival(citizen, 0);
    }

    // Cek aturan dinamis awal pada t = 0
    if (dynamicCounter && dynamicCounter.activeStartMinute === 0) {
      this.handleDynamicCheck(0);
    }

    // Catat titik awal t = 0 pada time series
    if (this.config.recordTimeSeries) {
      this.queueTimeSeries.push({
        time: 0,
        queues: this.stages.map((s) => s.queue.length),
      });
      this.nextSampleTime = this.config.timeSeriesIntervalMinutes;
    }

    this.initialized = true;
  }

  private updateActiveCounterArea(stage: StageState, time: number): void {
    const dt = time - stage.lastCounterChangeTime;
    if (dt > 0) {
      stage.activeCounterIntegral += stage.activeCounterCount * dt;
      const peakStart = SIM_CONFIG.peakWindowMinutes.start;
      const peakEnd = SIM_CONFIG.peakWindowMinutes.end;
      const overlapStart = Math.max(peakStart, stage.lastCounterChangeTime);
      const overlapEnd = Math.min(peakEnd, time);
      if (overlapEnd > overlapStart) {
        stage.peakActiveCounterIntegral += stage.activeCounterCount * (overlapEnd - overlapStart);
      }
      stage.lastCounterChangeTime = time;
    }
  }

  private findFreeCounter(stage: StageState): CounterState | undefined {
    for (const counter of stage.counters) {
      if (counter.isOpen && !counter.isBusy && !counter.pendingClose) {
        return counter;
      }
    }
    return undefined;
  }

  private startService(stage: StageState, counter: CounterState, citizen: Citizen, time: number): void {
    const waitTime = time - citizen.stageEnqueueTimes[stage.index];
    citizen.stageWaitTimes[stage.index] = waitTime;

    counter.isBusy = true;
    counter.currentCitizen = citizen;
    counter.serviceStartTime = time;
    this.lastCalledNumberPerStage[stage.index] = citizen.queueNumber;
    this.stageWaitSum[stage.index] += waitTime;
    this.stageServedCount[stage.index] += 1;

    const duration = citizen.serviceDurations[stage.index];

    this.emit({
      type: 'serviceStart',
      time,
      citizenId: citizen.id,
      stage: stage.index,
      counterId: counter.id,
      counterIndex: counter.id - 1,
      waitTime,
      serviceDuration: duration,
    });

    this.schedule('SERVICE_END', time + duration, {
      stage: stage.index,
      counterId: counter.id,
    });
  }

  private updatePeakQueue(time: number): void {
    let totalQueue = 0;
    for (const s of this.stages) {
      totalQueue += s.queue.length;
    }
    if (totalQueue > this.maxTotalQueueLength) {
      this.maxTotalQueueLength = totalQueue;
      this.peakQueueTime = time;
    }
  }

  private enqueueAtStage(stageIndex: number, citizen: Citizen, time: number): void {
    const stage = this.stages[stageIndex];
    citizen.stageEnqueueTimes[stageIndex] = time;

    const freeCounter = this.findFreeCounter(stage);
    if (freeCounter) {
      this.startService(stage, freeCounter, citizen, time);
    } else {
      stage.queue.push(citizen);
      if (stage.queue.length > stage.maxQueueLength) {
        stage.maxQueueLength = stage.queue.length;
      }
      this.updatePeakQueue(time);
    }
  }

  private handleArrival(citizen: Citizen, time: number): void {
    this.totalEnteredCount++;
    this.emit({
      type: 'arrival',
      time,
      citizenId: citizen.id,
      stage: 0,
      queueNumber: citizen.queueNumber,
      incompleteDoc: citizen.incompleteDoc,
      isInitial: citizen.isInitial,
    });
    this.enqueueAtStage(0, citizen, time);
  }

  private closeDynamicCounter(stage: StageState, counter: CounterState, time: number): void {
    if (!counter.isOpen) return;
    this.updateActiveCounterArea(stage, time);
    counter.isOpen = false;
    counter.pendingClose = false;
    stage.activeCounterCount--;
    this.emit({
      type: 'counterClosed',
      time,
      stage: stage.index,
      counterId: counter.id,
      activeCount: stage.activeCounterCount,
    });
  }

  private openDynamicCounter(stage: StageState, counter: CounterState, time: number): void {
    if (counter.isOpen) return;
    this.updateActiveCounterArea(stage, time);
    counter.isOpen = true;
    counter.pendingClose = false;
    stage.activeCounterCount++;
    this.emit({
      type: 'counterOpened',
      time,
      stage: stage.index,
      counterId: counter.id,
      activeCount: stage.activeCounterCount,
    });

    // Jika antrean tidak kosong, segera panggil warga terdepan
    if (stage.queue.length > 0 && !counter.isBusy) {
      const nextCitizen = stage.queue.shift()!;
      this.startService(stage, counter, nextCitizen, time);
    }
  }

  private handleServiceEnd(stageIndex: number, counterId: number, time: number): void {
    const stage = this.stages[stageIndex];
    const counter = stage.counters[counterId - 1];
    const finishedCitizen = counter.currentCitizen;
    if (!finishedCitizen) return;

    const serviceDuration = time - counter.serviceStartTime;
    counter.totalBusyTime += serviceDuration;

    const peakStart = SIM_CONFIG.peakWindowMinutes.start;
    const peakEnd = SIM_CONFIG.peakWindowMinutes.end;
    const peakOverlapStart = Math.max(peakStart, counter.serviceStartTime);
    const peakOverlapEnd = Math.min(peakEnd, time);
    if (peakOverlapEnd > peakOverlapStart) {
      counter.peakBusyTime += peakOverlapEnd - peakOverlapStart;
    }

    counter.isBusy = false;
    counter.currentCitizen = null;

    this.emit({
      type: 'serviceEnd',
      time,
      citizenId: finishedCitizen.id,
      stage: stageIndex,
      counterId: counter.id,
      counterIndex: counter.id - 1,
      serviceDuration,
    });

    // Jika loket dinamis dijadwalkan tutup setelah selesai melayani warga ini, tutup sekarang
    if (counter.isDynamic && counter.pendingClose) {
      this.closeDynamicCounter(stage, counter, time);
    } else if (stage.queue.length > 0) {
      const nextCitizen = stage.queue.shift()!;
      this.startService(stage, counter, nextCitizen, time);
    }

    // Warga yang selesai langsung masuk antrean tahap berikutnya (atau keluar setelah tahap terakhir)
    if (stageIndex + 1 < this.config.numStages) {
      this.enqueueAtStage(stageIndex + 1, finishedCitizen, time);
    } else {
      finishedCitizen.exitTime = time;
      if (time > this.lastExitTime) {
        this.lastExitTime = time;
      }
      this.exitedCitizens.push(finishedCitizen);

      const totalWaitTime = finishedCitizen.stageWaitTimes.reduce((acc, w) => acc + w, 0);
      const totalTimeInSystem = time - finishedCitizen.arrivalTime;

      this.emit({
        type: 'exit',
        time,
        citizenId: finishedCitizen.id,
        totalWaitTime,
        totalTimeInSystem,
      });
    }
  }

  private handleDynamicCheck(time: number): void {
    const rule = this.config.dynamicCounter;
    if (!rule) return;

    const stage = this.stages[rule.stageIndex];
    const dynCounter = stage.counters.find((c) => c.isDynamic);
    if (!dynCounter) return;

    // Di akhir jendela aktif (menit 180), loket tambahan tidak lagi menerima warga baru
    if (time >= rule.activeEndMinute) {
      if (dynCounter.isOpen) {
        if (!dynCounter.isBusy) {
          this.closeDynamicCounter(stage, dynCounter, time);
        } else {
          dynCounter.pendingClose = true;
        }
      }
      return;
    }

    const qLen = stage.queue.length;
    if (qLen >= rule.openQueueThreshold) {
      if (!dynCounter.isOpen) {
        this.openDynamicCounter(stage, dynCounter, time);
      } else if (dynCounter.pendingClose) {
        // Batalkan rencana penutupan jika antrean kembali >= 8 saat masih dalam jendela aktif
        dynCounter.pendingClose = false;
      }
    } else if (qLen <= rule.closeQueueThreshold) {
      if (dynCounter.isOpen) {
        if (!dynCounter.isBusy) {
          this.closeDynamicCounter(stage, dynCounter, time);
        } else {
          dynCounter.pendingClose = true;
        }
      }
    }
  }

  private handleCloseDoor(): void {
    this.doorClosed = true;
    this.remainingAtClose = this.totalEnteredCount - this.exitedCitizens.length;
  }

  private flushSamplesBefore(limitTime: number): void {
    if (!this.config.recordTimeSeries) return;
    const interval = this.config.timeSeriesIntervalMinutes;
    while (this.nextSampleTime < limitTime) {
      this.queueTimeSeries.push({
        time: this.nextSampleTime,
        queues: this.stages.map((s) => s.queue.length),
      });
      this.nextSampleTime += interval;
    }
  }

  private flushSamplesThrough(endTime: number): void {
    if (!this.config.recordTimeSeries) return;
    const interval = this.config.timeSeriesIntervalMinutes;
    while (this.nextSampleTime <= endTime) {
      this.queueTimeSeries.push({
        time: this.nextSampleTime,
        queues: this.stages.map((s) => s.queue.length),
      });
      this.nextSampleTime += interval;
    }
  }

  /**
   * Memproses seluruh kejadian pada Future Event List dengan waktu <= tSim.
   */
  public advanceTo(tSim: number): void {
    if (!this.initialized) return;

    while (!this.fel.isEmpty()) {
      const next = this.fel.peek()!;
      if (next.time > tSim) break;
      this.fel.pop();

      this.flushSamplesBefore(next.time);
      this.currentTime = next.time;

      switch (next.kind) {
        case 'ARRIVAL':
          if (next.citizen) {
            this.handleArrival(next.citizen, next.time);
          }
          break;
        case 'SERVICE_END':
          if (next.stage !== undefined && next.counterId !== undefined) {
            this.handleServiceEnd(next.stage, next.counterId, next.time);
          }
          break;
        case 'DYNAMIC_CHECK':
          this.handleDynamicCheck(next.time);
          break;
        case 'CLOSE_DOOR':
          this.handleCloseDoor();
          break;
      }
    }

    if (this.fel.isEmpty() && this.doorClosed && !this.config.stopAtHorizon && this.config.closingTime !== null) {
      const simEnd = Math.max(this.config.closingTime, this.lastExitTime, this.currentTime);
      this.flushSamplesThrough(Math.floor(simEnd));
      this.currentTime = simEnd;
    } else if (tSim > this.currentTime) {
      this.flushSamplesThrough(Math.floor(tSim));
      this.currentTime = tSim;
    } else {
      this.flushSamplesThrough(Math.floor(this.currentTime));
    }
  }

  /**
   * Menjalankan seluruh sisa kejadian di Future Event List hingga selesai (mode cepat).
   */
  public runToEnd(): ReplicationResult {
    while (!this.fel.isEmpty()) {
      const next = this.fel.pop()!;
      this.flushSamplesBefore(next.time);
      this.currentTime = next.time;

      switch (next.kind) {
        case 'ARRIVAL':
          if (next.citizen) {
            this.handleArrival(next.citizen, next.time);
          }
          break;
        case 'SERVICE_END':
          if (next.stage !== undefined && next.counterId !== undefined) {
            this.handleServiceEnd(next.stage, next.counterId, next.time);
          }
          break;
        case 'DYNAMIC_CHECK':
          this.handleDynamicCheck(next.time);
          break;
        case 'CLOSE_DOOR':
          this.handleCloseDoor();
          break;
      }
    }

    const closing = this.config.closingTime ?? this.config.horizonTime;
    const simEnd = Math.max(closing, this.lastExitTime, this.currentTime);
    this.flushSamplesThrough(Math.floor(simEnd));
    this.currentTime = simEnd;

    return this.getResult();
  }

  public getStatsSnapshot(): {
    time: number;
    initialCount: number;
    arrivedAfterOpenCount: number;
    totalEnteredCount: number;
    exitedCount: number;
    inSystemCount: number;
    queueLengths: number[];
  } {
    return {
      time: this.currentTime,
      initialCount: this.initialCount,
      arrivedAfterOpenCount: this.arrivedAfterOpenCount,
      totalEnteredCount: this.totalEnteredCount,
      exitedCount: this.exitedCitizens.length,
      inSystemCount: this.totalEnteredCount - this.exitedCitizens.length,
      queueLengths: this.stages.map((s) => s.queue.length),
    };
  }

  /**
   * Accessor read-only untuk lapisan visualisasi 3D dan dasbor tanpa memengaruhi hasil simulasi.
   */
  public getLiveStats(): LiveSimStats {
    const evalTime = this.currentTime;
    const peakStart = SIM_CONFIG.peakWindowMinutes.start;
    const peakWindowLimit = SIM_CONFIG.peakWindowMinutes.end;
    const peakEnd = Math.min(evalTime, peakWindowLimit);

    const utilizationDailyPerStage = this.stages.map((s) => {
      const totalCapacityIntegral =
        s.activeCounterIntegral +
        s.activeCounterCount * Math.max(0, evalTime - s.lastCounterChangeTime);

      let totalBusy = 0;
      for (const counter of s.counters) {
        totalBusy += counter.totalBusyTime;
        if (counter.isBusy) {
          totalBusy += Math.max(0, evalTime - counter.serviceStartTime);
        }
      }

      return totalCapacityIntegral > 0 ? totalBusy / totalCapacityIntegral : 0;
    });

    const utilizationPeakPerStage = this.stages.map((s) => {
      const overlapStart = Math.max(peakStart, s.lastCounterChangeTime);
      const peakCapacityIntegral =
        s.peakActiveCounterIntegral +
        (peakEnd > overlapStart ? s.activeCounterCount * (peakEnd - overlapStart) : 0);

      let peakBusy = 0;
      for (const counter of s.counters) {
        peakBusy += counter.peakBusyTime;
        if (counter.isBusy) {
          const busyStart = Math.max(peakStart, counter.serviceStartTime);
          if (peakEnd > busyStart) {
            peakBusy += peakEnd - busyStart;
          }
        }
      }

      return peakCapacityIntegral > 0 ? peakBusy / peakCapacityIntegral : 0;
    });

    let liveBottleneckStage: number | null = null;
    if (evalTime >= 30 && utilizationPeakPerStage.length > 0) {
      let maxIdx = 0;
      let maxUtil = -Infinity;
      for (let i = 0; i < utilizationPeakPerStage.length; i++) {
        if (utilizationPeakPerStage[i] > maxUtil) {
          maxUtil = utilizationPeakPerStage[i];
          maxIdx = i;
        }
      }
      liveBottleneckStage = maxIdx + 1;
    }

    const exitedCount = this.exitedCitizens.length;
    const waitTimes: number[] = new Array(exitedCount);
    let totalWaitSum = 0;
    let withinThresholdCount = 0;

    for (let i = 0; i < exitedCount; i++) {
      const w = this.exitedCitizens[i].stageWaitTimes.reduce((acc, v) => acc + v, 0);
      waitTimes[i] = w;
      totalWaitSum += w;
      if (w <= this.config.waitTimeThresholdMinutes) {
        withinThresholdCount++;
      }
    }

    const sortedWaits = [...waitTimes].sort((a, b) => a - b);
    const avgTotalWaitTimeSoFar = exitedCount > 0 ? totalWaitSum / exitedCount : 0;
    const p90TotalWaitTimeSoFar = computePercentile(sortedWaits, 0.9);
    const pctWaitWithin20MinSoFar =
      exitedCount > 0 ? (withinThresholdCount / exitedCount) * 100 : 100;

    const avgWaitPerStage = this.stages.map((_, i) =>
      this.stageServedCount[i] > 0 ? this.stageWaitSum[i] / this.stageServedCount[i] : 0,
    );

    const isFinished = this.fel.isEmpty();
    const closingRef = this.config.closingTime ?? this.config.horizonTime;
    const isPeakWindow = evalTime >= peakStart && evalTime <= peakWindowLimit;

    let operationalStatus: LiveSimStats['operationalStatus'];
    if (isFinished) {
      operationalStatus = 'Selesai';
    } else if (this.doorClosed && evalTime > closingRef) {
      operationalStatus = 'Lembur';
    } else if (this.doorClosed) {
      operationalStatus = 'Pintu antrean ditutup';
    } else if (isPeakWindow) {
      operationalStatus = 'Jam puncak';
    } else {
      operationalStatus = 'Buka';
    }

    return {
      time: evalTime,
      isFinished,
      isPeakWindow,
      peakWindowFrozen: evalTime >= peakWindowLimit,
      doorClosed: this.doorClosed,
      operationalStatus,
      queueLengths: this.stages.map((s) => s.queue.length),
      activeCountersPerStage: this.stages.map((s) => s.activeCounterCount),
      busyCountersPerStage: this.stages.map(
        (s) => s.counters.filter((c) => c.isBusy).length,
      ),
      counterOpenStates: this.stages.map((s) => s.counters.map((c) => c.isOpen)),
      counterBusyStates: this.stages.map((s) => s.counters.map((c) => c.isBusy)),
      lastCalledNumbers: [...this.lastCalledNumberPerStage],
      utilizationDailyPerStage,
      utilizationPeakPerStage,
      avgWaitPerStage,
      liveBottleneckStage,
      throughput: exitedCount,
      inSystemCount: this.totalEnteredCount - exitedCount,
      totalEnteredCount: this.totalEnteredCount,
      avgTotalWaitTimeSoFar,
      p90TotalWaitTimeSoFar,
      pctWaitWithin20MinSoFar,
      peakQueueTimeSoFar: this.peakQueueTime,
      queueTimeSeriesSoFar: this.queueTimeSeries.map((pt) => ({
        time: pt.time,
        queues: [...pt.queues],
      })),
    };
  }

  public getResult(): ReplicationResult {
    const evalEnd =
      this.config.closingTime !== null && this.doorClosed
        ? Math.max(this.config.closingTime, this.lastExitTime, this.currentTime)
        : Math.max(this.currentTime, this.lastExitTime);

    const exitedCount = this.exitedCitizens.length;
    const waitTimes: number[] = new Array(exitedCount);
    let totalWaitSum = 0;
    let totalSystemSum = 0;
    let withinThresholdCount = 0;

    for (let i = 0; i < exitedCount; i++) {
      const c = this.exitedCitizens[i];
      const w = c.stageWaitTimes.reduce((acc, v) => acc + v, 0);
      waitTimes[i] = w;
      totalWaitSum += w;
      totalSystemSum += (c.exitTime ?? evalEnd) - c.arrivalTime;
      if (w <= this.config.waitTimeThresholdMinutes) {
        withinThresholdCount++;
      }
    }

    const sortedWaits = [...waitTimes].sort((a, b) => a - b);
    const avgTotalWaitTime = exitedCount > 0 ? totalWaitSum / exitedCount : 0;
    const p90TotalWaitTime = computePercentile(sortedWaits, 0.9);
    const avgTimeInSystem = exitedCount > 0 ? totalSystemSum / exitedCount : 0;
    const pctWaitWithin20Min = exitedCount > 0 ? (withinThresholdCount / exitedCount) * 100 : 100;

    const maxQueueLengthPerStage = this.stages.map((s) => s.maxQueueLength);

    const utilizationPerStage = this.stages.map((s) => {
      const totalCapacityIntegral =
        s.activeCounterIntegral + s.activeCounterCount * Math.max(0, evalEnd - s.lastCounterChangeTime);

      let totalBusy = 0;
      for (const counter of s.counters) {
        totalBusy += counter.totalBusyTime;
        if (counter.isBusy) {
          totalBusy += Math.max(0, evalEnd - counter.serviceStartTime);
        }
      }

      return totalCapacityIntegral > 0 ? totalBusy / totalCapacityIntegral : 0;
    });

    const peakStart = SIM_CONFIG.peakWindowMinutes.start;
    const peakEnd = Math.min(evalEnd, SIM_CONFIG.peakWindowMinutes.end);
    const utilizationPeakPerStage = this.stages.map((s) => {
      const overlapStart = Math.max(peakStart, s.lastCounterChangeTime);
      const peakCapacityIntegral =
        s.peakActiveCounterIntegral +
        (peakEnd > overlapStart ? s.activeCounterCount * (peakEnd - overlapStart) : 0);

      let peakBusy = 0;
      for (const counter of s.counters) {
        peakBusy += counter.peakBusyTime;
        if (counter.isBusy) {
          const busyStart = Math.max(peakStart, counter.serviceStartTime);
          if (peakEnd > busyStart) {
            peakBusy += peakEnd - busyStart;
          }
        }
      }

      return peakCapacityIntegral > 0 ? peakBusy / peakCapacityIntegral : 0;
    });

    let bottleneckIdx = 0;
    let maxPeakUtil = -Infinity;
    for (let i = 0; i < utilizationPeakPerStage.length; i++) {
      if (utilizationPeakPerStage[i] > maxPeakUtil) {
        maxPeakUtil = utilizationPeakPerStage[i];
        bottleneckIdx = i;
      }
    }
    const bottleneckStage = bottleneckIdx + 1;

    const closingRef = this.config.closingTime ?? this.config.horizonTime;
    const overtime = Math.max(0, this.lastExitTime - closingRef);

    const passEval = evaluatePass({
      avgTotalWaitTime,
      p90TotalWaitTime,
      utilizationPeakPerStage,
    });

    return {
      scenario: this.config.scenario,
      seed: this.seed,
      countersPerStage: [...this.config.countersPerStage],
      bottleneckStage,
      avgTotalWaitTime,
      p90TotalWaitTime,
      avgTimeInSystem,
      maxQueueLengthPerStage,
      peakQueueTime: this.peakQueueTime,
      utilizationPerStage,
      utilizationPeakPerStage,
      passStatus: passEval.passStatus,
      failReasons: passEval.failReasons,
      warnings: passEval.warnings,
      throughput: exitedCount,
      remainingAtClose: this.doorClosed
        ? this.remainingAtClose
        : this.totalEnteredCount - exitedCount,
      overtime,
      pctWaitWithin20Min,
      initialCount: this.initialCount,
      arrivedAfterOpenCount: this.arrivedAfterOpenCount,
      totalEnteredCount: this.totalEnteredCount,
      inSystemAtEndCount: this.totalEnteredCount - exitedCount,
      lastExitTime: this.lastExitTime,
      simEndTime: evalEnd,
      queueTimeSeries: this.queueTimeSeries.map((pt) => ({
        time: pt.time,
        queues: [...pt.queues],
      })),
    };
  }
}
