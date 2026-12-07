import { evaluatePass, type ReplicationResult, type ScenarioId } from '../sim';
import type {
  ConfidenceInterval,
  MeanQueueSeriesPoint,
  PairedTestMetric,
  ScenarioAnalysisSummary,
} from './types';

const LANCZOS_COEFFS = [
  76.18009172947146,
  -86.50532032941677,
  24.01409824083091,
  -1.231739572450155,
  0.1208650973866179e-2,
  -0.5395239384953e-5,
];

export function lnGamma(z: number): number {
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < LANCZOS_COEFFS.length; j++) {
    y += 1;
    ser += LANCZOS_COEFFS[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/**
 * Continued fraction evaluation for regularized incomplete beta (Numerical Recipes).
 */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3.0e-14;
  const fpmin = 1.0e-30;

  const qab = a + b;
  const qap = a + 1.0;
  const qam = a - 1.0;
  let c = 1.0;
  let d = 1.0 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1.0 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1.0 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1.0 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1.0 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1.0 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1.0) < eps) break;
  }

  return h;
}

/**
 * Regularized Incomplete Beta I_x(a, b) for 0 <= x <= 1, a > 0, b > 0.
 */
export function regularizedIncompleteBeta(
  x: number,
  a: number,
  b: number,
): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const bt = Math.exp(
    lnGamma(a + b) -
      lnGamma(a) -
      lnGamma(b) +
      a * Math.log(x) +
      b * Math.log(1.0 - x),
  );

  if (x < (a + 1.0) / (a + b + 2.0)) {
    return (bt * betaContinuedFraction(a, b, x)) / a;
  }
  return 1.0 - (bt * betaContinuedFraction(b, a, 1.0 - x)) / b;
}

/**
 * Two-sided p-value of Student's t distribution using regularized incomplete beta.
 */
export function studentTTwoSidedPValue(tAbs: number, df: number): number {
  if (df <= 0 || !Number.isFinite(tAbs)) return 1;
  if (tAbs === 0) return 1;
  const x = df / (df + tAbs * tAbs);
  const p = regularizedIncompleteBeta(x, df / 2, 0.5);
  return Math.max(0, Math.min(1, p));
}

/**
 * CDF P(T <= t) for Student's t distribution with df degrees of freedom.
 */
export function studentTCdf(t: number, df: number): number {
  if (df <= 0) return 0.5;
  if (t === 0) return 0.5;
  const pTwo = studentTTwoSidedPValue(Math.abs(t), df);
  return t > 0 ? 1 - 0.5 * pTwo : 0.5 * pTwo;
}

const tCrit95Cache = new Map<number, number>();

/**
 * Accurate two-tailed critical value t_{0.975, df} for 95% confidence interval.
 */
export function getTCritical95(df: number): number {
  if (df <= 0) return 0;
  const cached = tCrit95Cache.get(df);
  if (cached !== undefined) return cached;

  let lo = 1.9;
  let hi = df === 1 ? 15 : df <= 3 ? 6 : 3.5;
  while (studentTCdf(hi, df) < 0.975 && hi < 1000) {
    hi *= 2;
  }
  for (let iter = 0; iter < 60; iter++) {
    const mid = 0.5 * (lo + hi);
    if (studentTCdf(mid, df) < 0.975) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const crit = 0.5 * (lo + hi);
  tCrit95Cache.set(df, crit);
  return crit;
}

export function computeConfidenceInterval(values: number[]): ConfidenceInterval {
  const n = values.length;
  if (n === 0) {
    return { mean: 0, sd: 0, halfWidth: 0, ciLow: 0, ciHigh: 0, n: 0 };
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;

  if (n === 1) {
    return { mean, sd: 0, halfWidth: 0, ciLow: mean, ciHigh: mean, n: 1 };
  }

  let sqSum = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - mean;
    sqSum += d * d;
  }
  const sd = Math.sqrt(sqSum / (n - 1));
  const se = sd / Math.sqrt(n);
  const tCrit = getTCritical95(n - 1);
  const halfWidth = tCrit * se;

  return {
    mean,
    sd,
    halfWidth,
    ciLow: mean - halfWidth,
    ciHigh: mean + halfWidth,
    n,
  };
}

export const BONFERRONI_ALPHA = 0.05 / 4; // 0.0125 untuk 4 perbandingan B, C, D, E vs A

export function computePairedTTest(
  valuesTarget: number[],
  valuesBaseline: number[],
  alpha: number = BONFERRONI_ALPHA,
): PairedTestMetric {
  const n = Math.min(valuesTarget.length, valuesBaseline.length);
  if (n <= 1) {
    const diff = n === 1 ? valuesTarget[0] - valuesBaseline[0] : 0;
    return {
      meanDiff: diff,
      sdDiff: 0,
      seDiff: 0,
      ciLow: diff,
      ciHigh: diff,
      tStat: 0,
      df: 0,
      pValue: 1,
      significantBonferroni: false,
    };
  }

  const diffs = new Array<number>(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = valuesTarget[i] - valuesBaseline[i];
    diffs[i] = d;
    sum += d;
  }
  const meanDiff = sum / n;

  let sqSum = 0;
  for (let i = 0; i < n; i++) {
    const dev = diffs[i] - meanDiff;
    sqSum += dev * dev;
  }
  const df = n - 1;
  const sdDiff = Math.sqrt(sqSum / df);
  const seDiff = sdDiff / Math.sqrt(n);
  const tCrit = getTCritical95(df);
  const halfWidth = tCrit * seDiff;

  let tStat = 0;
  let pValue = 1;
  if (seDiff > 1e-15) {
    tStat = meanDiff / seDiff;
    pValue = studentTTwoSidedPValue(Math.abs(tStat), df);
  } else if (Math.abs(meanDiff) > 1e-15) {
    tStat = meanDiff > 0 ? Infinity : -Infinity;
    pValue = 0;
  }

  return {
    meanDiff,
    sdDiff,
    seDiff,
    ciLow: meanDiff - halfWidth,
    ciHigh: meanDiff + halfWidth,
    tStat,
    df,
    pValue,
    significantBonferroni: pValue < alpha,
  };
}

export function buildMeanQueueTimeSeries(
  results: ReplicationResult[],
): MeanQueueSeriesPoint[] {
  if (results.length === 0) return [];
  let maxTime = 0;
  for (const r of results) {
    const last = r.queueTimeSeries[r.queueTimeSeries.length - 1];
    if (last && last.time > maxTime) maxTime = last.time;
  }
  const limitTime = Math.max(420, maxTime);
  const numStages = results[0].utilizationPeakPerStage.length;
  const points: MeanQueueSeriesPoint[] = [];

  for (let t = 0; t <= limitTime; t++) {
    const stageSums = new Array<number>(numStages).fill(0);
    for (const r of results) {
      // queueTimeSeries direkam tiap 1 menit mulai t = 0; jika simulasi sudah selesai, antrean = 0
      const pt = r.queueTimeSeries[t];
      if (pt) {
        for (let s = 0; s < numStages; s++) {
          stageSums[s] += pt.queues[s] ?? 0;
        }
      }
    }
    const queues = stageSums.map((sum) => sum / results.length);
    const totalQueue = queues.reduce((a, b) => a + b, 0);
    points.push({ time: t, totalQueue, queues });
  }

  return points;
}

export function buildScenarioSummary(
  scenario: ScenarioId,
  results: ReplicationResult[],
  hasDynamicPeakCounter: boolean,
): ScenarioAnalysisSummary {
  const n = results.length;
  const numStages = results[0]?.utilizationPeakPerStage.length ?? 3;
  const countersPerStage = results[0]
    ? [...results[0].countersPerStage]
    : [2, 3, 2];
  const totalCounters = countersPerStage.reduce((a, b) => a + b, 0);

  const wqValues = results.map((r) => r.avgTotalWaitTime);
  const p90Values = results.map((r) => r.p90TotalWaitTime);
  const sysTimeValues = results.map((r) => r.avgTimeInSystem);
  const throughputValues = results.map((r) => r.throughput);
  const overtimeValues = results.map((r) => r.overtime);
  const pct20Values = results.map((r) => r.pctWaitWithin20Min);

  const maxQueuePerStage: ConfidenceInterval[] = [];
  const utilizationPeakPerStage: ConfidenceInterval[] = [];
  const utilizationDailyPerStage: ConfidenceInterval[] = [];

  for (let s = 0; s < numStages; s++) {
    maxQueuePerStage.push(
      computeConfidenceInterval(
        results.map((r) => r.maxQueueLengthPerStage[s] ?? 0),
      ),
    );
    utilizationPeakPerStage.push(
      computeConfidenceInterval(
        results.map((r) => r.utilizationPeakPerStage[s] ?? 0),
      ),
    );
    utilizationDailyPerStage.push(
      computeConfidenceInterval(
        results.map((r) => r.utilizationPerStage[s] ?? 0),
      ),
    );
  }

  const wqAvg = computeConfidenceInterval(wqValues);
  const wqP90 = computeConfidenceInterval(p90Values);
  const timeInSystem = computeConfidenceInterval(sysTimeValues);
  const throughput = computeConfidenceInterval(throughputValues);
  const overtime = computeConfidenceInterval(overtimeValues);
  const pctWaitWithin20Min = computeConfidenceInterval(pct20Values);

  // Status skenario dievaluasi dari RATA-RATA antar replikasi memakai evaluatePass (sumber tunggal)
  const aggEval = evaluatePass({
    avgTotalWaitTime: wqAvg.mean,
    p90TotalWaitTime: wqP90.mean,
    utilizationPeakPerStage: utilizationPeakPerStage.map((u) => u.mean),
  });

  let passingReplicationCount = 0;
  for (const r of results) {
    const singleEval = evaluatePass(r);
    if (
      singleEval.passStatus === 'LULUS' ||
      singleEval.passStatus === 'LULUS_DENGAN_PERINGATAN'
    ) {
      passingReplicationCount++;
    }
  }
  const passRatePercent = n > 0 ? (passingReplicationCount / n) * 100 : 0;

  let bottleneckIdx = 0;
  let maxPeakUtil = -Infinity;
  for (let s = 0; s < utilizationPeakPerStage.length; s++) {
    if (utilizationPeakPerStage[s].mean > maxPeakUtil) {
      maxPeakUtil = utilizationPeakPerStage[s].mean;
      bottleneckIdx = s;
    }
  }

  return {
    scenario,
    countersPerStage,
    totalCounters,
    hasDynamicPeakCounter,
    replications: n,
    wqAvg,
    wqP90,
    timeInSystem,
    maxQueuePerStage,
    utilizationPeakPerStage,
    utilizationDailyPerStage,
    throughput,
    overtime,
    pctWaitWithin20Min,
    passStatus: aggEval.passStatus,
    failReasons: aggEval.failReasons,
    warnings: aggEval.warnings,
    passingReplicationCount,
    passRatePercent,
    bottleneckStage: bottleneckIdx + 1,
    meanQueueSeries: buildMeanQueueTimeSeries(results),
    replicationWqValues: wqValues,
  };
}

/**
 * Menentukan skenario terbaik:
 * - Hanya dari yang berstatus LULUS atau LULUS_DENGAN_PERINGATAN
 * - Urutkan menurut: % replikasi lulus (tertinggi), lalu total loket (paling sedikit), lalu Wq rata-rata (terendah).
 * Jika tidak ada yang lulus, cari skenario yang paling mendekati.
 */
export function selectBestAndClosestScenario(
  summaries: ScenarioAnalysisSummary[],
): { bestScenarioId: ScenarioId | null; closestScenarioId: ScenarioId | null } {
  const passing = summaries.filter((s) => s.passStatus !== 'GAGAL');
  if (passing.length > 0) {
    const sorted = [...passing].sort((a, b) => {
      if (Math.abs(b.passRatePercent - a.passRatePercent) > 1e-9) {
        return b.passRatePercent - a.passRatePercent;
      }
      if (a.totalCounters !== b.totalCounters) {
        return a.totalCounters - b.totalCounters;
      }
      return a.wqAvg.mean - b.wqAvg.mean;
    });
    return {
      bestScenarioId: sorted[0].scenario,
      closestScenarioId: sorted[0].scenario,
    };
  }

  if (summaries.length === 0) {
    return { bestScenarioId: null, closestScenarioId: null };
  }

  const penaltyScore = (s: ScenarioAnalysisSummary): number => {
    const wqExcess = Math.max(0, s.wqAvg.mean - 20) / 20;
    const p90Excess = Math.max(0, s.wqP90.mean - 35) / 35;
    let utilExcess = 0;
    for (const u of s.utilizationPeakPerStage) {
      utilExcess += Math.max(0, u.mean - 0.9) / 0.1;
    }
    return wqExcess + p90Excess + utilExcess;
  };

  const sortedClosest = [...summaries].sort((a, b) => {
    if (Math.abs(b.passRatePercent - a.passRatePercent) > 1e-9) {
      return b.passRatePercent - a.passRatePercent;
    }
    const pA = penaltyScore(a);
    const pB = penaltyScore(b);
    if (Math.abs(pA - pB) > 1e-9) {
      return pA - pB;
    }
    return a.wqAvg.mean - b.wqAvg.mean;
  });

  return {
    bestScenarioId: null,
    closestScenarioId: sortedClosest[0].scenario,
  };
}

export interface BoxPlotQuantiles {
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean: number;
}

function linearQuantile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = p * (sortedAsc.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const frac = idx - lo;
  return sortedAsc[lo] * (1 - frac) + sortedAsc[hi] * frac;
}

export function computeBoxPlotQuantiles(values: number[]): BoxPlotQuantiles {
  if (values.length === 0) {
    return { min: 0, q1: 0, median: 0, q3: 0, max: 0, mean: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return {
    min: sorted[0],
    q1: linearQuantile(sorted, 0.25),
    median: linearQuantile(sorted, 0.5),
    q3: linearQuantile(sorted, 0.75),
    max: sorted[sorted.length - 1],
    mean,
  };
}
