import { SIM_CONFIG } from './config';
import type {
  PassEvaluation,
  PassEvaluationInput,
  PassStatus,
  ReplicationResult,
  ScenarioSummaryEvaluation,
} from './types';

/**
 * Mengevaluasi kelulusan sebuah replikasi atau ringkasan rata-rata skenario:
 * - Syarat LULUS: Wq rata-rata <= 20 menit, Wq P90 <= 35 menit, dan utilizationPeakPerStage tiap tahap <= 0.90.
 * - Utilisasi jam puncak < 0.70 pada suatu tahap TIDAK menggagalkan, melainkan menghasilkan peringatan.
 */
export function evaluatePass(result: PassEvaluationInput): PassEvaluation {
  const { maxAvgWaitMinutes, maxP90WaitMinutes, minPeakUtilization, maxPeakUtilization } =
    SIM_CONFIG.evaluationCriteria;

  const failReasons: string[] = [];
  const warnings: string[] = [];

  if (result.avgTotalWaitTime > maxAvgWaitMinutes) {
    failReasons.push(
      `Wq rata-rata ${result.avgTotalWaitTime.toFixed(1)} menit > ${maxAvgWaitMinutes} menit`,
    );
  }

  if (result.p90TotalWaitTime > maxP90WaitMinutes) {
    failReasons.push(
      `Wq P90 ${result.p90TotalWaitTime.toFixed(1)} menit > ${maxP90WaitMinutes} menit`,
    );
  }

  for (let i = 0; i < result.utilizationPeakPerStage.length; i++) {
    const util = result.utilizationPeakPerStage[i];
    const pct = (util * 100).toFixed(1);
    if (util > maxPeakUtilization) {
      failReasons.push(`Tahap ${i + 1}: utilisasi jam puncak ${pct}% > 90%`);
    } else if (util < minPeakUtilization) {
      warnings.push(
        `Peringatan: Tahap ${i + 1} kapasitas berlebih, utilisasi jam puncak ${pct}% < 70%`,
      );
    }
  }

  let passStatus: PassStatus;
  if (failReasons.length > 0) {
    passStatus = 'GAGAL';
  } else if (warnings.length > 0) {
    passStatus = 'LULUS_DENGAN_PERINGATAN';
  } else {
    passStatus = 'LULUS';
  }

  return {
    passStatus,
    passed: passStatus !== 'GAGAL',
    failReasons,
    warnings,
  };
}

/**
 * Menghitung evaluasi kelulusan tingkat skenario dari rata-rata antar replikasi
 * serta persentase replikasi yang lulus (LULUS atau LULUS_DENGAN_PERINGATAN).
 */
export function evaluateScenarioSummary(results: ReplicationResult[]): ScenarioSummaryEvaluation {
  const n = results.length;
  if (n === 0) {
    return {
      passStatus: 'GAGAL',
      passed: false,
      failReasons: ['Tidak ada replikasi'],
      warnings: [],
      replicationCount: 0,
      passingReplicationCount: 0,
      passRatePercent: 0,
      meanAvgTotalWaitTime: 0,
      meanP90TotalWaitTime: 0,
      meanUtilizationPeakPerStage: [],
      meanUtilizationPerStage: [],
    };
  }

  const numStages = results[0].utilizationPeakPerStage.length;
  let sumWait = 0;
  let sumP90 = 0;
  const sumPeakUtil = new Array(numStages).fill(0);
  const sumDailyUtil = new Array(numStages).fill(0);
  let passingReplicationCount = 0;

  for (const r of results) {
    sumWait += r.avgTotalWaitTime;
    sumP90 += r.p90TotalWaitTime;
    for (let i = 0; i < numStages; i++) {
      sumPeakUtil[i] += r.utilizationPeakPerStage[i];
      sumDailyUtil[i] += r.utilizationPerStage[i] ?? 0;
    }
    const evalSingle = evaluatePass(r);
    if (evalSingle.passStatus === 'LULUS' || evalSingle.passStatus === 'LULUS_DENGAN_PERINGATAN') {
      passingReplicationCount++;
    }
  }

  const meanAvgTotalWaitTime = sumWait / n;
  const meanP90TotalWaitTime = sumP90 / n;
  const meanUtilizationPeakPerStage = sumPeakUtil.map((s) => s / n);
  const meanUtilizationPerStage = sumDailyUtil.map((s) => s / n);

  const aggEval = evaluatePass({
    avgTotalWaitTime: meanAvgTotalWaitTime,
    p90TotalWaitTime: meanP90TotalWaitTime,
    utilizationPeakPerStage: meanUtilizationPeakPerStage,
  });

  return {
    ...aggEval,
    replicationCount: n,
    passingReplicationCount,
    passRatePercent: (passingReplicationCount / n) * 100,
    meanAvgTotalWaitTime,
    meanP90TotalWaitTime,
    meanUtilizationPeakPerStage,
    meanUtilizationPerStage,
  };
}
