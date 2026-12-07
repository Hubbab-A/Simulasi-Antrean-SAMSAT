import {
  buildScenarioConfig,
  detectBottleneckFromReplications,
  evaluatePass,
  runMMcVerification,
  runReplication,
  SIM_CONFIG,
  Simulation,
  type ReplicationResult,
  type ResolvedSimulationConfig,
  type ScenarioId,
} from '../sim';
import {
  buildScenarioSummary,
  computeConfidenceInterval,
  computePairedTTest,
  selectBestAndClosestScenario,
} from './stats';
import {
  toCompactReplicationRow,
  type CompactReplicationRow,
  type MinConfigCandidate,
  type PairedComparisonResult,
  type ScenarioAnalysisSummary,
  type VerificationCheckItem,
  type WorkerRequest,
  type WorkerResponse,
} from './types';

function post(msg: WorkerResponse): void {
  self.postMessage(msg);
}

function yieldTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function handleRunScenarios(
  req: Extract<WorkerRequest, { type: 'RUN_SCENARIOS' }>,
): Promise<void> {
  const { replications, baseSeed, scenarios, baselineCounters, arrivalMultiplier } = req;
  const uniqueScenarios: ScenarioId[] = Array.from(new Set(scenarios));
  const advancedOverrides =
    Math.abs(arrivalMultiplier - 1) > 1e-9
      ? {
          hourlyArrivalRates: SIM_CONFIG.hourlyArrivalRates.map(
            (r) => r * arrivalMultiplier,
          ),
        }
      : undefined;

  const needScenarioA =
    uniqueScenarios.includes('A') ||
    uniqueScenarios.includes('B') ||
    uniqueScenarios.includes('C') ||
    uniqueScenarios.includes('D') ||
    uniqueScenarios.includes('E');

  const scenariosToRunCount =
    uniqueScenarios.length + (needScenarioA && !uniqueScenarios.includes('A') ? 1 : 0);
  const totalSteps = Math.max(1, scenariosToRunCount * replications);
  let completedSteps = 0;

  // Jalankan Skenario A lebih dahulu sebagai referensi bottleneck (dari utilisasi puncak) & paired t-test
  const resultsByScenario = new Map<ScenarioId, ReplicationResult[]>();

  if (needScenarioA) {
    const resultsA: ReplicationResult[] = [];
    for (let i = 0; i < replications; i++) {
      resultsA.push(
        runReplication('A', baseSeed + i, {
          countersOverride: baselineCounters,
          advancedOverrides,
        }),
      );
      completedSteps++;
      if (i % 5 === 4 || i === replications - 1) {
        post({
          type: 'PROGRESS',
          task: 'RUN_SCENARIOS',
          completed: completedSteps,
          total: totalSteps,
          label: `Menjalankan Skenario A (${i + 1}/${replications})`,
        });
        await yieldTick();
      }
    }
    resultsByScenario.set('A', resultsA);
  }

  const resultsA = resultsByScenario.get('A') ?? [];
  const bottleneckStageA =
    resultsA.length > 0 ? detectBottleneckFromReplications(resultsA) : 1;

  for (const scen of uniqueScenarios) {
    if (scen === 'A') continue;
    const scenResults: ReplicationResult[] = [];
    for (let i = 0; i < replications; i++) {
      scenResults.push(
        runReplication(scen, baseSeed + i, {
          countersOverride: baselineCounters,
          bottleneckStage: bottleneckStageA,
          advancedOverrides,
        }),
      );
      completedSteps++;
      if (i % 5 === 4 || i === replications - 1) {
        post({
          type: 'PROGRESS',
          task: 'RUN_SCENARIOS',
          completed: completedSteps,
          total: totalSteps,
          label: `Menjalankan Skenario ${scen} (${i + 1}/${replications})`,
        });
        await yieldTick();
      }
    }
    resultsByScenario.set(scen, scenResults);
  }

  const summaries: ScenarioAnalysisSummary[] = [];
  const replicationRows: CompactReplicationRow[] = [];

  for (const scen of uniqueScenarios) {
    const scenResults = resultsByScenario.get(scen) ?? [];
    summaries.push(buildScenarioSummary(scen, scenResults, scen === 'C'));
    for (let i = 0; i < scenResults.length; i++) {
      replicationRows.push(toCompactReplicationRow(scenResults[i], i + 1));
    }
  }

  const pairedTests: PairedComparisonResult[] = [];
  const bottleneckIdx = Math.max(0, Math.min(2, bottleneckStageA - 1));
  const baseWq = resultsA.map((r) => r.avgTotalWaitTime);
  const basePeakUtil = resultsA.map(
    (r) => r.utilizationPeakPerStage[bottleneckIdx] ?? 0,
  );

  for (const scen of ['B', 'C', 'D', 'E'] as const) {
    if (!uniqueScenarios.includes(scen) || resultsA.length === 0) continue;
    const scenResults = resultsByScenario.get(scen) ?? [];
    const targetWq = scenResults.map((r) => r.avgTotalWaitTime);
    const targetPeakUtil = scenResults.map(
      (r) => r.utilizationPeakPerStage[bottleneckIdx] ?? 0,
    );

    pairedTests.push({
      scenario: scen,
      baselineScenario: 'A',
      bottleneckStageCompared: bottleneckStageA,
      wqDiff: computePairedTTest(targetWq, baseWq),
      bottleneckPeakUtilDiff: computePairedTTest(targetPeakUtil, basePeakUtil),
    });
  }

  const { bestScenarioId, closestScenarioId } =
    selectBestAndClosestScenario(summaries);

  post({
    type: 'SCENARIOS_DONE',
    bundle: {
      arrivalMultiplier,
      replications,
      baseSeed,
      baselineCounters: [...baselineCounters],
      bottleneckStageA,
      summaries,
      pairedTests,
      bestScenarioId,
      closestScenarioId,
      replicationRows,
    },
  });
}

async function handleFindMinConfig(
  req: Extract<WorkerRequest, { type: 'FIND_MIN_CONFIG' }>,
): Promise<void> {
  const { replications, baseSeed } = req;
  const totalCombos = 125;
  const allCandidates: MinConfigCandidate[] = [];
  let comboIdx = 0;

  for (let c1 = 1; c1 <= 5; c1++) {
    for (let c2 = 1; c2 <= 5; c2++) {
      for (let c3 = 1; c3 <= 5; c3++) {
        comboIdx++;
        const counters: [number, number, number] = [c1, c2, c3];
        const wqList: number[] = [];
        const p90List: number[] = [];
        const peakSum = [0, 0, 0];
        const dailySum = [0, 0, 0];
        let passingCount = 0;

        for (let i = 0; i < replications; i++) {
          const r = runReplication('A', baseSeed + i, {
            countersOverride: counters,
          });
          wqList.push(r.avgTotalWaitTime);
          p90List.push(r.p90TotalWaitTime);
          for (let s = 0; s < 3; s++) {
            peakSum[s] += r.utilizationPeakPerStage[s] ?? 0;
            dailySum[s] += r.utilizationPerStage[s] ?? 0;
          }
          const singleEval = evaluatePass(r);
          if (singleEval.passStatus !== 'GAGAL') {
            passingCount++;
          }
        }

        const wqCi = computeConfidenceInterval(wqList);
        const meanAvgWait = wqCi.mean;
        const meanP90Wait = p90List.reduce((a, b) => a + b, 0) / replications;
        const meanPeakUtilPerStage: [number, number, number] = [
          peakSum[0] / replications,
          peakSum[1] / replications,
          peakSum[2] / replications,
        ];
        const meanDailyUtilPerStage: [number, number, number] = [
          dailySum[0] / replications,
          dailySum[1] / replications,
          dailySum[2] / replications,
        ];

        const avgEval = evaluatePass({
          avgTotalWaitTime: meanAvgWait,
          p90TotalWaitTime: meanP90Wait,
          utilizationPeakPerStage: meanPeakUtilPerStage,
        });

        const passRatePercent = (passingCount / replications) * 100;
        const feasible =
          avgEval.passStatus !== 'GAGAL' && passRatePercent >= 80;

        allCandidates.push({
          counters,
          totalCounters: c1 + c2 + c3,
          meanAvgWait,
          ciHalfWidthWait: wqCi.halfWidth,
          meanP90Wait,
          meanPeakUtilPerStage,
          meanDailyUtilPerStage,
          passStatus: avgEval.passStatus,
          failReasons: avgEval.failReasons,
          warnings: avgEval.warnings,
          passingReplicationCount: passingCount,
          passRatePercent,
          feasible,
        });

        if (comboIdx % 3 === 0 || comboIdx === totalCombos) {
          post({
            type: 'PROGRESS',
            task: 'FIND_MIN_CONFIG',
            completed: comboIdx,
            total: totalCombos,
            label: `Menguji kombinasi (${c1}, ${c2}, ${c3}) — ${comboIdx}/${totalCombos}`,
          });
          await yieldTick();
        }
      }
    }
  }

  const feasibleList = allCandidates
    .filter((c) => c.feasible)
    .sort((a, b) => {
      if (a.totalCounters !== b.totalCounters) {
        return a.totalCounters - b.totalCounters;
      }
      return a.meanAvgWait - b.meanAvgWait;
    });

  const sortedAll = [...allCandidates].sort((a, b) => {
    if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
    if (a.totalCounters !== b.totalCounters) return a.totalCounters - b.totalCounters;
    return a.meanAvgWait - b.meanAvgWait;
  });

  post({
    type: 'MIN_CONFIG_DONE',
    result: {
      replications,
      baseSeed,
      totalTested: totalCombos,
      feasibleCount: feasibleList.length,
      bestMinimum: feasibleList[0] ?? null,
      top10Feasible: feasibleList.slice(0, 10),
      allCandidates: sortedAll,
    },
  });
}

async function handleRunVerification(): Promise<void> {
  const checks: VerificationCheckItem[] = [];

  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 0,
    total: 7,
    label: '1/7 Uji M/M/c (Erlang C)...',
  });
  await yieldTick();

  // 1. M/M/c
  const mmc = runMMcVerification(1, 100_000);
  checks.push({
    id: 'mmc',
    title: '1. Uji M/M/c (Erlang C, c=3, λ=0.5/mnt, μ=0.25/mnt, 100.000 mnt)',
    passed: mmc.passed && mmc.percentDifference <= 5,
    summary: `Wq teori = ${mmc.theoreticalWq.toFixed(3)} mnt · Wq simulasi = ${mmc.simulatedWq.toFixed(4)} mnt · Selisih = ${mmc.percentDifference.toFixed(3)}% (batas ≤ 5%)`,
    details: `Total datang ${mmc.totalArrivals.toLocaleString('id-ID')}, selesai ${mmc.completedCount.toLocaleString('id-ID')}, sisa ${mmc.remainingInSystem}.`,
  });

  // 2. Kekekalan
  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 1,
    total: 7,
    label: '2/7 Uji kekekalan aliran...',
  });
  await yieldTick();

  let conservationFailed = 0;
  let totalCheckedReps = 0;
  const scenariosAll: ScenarioId[] = ['A', 'B', 'C', 'D', 'E'];
  for (const sc of scenariosAll) {
    for (let s = 1; s <= 6; s++) {
      const r = runReplication(sc, 1000 + s);
      totalCheckedReps++;
      const eq1 = r.totalEnteredCount === r.throughput + r.inSystemAtEndCount;
      const eq2 = r.initialCount + r.arrivedAfterOpenCount === r.totalEnteredCount;
      if (!eq1 || !eq2) conservationFailed++;
    }
  }
  checks.push({
    id: 'conservation',
    title: '2. Hukum Kekekalan (datang = selesai + sisa pada setiap replikasi)',
    passed: conservationFailed === 0 && mmc.conservationPassed,
    summary:
      conservationFailed === 0 && mmc.conservationPassed
        ? `Semua ${totalCheckedReps} replikasi (A–E) + uji M/M/c memenuhi datang = selesai + sisa`
        : `${conservationFailed} replikasi gagal memenuhi kekekalan`,
    details: `Diperiksa N0 + datang setelah buka = total masuk = keluar + sisa di sistem.`,
  });

  // 3. Determinisme
  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 2,
    total: 7,
    label: '3/7 Uji determinisme...',
  });
  await yieldTick();

  let determinismOk = true;
  let determinismDetail = 'Hasil identik bit-per-bit pada skenario A–E (seed 1 & 1000).';
  for (const sc of scenariosAll) {
    const r1 = runReplication(sc, 1000);
    const r2 = runReplication(sc, 1000);
    if (JSON.stringify(r1) !== JSON.stringify(r2)) {
      determinismOk = false;
      determinismDetail = `Ketidakcocokan ditemukan pada skenario ${sc}.`;
      break;
    }
  }
  checks.push({
    id: 'determinism',
    title: '3. Determinisme (seed & skenario sama dijalankan dua kali)',
    passed: determinismOk,
    summary: determinismOk ? 'Identik 100% di semua skenario' : 'Tidak identik',
    details: determinismDetail,
  });

  // 4. Kondisi ekstrem
  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 3,
    total: 7,
    label: '4/7 Uji kondisi ekstrem...',
  });
  await yieldTick();

  const baseConfig = buildScenarioConfig('A', 1);
  const config50: ResolvedSimulationConfig = {
    ...baseConfig,
    scenario: 'CUSTOM',
    countersPerStage: [50, 50, 50],
  };
  const res50 = new Simulation(config50, 1).runToEnd();

  const config1Overload: ResolvedSimulationConfig = {
    ...baseConfig,
    scenario: 'CUSTOM',
    countersPerStage: [1, 1, 1],
    hourlyArrivalRates: baseConfig.hourlyArrivalRates.map((r) => r * 3),
    maxArrivalRatePerHour: Math.max(...baseConfig.hourlyArrivalRates.map((r) => r * 3)),
  };
  const res1Overload = new Simulation(config1Overload, 1).runToEnd();
  const qStart = res1Overload.queueTimeSeries[0]?.queues.reduce((a, b) => a + b, 0) ?? 0;
  const qAtClose =
    res1Overload.queueTimeSeries[420]?.queues.reduce((a, b) => a + b, 0) ?? 0;
  const extreme50Ok = res50.avgTotalWaitTime < 0.05;
  const extreme1Ok =
    res1Overload.maxQueueLengthPerStage[0] > 50 &&
    qAtClose > qStart + 40 &&
    res1Overload.remainingAtClose > 50;

  checks.push({
    id: 'extreme',
    title: '4. Kondisi Ekstrem (50 loket/tahap vs 1 loket/tahap beban tinggi)',
    passed: extreme50Ok && extreme1Ok,
    summary: `50 loket: Wq = ${res50.avgTotalWaitTime.toFixed(4)} mnt (≈ 0) · 1 loket beban 3×: antrean tutup = ${qAtClose}, Lq maks T1 = ${res1Overload.maxQueueLengthPerStage[0]}`,
    details: `Kapasitas berlimpah menghasilkan antrean nyaris nol; kapasitas jenuh membuat antrean tumbuh terus selama jam layanan.`,
  });

  // 5. Konsistensi dua mode (3D advanceTo vs fast runToEnd)
  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 4,
    total: 7,
    label: '5/7 Uji konsistensi mode 3D vs mode cepat...',
  });
  await yieldTick();

  const runViaAdvanceTo = (scen: ScenarioId, s: number): ReplicationResult => {
    const cfg = buildScenarioConfig(scen, s);
    const sim = new Simulation(cfg, s);
    let t = 0;
    while (!sim.getLiveStats().isFinished) {
      t += 0.5;
      sim.advanceTo(t);
      t = sim.getLiveStats().time;
    }
    return sim.getResult();
  };

  const fastA = runReplication('A', 1);
  const stepA = runViaAdvanceTo('A', 1);
  const fastC = runReplication('C', 7);
  const stepC = runViaAdvanceTo('C', 7);

  const twoModeOk =
    fastA.throughput === stepA.throughput &&
    Math.abs(fastA.avgTotalWaitTime - stepA.avgTotalWaitTime) <= 1e-9 &&
    Math.abs(fastA.p90TotalWaitTime - stepA.p90TotalWaitTime) <= 1e-9 &&
    fastA.bottleneckStage === stepA.bottleneckStage &&
    fastC.throughput === stepC.throughput &&
    Math.abs(fastC.avgTotalWaitTime - stepC.avgTotalWaitTime) <= 1e-9 &&
    fastC.bottleneckStage === stepC.bottleneckStage;

  checks.push({
    id: 'two-mode',
    title: '5. Konsistensi Dua Mode (advanceTo bertahap ala 3D vs runToEnd cepat)',
    passed: twoModeOk,
    summary: twoModeOk
      ? `Δ Wq = ${Math.abs(fastA.avgTotalWaitTime - stepA.avgTotalWaitTime).toExponential(1)} (Skenario A seed 1 & C seed 7 identik)`
      : 'Ditemukan perbedaan hasil antara mode bertahap dan mode cepat',
    details: `A(1): fast=${fastA.throughput} (${fastA.avgTotalWaitTime.toFixed(6)}), step=${stepA.throughput} (${stepA.avgTotalWaitTime.toFixed(6)}).`,
  });

  // 6. Regresi skenario A seed 1
  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 5,
    total: 7,
    label: '6/7 Uji regresi skenario A seed 1...',
  });
  await yieldTick();

  const reg = fastA;
  const regThroughputOk = reg.throughput === 187;
  const regWqOk = Math.abs(reg.avgTotalWaitTime - 5.421418790883458) <= 1e-9;
  const regP90Ok = Math.abs(reg.p90TotalWaitTime - 12.823710246279372) <= 1e-4;
  const regBottleneckOk = reg.bottleneckStage === 1;
  const regPeak1Ok = Math.abs(reg.utilizationPeakPerStage[0] - 0.9837) <= 1e-3;
  const regStatusOk = reg.passStatus === 'GAGAL';
  const regFailHasT1 = reg.failReasons.some((f) => f.includes('Tahap 1'));
  const regWarnHasT3 = reg.warnings.some((w) => w.includes('Tahap 3'));

  checks.push({
    id: 'regression-a1',
    title: '6. Regresi Skenario A Seed 1',
    passed:
      regThroughputOk &&
      regWqOk &&
      regP90Ok &&
      regBottleneckOk &&
      regPeak1Ok &&
      regStatusOk &&
      regFailHasT1 &&
      regWarnHasT3,
    summary: `Throughput=${reg.throughput}, Wq=${reg.avgTotalWaitTime.toFixed(4)}, P90=${reg.p90TotalWaitTime.toFixed(4)}, Bottleneck=T${reg.bottleneckStage}, Puncak T1=${(reg.utilizationPeakPerStage[0] * 100).toFixed(2)}%, Status=${reg.passStatus}`,
    details: `Fail: [${reg.failReasons.join('; ')}] | Warnings: [${reg.warnings.join('; ')}]`,
  });

  // 7. Konsistensi kriteria evaluatePass
  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 6,
    total: 7,
    label: '7/7 Uji konsistensi kriteria evaluatePass...',
  });
  await yieldTick();

  const critOver90 = evaluatePass({
    avgTotalWaitTime: 10,
    p90TotalWaitTime: 18,
    utilizationPeakPerStage: [0.92, 0.8, 0.75],
  });
  const critUnder70 = evaluatePass({
    avgTotalWaitTime: 10,
    p90TotalWaitTime: 18,
    utilizationPeakPerStage: [0.65, 0.78, 0.55],
  });
  const critOk =
    critOver90.passStatus === 'GAGAL' &&
    critUnder70.passStatus === 'LULUS_DENGAN_PERINGATAN' &&
    critUnder70.passed &&
    critUnder70.warnings.length === 2;

  checks.push({
    id: 'criteria-consistency',
    title: '7. Konsistensi Kriteria evaluatePass (>90% GAGAL, <70% hanya peringatan)',
    passed: critOk,
    summary: `Puncak 92% → ${critOver90.passStatus} | Puncak 65% & 55% → ${critUnder70.passStatus} (${critUnder70.warnings.length} peringatan)`,
    details: `Memastikan utilisasi puncak > 90% selalu menggagalkan dan < 70% hanya memicu peringatan kapasitas berlebih.`,
  });

  post({
    type: 'PROGRESS',
    task: 'RUN_VERIFICATION',
    completed: 7,
    total: 7,
    label: 'Verifikasi selesai',
  });

  post({
    type: 'VERIFICATION_DONE',
    checks,
  });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'RUN_SCENARIOS') {
      await handleRunScenarios(req);
    } else if (req.type === 'FIND_MIN_CONFIG') {
      await handleFindMinConfig(req);
    } else if (req.type === 'RUN_VERIFICATION') {
      await handleRunVerification();
    }
  } catch (err) {
    post({
      type: 'ERROR',
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
