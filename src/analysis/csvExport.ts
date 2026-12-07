import type {
  MinConfigSearchResult,
  ScenarioExperimentBundle,
} from './types';

function escapeCsv(value: string | number | boolean): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerCsvDownload(filename: string, rows: string[]): void {
  const csvContent = '\uFEFF' + rows.join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * (a) Hasil per replikasi per skenario (semua metrik termasuk utilisasi jam puncak dan harian, passStatus, failReasons).
 */
export function downloadPerReplicationCsv(
  bundle: ScenarioExperimentBundle,
): void {
  const header = [
    'Skenario',
    'Replikasi_Ke',
    'Seed',
    'Faktor_Kedatangan',
    'c1',
    'c2',
    'c3',
    'Tahap_Bottleneck',
    'Wq_Rata_Rata_Mnt',
    'Wq_P90_Mnt',
    'Waktu_Total_Mnt',
    'Lq_Maks_T1',
    'Lq_Maks_T2',
    'Lq_Maks_T3',
    'Waktu_Antrean_Puncak_Mnt',
    'Util_Jam_Puncak_T1_Pct',
    'Util_Jam_Puncak_T2_Pct',
    'Util_Jam_Puncak_T3_Pct',
    'Util_Harian_Info_T1_Pct',
    'Util_Harian_Info_T2_Pct',
    'Util_Harian_Info_T3_Pct',
    'Throughput',
    'Lembur_Mnt',
    'Persen_Layanan_Le_20_Mnt',
    'Status_Lulus',
    'Alasan_Gagal',
    'Peringatan',
  ].join(',');

  const lines = bundle.replicationRows.map((r) =>
    [
      r.scenario,
      r.replicationIndex,
      r.seed,
      bundle.arrivalMultiplier.toFixed(2),
      r.countersPerStage[0] ?? 0,
      r.countersPerStage[1] ?? 0,
      r.countersPerStage[2] ?? 0,
      r.bottleneckStage,
      r.avgTotalWaitTime.toFixed(4),
      r.p90TotalWaitTime.toFixed(4),
      r.avgTimeInSystem.toFixed(4),
      r.maxQueueLengthPerStage[0] ?? 0,
      r.maxQueueLengthPerStage[1] ?? 0,
      r.maxQueueLengthPerStage[2] ?? 0,
      r.peakQueueTime.toFixed(2),
      ((r.utilizationPeakPerStage[0] ?? 0) * 100).toFixed(2),
      ((r.utilizationPeakPerStage[1] ?? 0) * 100).toFixed(2),
      ((r.utilizationPeakPerStage[2] ?? 0) * 100).toFixed(2),
      ((r.utilizationPerStage[0] ?? 0) * 100).toFixed(2),
      ((r.utilizationPerStage[1] ?? 0) * 100).toFixed(2),
      ((r.utilizationPerStage[2] ?? 0) * 100).toFixed(2),
      r.throughput,
      r.overtime.toFixed(2),
      r.pctWaitWithin20Min.toFixed(2),
      r.passStatus,
      r.failReasons.join(' | '),
      r.warnings.join(' | '),
    ]
      .map(escapeCsv)
      .join(','),
  );

  triggerCsvDownload(
    `replikasi_samsat_N${bundle.replications}_seed${bundle.baseSeed}_x${bundle.arrivalMultiplier.toFixed(1)}.csv`,
    [header, ...lines],
  );
}

/**
 * (b) Tabel ringkasan skenario dengan CI 95% dan status.
 */
export function downloadScenarioSummaryCsv(
  bundle: ScenarioExperimentBundle,
): void {
  const header = [
    'Skenario',
    'Loket_c1_c2_c3',
    'Total_Loket',
    'N_Replikasi',
    'Status_Rata_Rata',
    'Persen_Replikasi_Lulus',
    'Tahap_Bottleneck',
    'Wq_Rata_Rata',
    'Wq_CI95_Bawah',
    'Wq_CI95_Atas',
    'Wq_P90_Rata_Rata',
    'Wq_P90_CI95_HalfWidth',
    'Waktu_Total_Rata_Rata',
    'Waktu_Total_CI95_HalfWidth',
    'Lq_Maks_T1',
    'Lq_Maks_T2',
    'Lq_Maks_T3',
    'Util_Puncak_T1_Pct',
    'Util_Puncak_T2_Pct',
    'Util_Puncak_T3_Pct',
    'Util_Harian_Info_T1_Pct',
    'Util_Harian_Info_T2_Pct',
    'Util_Harian_Info_T3_Pct',
    'Throughput_Rata_Rata',
    'Throughput_CI95_HalfWidth',
    'Lembur_Rata_Rata_Mnt',
    'Lembur_CI95_HalfWidth',
    'Persen_Le_20_Mnt',
    'Alasan_Gagal',
    'Peringatan',
  ].join(',');

  const lines = bundle.summaries.map((s) =>
    [
      s.scenario,
      s.countersPerStage.join('-'),
      s.totalCounters,
      s.replications,
      s.passStatus,
      s.passRatePercent.toFixed(2),
      s.bottleneckStage,
      s.wqAvg.mean.toFixed(4),
      s.wqAvg.ciLow.toFixed(4),
      s.wqAvg.ciHigh.toFixed(4),
      s.wqP90.mean.toFixed(4),
      s.wqP90.halfWidth.toFixed(4),
      s.timeInSystem.mean.toFixed(4),
      s.timeInSystem.halfWidth.toFixed(4),
      (s.maxQueuePerStage[0]?.mean ?? 0).toFixed(2),
      (s.maxQueuePerStage[1]?.mean ?? 0).toFixed(2),
      (s.maxQueuePerStage[2]?.mean ?? 0).toFixed(2),
      ((s.utilizationPeakPerStage[0]?.mean ?? 0) * 100).toFixed(2),
      ((s.utilizationPeakPerStage[1]?.mean ?? 0) * 100).toFixed(2),
      ((s.utilizationPeakPerStage[2]?.mean ?? 0) * 100).toFixed(2),
      ((s.utilizationDailyPerStage[0]?.mean ?? 0) * 100).toFixed(2),
      ((s.utilizationDailyPerStage[1]?.mean ?? 0) * 100).toFixed(2),
      ((s.utilizationDailyPerStage[2]?.mean ?? 0) * 100).toFixed(2),
      s.throughput.mean.toFixed(2),
      s.throughput.halfWidth.toFixed(2),
      s.overtime.mean.toFixed(2),
      s.overtime.halfWidth.toFixed(2),
      s.pctWaitWithin20Min.mean.toFixed(2),
      s.failReasons.join(' | '),
      s.warnings.join(' | '),
    ]
      .map(escapeCsv)
      .join(','),
  );

  triggerCsvDownload(
    `ringkasan_skenario_samsat_N${bundle.replications}_seed${bundle.baseSeed}.csv`,
    [header, ...lines],
  );
}

/**
 * (c) Hasil uji berpasangan (paired t-test B, C, D, E terhadap A).
 */
export function downloadPairedTestsCsv(
  bundle: ScenarioExperimentBundle,
): void {
  const header = [
    'Perbandingan',
    'Tahap_Bottleneck_A',
    'Selisih_Wq_Rata_Rata_Mnt',
    'Wq_CI95_Bawah',
    'Wq_CI95_Atas',
    'Wq_t_Stat',
    'Wq_df',
    'Wq_p_Value',
    'Wq_Signifikan_Bonferroni_0_0125',
    'Selisih_Util_Puncak_Bottleneck_Pct',
    'Util_CI95_Bawah_Pct',
    'Util_CI95_Atas_Pct',
    'Util_t_Stat',
    'Util_df',
    'Util_p_Value',
    'Util_Signifikan_Bonferroni_0_0125',
  ].join(',');

  const lines = bundle.pairedTests.map((p) =>
    [
      `${p.scenario} vs ${p.baselineScenario}`,
      p.bottleneckStageCompared,
      p.wqDiff.meanDiff.toFixed(4),
      p.wqDiff.ciLow.toFixed(4),
      p.wqDiff.ciHigh.toFixed(4),
      Number.isFinite(p.wqDiff.tStat) ? p.wqDiff.tStat.toFixed(4) : String(p.wqDiff.tStat),
      p.wqDiff.df,
      p.wqDiff.pValue.toExponential(4),
      p.wqDiff.significantBonferroni ? 'Ya' : 'Tidak',
      (p.bottleneckPeakUtilDiff.meanDiff * 100).toFixed(2),
      (p.bottleneckPeakUtilDiff.ciLow * 100).toFixed(2),
      (p.bottleneckPeakUtilDiff.ciHigh * 100).toFixed(2),
      Number.isFinite(p.bottleneckPeakUtilDiff.tStat)
        ? p.bottleneckPeakUtilDiff.tStat.toFixed(4)
        : String(p.bottleneckPeakUtilDiff.tStat),
      p.bottleneckPeakUtilDiff.df,
      p.bottleneckPeakUtilDiff.pValue.toExponential(4),
      p.bottleneckPeakUtilDiff.significantBonferroni ? 'Ya' : 'Tidak',
    ]
      .map(escapeCsv)
      .join(','),
  );

  triggerCsvDownload(
    `uji_berpasangan_samsat_N${bundle.replications}_seed${bundle.baseSeed}.csv`,
    [header, ...lines],
  );
}

/**
 * (d) Hasil pencarian konfigurasi minimum (125 kombinasi).
 */
export function downloadMinConfigCsv(result: MinConfigSearchResult): void {
  const header = [
    'Peringkat',
    'c1',
    'c2',
    'c3',
    'Total_Loket',
    'Layak_Syarat',
    'Status_Rata_Rata',
    'Persen_Replikasi_Lulus',
    'Wq_Rata_Rata_Mnt',
    'Wq_CI95_HalfWidth',
    'Wq_P90_Rata_Rata_Mnt',
    'Util_Puncak_T1_Pct',
    'Util_Puncak_T2_Pct',
    'Util_Puncak_T3_Pct',
    'Util_Harian_Info_T1_Pct',
    'Util_Harian_Info_T2_Pct',
    'Util_Harian_Info_T3_Pct',
    'Peringatan_Kapasitas',
    'Alasan_Gagal',
  ].join(',');

  const lines = result.allCandidates.map((c, idx) =>
    [
      idx + 1,
      c.counters[0],
      c.counters[1],
      c.counters[2],
      c.totalCounters,
      c.feasible ? 'Ya' : 'Tidak',
      c.passStatus,
      c.passRatePercent.toFixed(2),
      c.meanAvgWait.toFixed(4),
      c.ciHalfWidthWait.toFixed(4),
      c.meanP90Wait.toFixed(4),
      (c.meanPeakUtilPerStage[0] * 100).toFixed(2),
      (c.meanPeakUtilPerStage[1] * 100).toFixed(2),
      (c.meanPeakUtilPerStage[2] * 100).toFixed(2),
      (c.meanDailyUtilPerStage[0] * 100).toFixed(2),
      (c.meanDailyUtilPerStage[1] * 100).toFixed(2),
      (c.meanDailyUtilPerStage[2] * 100).toFixed(2),
      c.warnings.join(' | '),
      c.failReasons.join(' | '),
    ]
      .map(escapeCsv)
      .join(','),
  );

  triggerCsvDownload(
    `konfigurasi_minimum_samsat_N${result.replications}_seed${result.baseSeed}.csv`,
    [header, ...lines],
  );
}
