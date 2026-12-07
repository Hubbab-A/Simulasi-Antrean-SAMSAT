export type ScenarioId = 'A' | 'B' | 'C' | 'D' | 'E' | 'CUSTOM';

export type ServiceDistribution = 'lognormal' | 'exponential';

export interface DynamicCounterRule {
  /** Indeks tahap (0-based) yang memiliki 1 loket tambahan dinamis */
  stageIndex: number;
  openQueueThreshold: number;
  closeQueueThreshold: number;
  checkIntervalMinutes: number;
  activeStartMinute: number;
  activeEndMinute: number;
}

export interface ResolvedSimulationConfig {
  scenario: ScenarioId;
  numStages: number;
  /** Jumlah loket baseline per tahap */
  countersPerStage: number[];
  /** Laju kedatangan per jam untuk tiap blok 60 menit (menit 0..60, 60..120, dst.) */
  hourlyArrivalRates: number[];
  /** Laju maksimum kandidat kedatangan per jam untuk thinning */
  maxArrivalRatePerHour: number;
  /** Faktor pengali laju kedatangan (mis. 0.8 untuk skenario D) */
  arrivalFactor: number;
  /** Faktor pengali rata-rata durasi layanan (mis. 0.85 untuk skenario E) */
  serviceFactor: number;
  /** Waktu tutup pintu ambil nomor (menit). null = tanpa tutup pintu (pakai horizon) */
  closingTime: number | null;
  /** Batas waktu generasi kedatangan jika closingTime === null */
  horizonTime: number;
  /** Jika true, advanceTo(horizonTime) berhenti tepat di horizon dan tidak menghabiskan antrean sisa */
  stopAtHorizon: boolean;
  /** Rata-rata durasi layanan per tahap (menit) */
  stageMeanServiceMinutes: number[];
  serviceDistribution: ServiceDistribution;
  serviceCV: number;
  incompleteDocProbability: number;
  incompleteDocExtraMeanMinutes: number;
  initialQueueMean: number;
  waitTimeThresholdMinutes: number;
  timeSeriesIntervalMinutes: number;
  recordTimeSeries: boolean;
  dynamicCounter: DynamicCounterRule | null;
}

export interface AdvancedSimParams {
  hourlyArrivalRates: number[];
  stageMeanServiceMinutes: number[];
  serviceCV: number;
  incompleteDocProbability: number;
  incompleteDocExtraMeanMinutes: number;
  initialQueueMean: number;
}

export interface RunReplicationOptions {
  /** Override manual tahap bottleneck (1-based: 1 = Tahap 1, 2 = Tahap 2, 3 = Tahap 3) */
  bottleneckStage?: number;
  /** Hasil skenario A yang sudah dihitung agar tidak perlu dijalankan ulang */
  baselineScenarioAResult?: ReplicationResult;
  /** Override jumlah loket per tahap (opsional, untuk skenario CUSTOM atau eksperimen) */
  countersOverride?: number[];
  /** Jika true, gunakan countersOverride secara langsung tanpa +1 otomatis di skenario B */
  exactCountersOverride?: boolean;
  /** Override parameter lanjutan dari UI tanpa mengubah konfigurasi default */
  advancedOverrides?: Partial<AdvancedSimParams>;
}

export type SimEventType =
  | 'arrival'
  | 'serviceStart'
  | 'serviceEnd'
  | 'exit'
  | 'counterOpened'
  | 'counterClosed';

export interface ArrivalEventPayload {
  type: 'arrival';
  time: number;
  citizenId: number;
  stage: number;
  queueNumber: number;
  incompleteDoc: boolean;
  isInitial: boolean;
}

export interface ServiceStartEventPayload {
  type: 'serviceStart';
  time: number;
  citizenId: number;
  stage: number;
  counterId: number;
  counterIndex: number;
  waitTime: number;
  serviceDuration: number;
}

export interface ServiceEndEventPayload {
  type: 'serviceEnd';
  time: number;
  citizenId: number;
  stage: number;
  counterId: number;
  counterIndex: number;
  serviceDuration: number;
}

export interface ExitEventPayload {
  type: 'exit';
  time: number;
  citizenId: number;
  totalWaitTime: number;
  totalTimeInSystem: number;
}

export interface CounterOpenedEventPayload {
  type: 'counterOpened';
  time: number;
  stage: number;
  counterId: number;
  activeCount: number;
}

export interface CounterClosedEventPayload {
  type: 'counterClosed';
  time: number;
  stage: number;
  counterId: number;
  activeCount: number;
}

export type SimOutputEvent =
  | ArrivalEventPayload
  | ServiceStartEventPayload
  | ServiceEndEventPayload
  | ExitEventPayload
  | CounterOpenedEventPayload
  | CounterClosedEventPayload;

export type SimEventListener<T extends SimOutputEvent = SimOutputEvent> = (event: T) => void;

export interface QueueTimeSeriesPoint {
  time: number;
  queues: number[];
}

export type PassStatus = 'LULUS' | 'LULUS_DENGAN_PERINGATAN' | 'GAGAL';

export interface PassEvaluationInput {
  avgTotalWaitTime: number;
  p90TotalWaitTime: number;
  utilizationPeakPerStage: number[];
}

export interface PassEvaluation {
  passStatus: PassStatus;
  passed: boolean;
  failReasons: string[];
  warnings: string[];
}

export interface ScenarioSummaryEvaluation extends PassEvaluation {
  replicationCount: number;
  passingReplicationCount: number;
  passRatePercent: number;
  meanAvgTotalWaitTime: number;
  meanP90TotalWaitTime: number;
  meanUtilizationPeakPerStage: number[];
  meanUtilizationPerStage: number[];
}

export interface ReplicationResult {
  scenario: ScenarioId;
  seed: number;
  countersPerStage: number[];
  /** Indeks tahap (1, 2, atau 3) dengan utilisasi jam puncak tertinggi */
  bottleneckStage: number;

  /** Rata-rata waktu tunggu total per warga (tahap 1 + 2 + 3, menit) */
  avgTotalWaitTime: number;
  /** Persentil ke-90 waktu tunggu total per warga (menit) */
  p90TotalWaitTime: number;
  /** Rata-rata waktu total di sistem per warga (ambil nomor s.d. STNK diterima, menit) */
  avgTimeInSystem: number;

  /** Panjang antrean maksimum per tahap */
  maxQueueLengthPerStage: number[];
  /** Menit saat panjang antrean total terbesar tercapai */
  peakQueueTime: number;
  /** Utilisasi harian per tahap = total waktu sibuk semua loket / integral jumlah loket aktif */
  utilizationPerStage: number[];
  /** Utilisasi jam puncak per tahap pada jendela menit 0-180 (08.00-11.00) */
  utilizationPeakPerStage: number[];

  /** Status evaluasi kelulusan */
  passStatus: PassStatus;
  /** Daftar alasan kegagalan bila status GAGAL */
  failReasons: string[];
  /** Daftar peringatan kapasitas berlebih (utilisasi puncak < 70%) */
  warnings: string[];

  /** Jumlah warga yang selesai keluar sistem (throughput) */
  throughput: number;
  /** Jumlah warga yang masih berada di sistem saat pintu tutup (t = closingTime) */
  remainingAtClose: number;
  /** Waktu lembur = max(0, waktu selesai terakhir - 420) */
  overtime: number;
  /** Persentase warga dengan waktu tunggu total <= 20 menit (0..100) */
  pctWaitWithin20Min: number;

  /** Statistik tambahan untuk audit & uji kekekalan */
  initialCount: number;
  arrivedAfterOpenCount: number;
  totalEnteredCount: number;
  inSystemAtEndCount: number;
  lastExitTime: number;
  simEndTime: number;

  /** Time series panjang antrean per tahap tiap 1 menit */
  queueTimeSeries: QueueTimeSeriesPoint[];
}

export interface CriteriaEvaluation {
  passed: boolean;
  avgWaitPassed: boolean;
  p90WaitPassed: boolean;
  peakUtilizationPassed: boolean;
  peakUtilizationPerStagePassed: boolean[];
}

export type OperationalStatus =
  | 'Buka'
  | 'Jam puncak'
  | 'Pintu antrean ditutup'
  | 'Lembur'
  | 'Selesai';

export interface LiveSimStats {
  time: number;
  isFinished: boolean;
  isPeakWindow: boolean;
  peakWindowFrozen: boolean;
  doorClosed: boolean;
  operationalStatus: OperationalStatus;
  queueLengths: number[];
  activeCountersPerStage: number[];
  busyCountersPerStage: number[];
  counterOpenStates: boolean[][];
  counterBusyStates: boolean[][];
  lastCalledNumbers: number[];
  utilizationDailyPerStage: number[];
  utilizationPeakPerStage: number[];
  avgWaitPerStage: number[];
  liveBottleneckStage: number | null;
  throughput: number;
  inSystemCount: number;
  totalEnteredCount: number;
  avgTotalWaitTimeSoFar: number;
  p90TotalWaitTimeSoFar: number;
  pctWaitWithin20MinSoFar: number;
  peakQueueTimeSoFar: number;
  queueTimeSeriesSoFar: QueueTimeSeriesPoint[];
}

export interface MMcVerificationResult {
  passed: boolean;
  seed: number;
  horizonMinutes: number;
  theoreticalWq: number;
  simulatedWq: number;
  percentDifference: number;
  tolerancePercent: number;
  conservationPassed: boolean;
  totalArrivals: number;
  completedCount: number;
  remainingInSystem: number;
  simulatedUtilization: number;
  theoreticalUtilization: number;
}
