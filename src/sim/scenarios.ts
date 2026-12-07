import { SIM_CONFIG } from './config';
import { Simulation } from './simulation';
import type {
  CriteriaEvaluation,
  MMcVerificationResult,
  ReplicationResult,
  ResolvedSimulationConfig,
  RunReplicationOptions,
  ScenarioId,
} from './types';

function clampCounterCount(count: number): number {
  return Math.max(
    SIM_CONFIG.minCountersPerStage,
    Math.min(SIM_CONFIG.maxCountersPerStage, Math.round(count)),
  );
}

/**
 * Menentukan tahap bottleneck otomatis (indeks 1-based: 1, 2, atau 3)
 * berdasarkan utilisasi jam puncak (08.00-11.00) tertinggi dari hasil skenario A.
 */
export function detectBottleneckStage(resultA: ReplicationResult): number {
  let maxIdx = 0;
  let maxUtil = -Infinity;
  for (let i = 0; i < resultA.utilizationPeakPerStage.length; i++) {
    if (resultA.utilizationPeakPerStage[i] > maxUtil) {
      maxUtil = resultA.utilizationPeakPerStage[i];
      maxIdx = i;
    }
  }
  return maxIdx + 1;
}

/**
 * Menentukan tahap bottleneck otomatis (indeks 1-based: 1, 2, atau 3)
 * berdasarkan rata-rata utilisasi jam puncak dari beberapa replikasi skenario A.
 */
export function detectBottleneckFromReplications(resultsA: ReplicationResult[]): number {
  if (resultsA.length === 0) return 1;
  const numStages = resultsA[0].utilizationPeakPerStage.length;
  const sumUtil = new Array(numStages).fill(0);
  for (const r of resultsA) {
    for (let i = 0; i < numStages; i++) {
      sumUtil[i] += r.utilizationPeakPerStage[i];
    }
  }
  let maxIdx = 0;
  for (let i = 1; i < numStages; i++) {
    if (sumUtil[i] > sumUtil[maxIdx]) {
      maxIdx = i;
    }
  }
  return maxIdx + 1;
}

/**
 * Mengevaluasi kriteria kelulusan replikasi:
 * - Wq rata-rata <= 20 menit
 * - P90 waktu tunggu <= 35 menit
 * - Utilisasi jam puncak (menit 0-180) tiap tahap <= 90% (< 70% menghasilkan peringatan, tidak menggagalkan)
 */
export function evaluateReplicationCriteria(result: ReplicationResult): CriteriaEvaluation {
  const { maxAvgWaitMinutes, maxP90WaitMinutes, maxPeakUtilization } =
    SIM_CONFIG.evaluationCriteria;

  const avgWaitPassed = result.avgTotalWaitTime <= maxAvgWaitMinutes;
  const p90WaitPassed = result.p90TotalWaitTime <= maxP90WaitMinutes;
  const peakUtilizationPerStagePassed = result.utilizationPeakPerStage.map(
    (u) => u <= maxPeakUtilization,
  );
  const peakUtilizationPassed = peakUtilizationPerStagePassed.every(Boolean);

  return {
    passed: avgWaitPassed && p90WaitPassed && peakUtilizationPassed,
    avgWaitPassed,
    p90WaitPassed,
    peakUtilizationPassed,
    peakUtilizationPerStagePassed,
  };
}

/**
 * Membangun konfigurasi lengkap yang siap dijalankan oleh kelas Simulation untuk skenario A..E.
 */
export function buildScenarioConfig(
  scenario: ScenarioId,
  seedForAutoBottleneck: number,
  options: RunReplicationOptions = {},
): ResolvedSimulationConfig {
  const adv = options.advancedOverrides;
  const hourlyArrivalRates = adv?.hourlyArrivalRates
    ? adv.hourlyArrivalRates.map((v) => Math.max(0, Number.isFinite(v) ? v : 0))
    : [...SIM_CONFIG.hourlyArrivalRates];
  const stageMeanServiceMinutes = adv?.stageMeanServiceMinutes
    ? adv.stageMeanServiceMinutes.map((v) => Math.max(0.1, Number.isFinite(v) ? v : 0.1))
    : [...SIM_CONFIG.stageMeanServiceMinutes];
  const serviceCV =
    adv?.serviceCV !== undefined
      ? Math.max(0.01, Number.isFinite(adv.serviceCV) ? adv.serviceCV : SIM_CONFIG.serviceCV)
      : SIM_CONFIG.serviceCV;
  const incompleteDocProbability =
    adv?.incompleteDocProbability !== undefined
      ? Math.max(
          0,
          Math.min(
            1,
            Number.isFinite(adv.incompleteDocProbability)
              ? adv.incompleteDocProbability
              : SIM_CONFIG.incompleteDocProbability,
          ),
        )
      : SIM_CONFIG.incompleteDocProbability;
  const incompleteDocExtraMeanMinutes =
    adv?.incompleteDocExtraMeanMinutes !== undefined
      ? Math.max(
          0,
          Number.isFinite(adv.incompleteDocExtraMeanMinutes)
            ? adv.incompleteDocExtraMeanMinutes
            : SIM_CONFIG.incompleteDocExtraMeanMinutes,
        )
      : SIM_CONFIG.incompleteDocExtraMeanMinutes;
  const initialQueueMean =
    adv?.initialQueueMean !== undefined
      ? Math.max(
          0,
          Number.isFinite(adv.initialQueueMean)
            ? adv.initialQueueMean
            : SIM_CONFIG.initialQueueMean,
        )
      : SIM_CONFIG.initialQueueMean;
  const maxArrivalRatePerHour = Math.max(
    SIM_CONFIG.maxArrivalRatePerHour,
    ...hourlyArrivalRates,
  );

  const baseCounters = options.countersOverride
    ? options.countersOverride.map(clampCounterCount)
    : [...SIM_CONFIG.baselineCounters];

  let countersPerStage = [...baseCounters];
  let arrivalFactor = 1.0;
  let serviceFactor = 1.0;
  let dynamicCounter: ResolvedSimulationConfig['dynamicCounter'] = null;

  const resolveBottleneckIndex = (): number => {
    const stageOneBased =
      options.bottleneckStage !== undefined
        ? options.bottleneckStage
        : options.baselineScenarioAResult
          ? detectBottleneckStage(options.baselineScenarioAResult)
          : detectBottleneckStage(
              runReplication('A', seedForAutoBottleneck, {
                advancedOverrides: options.advancedOverrides,
              }),
            );
    return Math.max(0, Math.min(2, Math.round(stageOneBased) - 1));
  };

  if (scenario === 'B') {
    if (!(options.exactCountersOverride && options.countersOverride)) {
      const bottleneckIdx = resolveBottleneckIndex();
      countersPerStage[bottleneckIdx] = clampCounterCount(countersPerStage[bottleneckIdx] + 1);
    }
  } else if (scenario === 'C') {
    const bottleneckIdx = resolveBottleneckIndex();
    if (countersPerStage[bottleneckIdx] < SIM_CONFIG.maxCountersPerStage) {
      dynamicCounter = {
        stageIndex: bottleneckIdx,
        openQueueThreshold: SIM_CONFIG.dynamicCounter.openQueueThreshold,
        closeQueueThreshold: SIM_CONFIG.dynamicCounter.closeQueueThreshold,
        checkIntervalMinutes: SIM_CONFIG.dynamicCounter.checkIntervalMinutes,
        activeStartMinute: SIM_CONFIG.dynamicCounter.activeStartMinute,
        activeEndMinute: SIM_CONFIG.dynamicCounter.activeEndMinute,
      };
    }
  } else if (scenario === 'D') {
    arrivalFactor = SIM_CONFIG.scenarioFactors.D_arrivalRateFactor;
  } else if (scenario === 'E') {
    serviceFactor = SIM_CONFIG.scenarioFactors.E_serviceMeanFactor;
  }

  return {
    scenario,
    numStages: 3,
    countersPerStage,
    hourlyArrivalRates,
    maxArrivalRatePerHour,
    arrivalFactor,
    serviceFactor,
    closingTime: SIM_CONFIG.operatingHoursMinutes,
    horizonTime: SIM_CONFIG.operatingHoursMinutes,
    stopAtHorizon: false,
    stageMeanServiceMinutes,
    serviceDistribution: 'lognormal',
    serviceCV,
    incompleteDocProbability,
    incompleteDocExtraMeanMinutes,
    initialQueueMean,
    waitTimeThresholdMinutes: SIM_CONFIG.waitTimeThresholdMinutes,
    timeSeriesIntervalMinutes: SIM_CONFIG.timeSeriesIntervalMinutes,
    recordTimeSeries: true,
    dynamicCounter,
  };
}

/**
 * Menjalankan satu replikasi untuk skenario tertentu dengan seed tertentu.
 */
export function runReplication(
  scenario: ScenarioId,
  seed: number,
  options: RunReplicationOptions = {},
): ReplicationResult {
  const config = buildScenarioConfig(scenario, seed, options);
  const sim = new Simulation(config, seed);
  return sim.runToEnd();
}

/**
 * Menjalankan N replikasi untuk sebuah skenario dengan seed replikasi ke-i = baseSeed + i.
 */
export function runReplications(
  scenario: ScenarioId,
  baseSeed: number,
  count: number = SIM_CONFIG.defaultReplications,
  options: RunReplicationOptions = {},
): ReplicationResult[] {
  const results: ReplicationResult[] = [];
  for (let i = 0; i < count; i++) {
    results.push(runReplication(scenario, baseSeed + i, options));
  }
  return results;
}

/**
 * Menghitung Wq teoritis model antrean M/M/c (rumus Erlang C).
 */
export function computeErlangCWq(lambdaPerMin: number, muPerMin: number, c: number): {
  wq: number;
  rho: number;
  pWait: number;
} {
  const a = lambdaPerMin / muPerMin;
  const rho = lambdaPerMin / (c * muPerMin);

  let sumTerms = 0;
  let factorial = 1;
  for (let n = 0; n < c; n++) {
    if (n > 0) factorial *= n;
    sumTerms += Math.pow(a, n) / factorial;
  }
  const cFactorial = factorial * c;
  const erlangTerm = Math.pow(a, c) / (cFactorial * (1 - rho));
  const p0 = 1 / (sumTerms + erlangTerm);
  const pWait = erlangTerm * p0;
  const wq = pWait / (c * muPerMin - lambdaPerMin);

  return { wq, rho, pWait };
}

/**
 * Uji verifikasi M/M/c menggunakan mesin Simulation yang sama:
 * - 1 tahap, 3 loket
 * - laju kedatangan konstan 0.5 warga/menit (= 30/jam)
 * - durasi layanan eksponensial mean 4 menit (mu = 0.25/menit)
 * - tanpa berkas tidak lengkap, tanpa N0
 * - horizon sangat panjang (default 100.000 menit), tanpa tutup pintu
 * - bandingkan Wq simulasi vs Wq teoritis Erlang C (~1.778 menit) dan cek kekekalan.
 */
export function runMMcVerification(
  seed: number = 1,
  horizonMinutes: number = 100_000,
): MMcVerificationResult {
  const lambdaPerMin = 0.5;
  const arrivalRatePerHour = lambdaPerMin * 60; // 30/jam
  const meanServiceMin = 4.0;
  const muPerMin = 1 / meanServiceMin; // 0.25/menit
  const numCounters = 3;

  const config: ResolvedSimulationConfig = {
    scenario: 'CUSTOM',
    numStages: 1,
    countersPerStage: [numCounters],
    hourlyArrivalRates: [arrivalRatePerHour],
    maxArrivalRatePerHour: arrivalRatePerHour,
    arrivalFactor: 1.0,
    serviceFactor: 1.0,
    closingTime: null,
    horizonTime: horizonMinutes,
    stopAtHorizon: true,
    stageMeanServiceMinutes: [meanServiceMin],
    serviceDistribution: 'exponential',
    serviceCV: 1.0,
    incompleteDocProbability: 0,
    incompleteDocExtraMeanMinutes: 0,
    initialQueueMean: 0,
    waitTimeThresholdMinutes: 20,
    timeSeriesIntervalMinutes: 1,
    recordTimeSeries: false,
    dynamicCounter: null,
  };

  const sim = new Simulation(config, seed);
  sim.advanceTo(horizonMinutes);

  const snapshot = sim.getStatsSnapshot();
  const result = sim.getResult();

  const { wq: theoreticalWq, rho: theoreticalUtilization } = computeErlangCWq(
    lambdaPerMin,
    muPerMin,
    numCounters,
  );

  const simulatedWq = result.avgTotalWaitTime;
  const percentDifference =
    theoreticalWq > 0 ? (Math.abs(simulatedWq - theoreticalWq) / theoreticalWq) * 100 : 0;

  const conservationPassed =
    snapshot.totalEnteredCount === snapshot.exitedCount + snapshot.inSystemCount;
  const tolerancePercent = 5;

  return {
    passed: percentDifference <= tolerancePercent && conservationPassed,
    seed,
    horizonMinutes,
    theoreticalWq,
    simulatedWq,
    percentDifference,
    tolerancePercent,
    conservationPassed,
    totalArrivals: snapshot.totalEnteredCount,
    completedCount: snapshot.exitedCount,
    remainingInSystem: snapshot.inSystemCount,
    simulatedUtilization: result.utilizationPerStage[0] ?? 0,
    theoreticalUtilization,
  };
}
