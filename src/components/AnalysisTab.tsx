import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Download,
  Flame,
  Play,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  downloadMinConfigCsv,
  downloadPairedTestsCsv,
  downloadPerReplicationCsv,
  downloadScenarioSummaryCsv,
} from '../analysis/csvExport';
import type {
  ConfidenceInterval,
  MinConfigSearchResult,
  ScenarioExperimentBundle,
  VerificationCheckItem,
  WorkerRequest,
  WorkerResponse,
} from '../analysis/types';
import { SIM_CONFIG, type PassStatus, type ScenarioId } from '../sim';
import { AnalysisCharts } from './AnalysisCharts';

const ALL_SCENARIOS: readonly ScenarioId[] = ['A', 'B', 'C', 'D', 'E'];

const SCENARIO_SHORT_NAMES: Record<ScenarioId, string> = {
  A: 'Kondisi saat ini',
  B: '+1 loket bottleneck',
  C: '+1 loket jam puncak',
  D: 'Online (kedatangan -20%)',
  E: 'Layanan dipercepat 15%',
  CUSTOM: 'Kustom',
};

function formatStatusLabel(status: PassStatus): string {
  switch (status) {
    case 'LULUS':
      return 'LULUS';
    case 'LULUS_DENGAN_PERINGATAN':
      return 'LULUS DENGAN PERINGATAN';
    case 'GAGAL':
      return 'GAGAL';
  }
}

function getStatusBadgeClasses(status: PassStatus): string {
  switch (status) {
    case 'LULUS':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'LULUS_DENGAN_PERINGATAN':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    case 'GAGAL':
      return 'border-red-300 bg-red-50 text-red-800';
  }
}

function formatCi(ci: ConfidenceInterval, decimals = 2): string {
  return `${ci.mean.toFixed(decimals)} ± ${ci.halfWidth.toFixed(decimals)}`;
}

function formatPctCi(ci: ConfidenceInterval, decimals = 1): string {
  return `${(ci.mean * 100).toFixed(decimals)}% ± ${(ci.halfWidth * 100).toFixed(decimals)}%`;
}

function formatPValue(p: number): string {
  if (p < 0.0001) return '< 0.0001';
  return p.toFixed(4);
}

export function AnalysisTab() {
  // Parameter eksperimen
  const [replications, setReplications] = useState<number>(
    SIM_CONFIG.defaultReplications,
  );
  const [baseSeed, setBaseSeed] = useState<number>(1000);
  const [selectedScenarios, setSelectedScenarios] = useState<ScenarioId[]>([
    'A',
    'B',
    'C',
    'D',
    'E',
  ]);
  const [baselineCounters, setBaselineCounters] = useState<
    [number, number, number]
  >([...SIM_CONFIG.baselineCounters]);

  // State Web Worker & progres
  const workerRef = useRef<Worker | null>(null);
  const pendingBusyDayRef = useRef<boolean>(false);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
    label: string;
  } | null>(null);
  const [workerError, setWorkerError] = useState<string | null>(null);

  // Hasil komputasi
  const [normalBundle, setNormalBundle] =
    useState<ScenarioExperimentBundle | null>(null);
  const [busyDayBundle, setBusyDayBundle] =
    useState<ScenarioExperimentBundle | null>(null);
  const [minConfigResult, setMinConfigResult] =
    useState<MinConfigSearchResult | null>(null);
  const [verificationChecks, setVerificationChecks] = useState<
    VerificationCheckItem[] | null
  >(null);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const stopWorker = () => {
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsRunning(false);
    setProgress(null);
  };

  const dispatchWorkerTask = (
    req: WorkerRequest,
    isBusyDayRun = false,
  ): void => {
    stopWorker();
    setWorkerError(null);
    pendingBusyDayRef.current = isBusyDayRun;
    setIsRunning(true);
    setProgress({ completed: 0, total: 1, label: 'Memulai Web Worker...' });

    const worker = new Worker(
      new URL('../analysis/analysisWorker.ts', import.meta.url),
      { type: 'module' },
    );
    workerRef.current = worker;

    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data;
      if (msg.type === 'PROGRESS') {
        setProgress({
          completed: msg.completed,
          total: msg.total,
          label: msg.label,
        });
      } else if (msg.type === 'SCENARIOS_DONE') {
        if (pendingBusyDayRef.current) {
          setBusyDayBundle(msg.bundle);
        } else {
          setNormalBundle(msg.bundle);
        }
        worker.terminate();
        workerRef.current = null;
        setIsRunning(false);
        setProgress(null);
      } else if (msg.type === 'MIN_CONFIG_DONE') {
        setMinConfigResult(msg.result);
        worker.terminate();
        workerRef.current = null;
        setIsRunning(false);
        setProgress(null);
      } else if (msg.type === 'VERIFICATION_DONE') {
        setVerificationChecks(msg.checks);
        worker.terminate();
        workerRef.current = null;
        setIsRunning(false);
        setProgress(null);
      } else if (msg.type === 'ERROR') {
        setWorkerError(msg.message);
        worker.terminate();
        workerRef.current = null;
        setIsRunning(false);
        setProgress(null);
      }
    };

    worker.onerror = (err) => {
      setWorkerError(err.message || 'Terjadi galat pada Web Worker.');
      worker.terminate();
      workerRef.current = null;
      setIsRunning(false);
      setProgress(null);
    };

    worker.postMessage(req);
  };

  const clampedReplications = Math.max(2, Math.min(200, Math.round(replications)));

  const handleToggleScenario = (sc: ScenarioId) => {
    setSelectedScenarios((prev) => {
      if (prev.includes(sc)) {
        return prev.length > 1 ? prev.filter((x) => x !== sc) : prev;
      }
      return ALL_SCENARIOS.filter((x) => x === sc || prev.includes(x));
    });
  };

  const handleBaselineCounterChange = (idx: 0 | 1 | 2, delta: number) => {
    setBaselineCounters((prev) => {
      const next: [number, number, number] = [...prev] as [
        number,
        number,
        number,
      ];
      next[idx] = Math.max(1, Math.min(5, next[idx] + delta));
      return next;
    });
  };

  const handleRunNormalScenarios = () => {
    dispatchWorkerTask(
      {
        type: 'RUN_SCENARIOS',
        replications: clampedReplications,
        baseSeed,
        scenarios: selectedScenarios,
        baselineCounters,
        arrivalMultiplier: 1.0,
      },
      false,
    );
  };

  const handleRunBusyDaySensitivity = () => {
    dispatchWorkerTask(
      {
        type: 'RUN_SCENARIOS',
        replications: clampedReplications,
        baseSeed,
        scenarios: selectedScenarios,
        baselineCounters,
        arrivalMultiplier: 1.3,
      },
      true,
    );
  };

  const handleFindMinConfig = () => {
    dispatchWorkerTask({
      type: 'FIND_MIN_CONFIG',
      replications: clampedReplications,
      baseSeed,
    });
  };

  const handleRunVerification = () => {
    dispatchWorkerTask({ type: 'RUN_VERIFICATION' });
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Catatan Permanen */}
      <section className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
            Analisis Multi-Replikasi &amp; Optimasi Loket SAMSAT
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Eksperimen komparatif dengan Common Random Numbers di Web Worker tanpa render 3D. Evaluasi kelulusan bersumber tunggal dari{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">
              evaluatePass
            </code>
            .
          </p>
        </div>

        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900">
          Parameter masih perkiraan awal; hasil belum tervalidasi dengan data lapangan.
        </div>
      </section>

      {/* Panel Kontrol Eksperimen */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold text-slate-900">Konfigurasi Eksperimen</h2>

        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Jumlah Replikasi & Seed Dasar */}
          <div className="grid grid-cols-2 gap-3 md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700">
              <span>Jumlah Replikasi (2–200)</span>
              <input
                type="number"
                min={2}
                max={200}
                value={replications}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setReplications(Number.isFinite(v) ? Math.max(2, Math.min(200, v)) : 30);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              <span>Seed Dasar</span>
              <input
                type="number"
                min={1}
                max={999999}
                value={baseSeed}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setBaseSeed(Number.isFinite(v) && v >= 1 ? v : 1000);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>
          </div>

          {/* Pilihan Skenario */}
          <div className="md:col-span-4">
            <span className="block text-xs font-semibold text-slate-700">
              Skenario Diuji (Common Random Numbers)
            </span>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {ALL_SCENARIOS.map((sc) => {
                const checked = selectedScenarios.includes(sc);
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => handleToggleScenario(sc)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      checked
                        ? 'border-sky-700 bg-sky-50 text-sky-900'
                        : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Skenario {sc}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Konfigurasi Loket Baseline */}
          <div className="md:col-span-4">
            <span className="block text-xs font-semibold text-slate-700">
              Loket Baseline (c1, c2, c3)
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {([0, 1, 2] as const).map((idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5"
                >
                  <span className="text-[11px] font-medium text-slate-600">
                    c{idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={baselineCounters[idx] <= 1}
                      onClick={() => handleBaselineCounterChange(idx, -1)}
                      className="h-5 w-5 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-4 text-center font-mono text-xs font-bold tabular-nums">
                      {baselineCounters[idx]}
                    </span>
                    <button
                      type="button"
                      disabled={baselineCounters[idx] >= 5}
                      onClick={() => handleBaselineCounterChange(idx, 1)}
                      className="h-5 w-5 rounded border border-slate-300 bg-white font-mono text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Tombol Aksi */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunNormalScenarios}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Play className="h-3.5 w-3.5" />
            Jalankan semua skenario
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={handleFindMinConfig}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Search className="h-3.5 w-3.5" />
            Cari konfigurasi minimum
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunBusyDaySensitivity}
            className="inline-flex items-center gap-2 rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Flame className="h-3.5 w-3.5" />
            Hari sangat sibuk (kedatangan ×1.3)
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={handleRunVerification}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Jalankan verifikasi (1–7)
          </button>
        </div>

        {/* Progress Bar & Tombol Batal */}
        {isRunning && progress && (
          <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-sky-900">{progress.label}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold tabular-nums text-sky-900">
                  {progressPct}% ({progress.completed}/{progress.total})
                </span>
                <button
                  type="button"
                  onClick={stopWorker}
                  className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-sky-200">
              <div
                className="h-full bg-sky-700 transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {workerError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
            Galat Worker: {workerError}
          </div>
        )}
      </section>

      {/* Hasil Eksperimen Skenario */}
      {normalBundle && (
        <>
          {/* Banner Skenario Terbaik / Tidak Ada yang Lulus */}
          <section
            className={`rounded-xl border p-4 ${
              normalBundle.bestScenarioId
                ? 'border-emerald-300 bg-emerald-50/70'
                : 'border-red-300 bg-red-50/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Award
                  className={`mt-0.5 h-5 w-5 shrink-0 ${
                    normalBundle.bestScenarioId
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                />
                <div>
                  {normalBundle.bestScenarioId ? (
                    <>
                      <div className="text-sm font-bold text-emerald-900">
                        Skenario Terbaik: Skenario {normalBundle.bestScenarioId} (
                        {SCENARIO_SHORT_NAMES[normalBundle.bestScenarioId]})
                      </div>
                      <p className="mt-0.5 text-xs text-emerald-800">
                        Dipilih dari skenario yang LULUS / LULUS DENGAN PERINGATAN berdasarkan % replikasi lulus tertinggi, total loket paling sedikit, lalu Wq rata-rata terendah. Tahap bottleneck Skenario A (dari rata-rata utilisasi jam puncak): Tahap {normalBundle.bottleneckStageA}.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-bold text-red-900">
                        Tidak ada skenario yang lulus
                        {normalBundle.closestScenarioId
                          ? ` · Paling mendekati: Skenario ${normalBundle.closestScenarioId} (${SCENARIO_SHORT_NAMES[normalBundle.closestScenarioId]})`
                          : ''}
                      </div>
                      <p className="mt-0.5 text-xs text-red-800">
                        Semua skenario yang diuji berstatus GAGAL pada rata-rata antar replikasi. Tahap bottleneck Skenario A (jam puncak): Tahap {normalBundle.bottleneckStageA}.
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Ekspor CSV Eksperimen */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => downloadPerReplicationCsv(normalBundle)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Per Replikasi
                </button>
                <button
                  type="button"
                  onClick={() => downloadScenarioSummaryCsv(normalBundle)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Ringkasan &amp; CI
                </button>
                {normalBundle.pairedTests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadPairedTestsCsv(normalBundle)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV Uji Berpasangan
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Tabel Perbandingan Skenario (dengan CI 95% t-Student) */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Tabel Perbandingan Skenario (Rata-rata ± CI 95%, df ={' '}
                  {normalBundle.replications - 1})
                </h2>
                <p className="text-xs text-slate-500">
                  Utilisasi jam puncak (08.00–11.00): merah &gt; 90%, hijau 70–90%, kuning &lt; 70% (peringatan). Utilisasi harian berwarna abu-abu sebagai informasi.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3 py-2.5 font-semibold">Skenario</th>
                    <th className="px-2.5 py-2.5 font-semibold">Status &amp; Alasan</th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      % Rep. Lulus
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Wq Rata-rata (mnt)
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Wq P90 (mnt)
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Waktu Total (mnt)
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Lq Maks T1 / T2 / T3
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Util. Jam Puncak (T1 / T2 / T3)
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Util. Harian Info (T1 / T2 / T3)
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Throughput
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Lembur (mnt)
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold">
                      Layanan ≤ 20 mnt
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {normalBundle.summaries.map((s) => {
                    const isBest = normalBundle.bestScenarioId === s.scenario;
                    const isClosest =
                      !normalBundle.bestScenarioId &&
                      normalBundle.closestScenarioId === s.scenario;

                    return (
                      <tr
                        key={s.scenario}
                        className={
                          isBest
                            ? 'bg-emerald-50/40'
                            : isClosest
                              ? 'bg-amber-50/40'
                              : undefined
                        }
                      >
                        <td className="px-3 py-3 align-top">
                          <div className="flex items-center gap-1.5 font-bold text-slate-900">
                            <span>Skenario {s.scenario}</span>
                            {isBest && (
                              <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                TERBAIK
                              </span>
                            )}
                            {isClosest && (
                              <span className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                TERDEKAT
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {SCENARIO_SHORT_NAMES[s.scenario]}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-600">
                            Loket ({s.countersPerStage.join(', ')})
                            {s.hasDynamicPeakCounter ? ' +1 dinamis' : ''}
                          </div>
                        </td>

                        <td className="px-2.5 py-3 align-top max-w-[230px]">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${getStatusBadgeClasses(
                              s.passStatus,
                            )}`}
                          >
                            {formatStatusLabel(s.passStatus)}
                          </span>
                          {s.failReasons.length > 0 && (
                            <ul className="mt-1 space-y-0.5 text-[11px] text-red-700">
                              {s.failReasons.map((r, i) => (
                                <li key={i}>• {r}</li>
                              ))}
                            </ul>
                          )}
                          {s.warnings.length > 0 && (
                            <ul className="mt-1 space-y-0.5 text-[11px] text-amber-800">
                              {s.warnings.map((w, i) => (
                                <li key={i}>• {w}</li>
                              ))}
                            </ul>
                          )}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono font-bold tabular-nums">
                          <span
                            className={
                              s.passRatePercent >= 80
                                ? 'text-emerald-700'
                                : s.passRatePercent >= 50
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }
                          >
                            {s.passRatePercent.toFixed(1)}%
                          </span>
                          <div className="text-[10px] font-normal text-slate-500">
                            ({s.passingReplicationCount}/{s.replications})
                          </div>
                        </td>

                        <td
                          className={`px-2.5 py-3 text-right align-top font-mono tabular-nums ${
                            s.wqAvg.mean <= 20
                              ? 'font-semibold text-slate-900'
                              : 'font-bold text-red-700'
                          }`}
                        >
                          {formatCi(s.wqAvg, 2)}
                        </td>

                        <td
                          className={`px-2.5 py-3 text-right align-top font-mono tabular-nums ${
                            s.wqP90.mean <= 35
                              ? 'font-semibold text-slate-900'
                              : 'font-bold text-red-700'
                          }`}
                        >
                          {formatCi(s.wqP90, 2)}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono tabular-nums text-slate-800">
                          {formatCi(s.timeInSystem, 2)}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono text-[11px] tabular-nums text-slate-700">
                          {s.maxQueuePerStage.map((q, idx) => (
                            <div key={idx}>
                              T{idx + 1}: {formatCi(q, 1)}
                            </div>
                          ))}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono text-[11px] tabular-nums">
                          {s.utilizationPeakPerStage.map((u, idx) => {
                            const color =
                              u.mean > 0.9
                                ? 'font-bold text-red-700'
                                : u.mean < 0.7
                                  ? 'font-semibold text-amber-700'
                                  : 'font-semibold text-emerald-700';
                            return (
                              <div key={idx} className={color}>
                                T{idx + 1}: {formatPctCi(u, 1)}
                              </div>
                            );
                          })}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono text-[11px] tabular-nums text-slate-500">
                          {s.utilizationDailyPerStage.map((u, idx) => (
                            <div key={idx}>
                              T{idx + 1}: {formatPctCi(u, 1)}
                            </div>
                          ))}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono tabular-nums text-slate-800">
                          {formatCi(s.throughput, 1)}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono tabular-nums text-slate-800">
                          {formatCi(s.overtime, 1)}
                        </td>

                        <td className="px-2.5 py-3 text-right align-top font-mono tabular-nums text-slate-800">
                          {formatCi(s.pctWaitWithin20Min, 1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Uji Statistik Berpasangan (Paired t-test dengan koreksi Bonferroni) */}
          {normalBundle.pairedTests.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Uji Statistik Berpasangan Terhadap Skenario A (Paired t-test, CRN)
                </h2>
                <p className="text-xs text-slate-500">
                  Nilai-p dihitung dari CDF distribusi t Student lewat regularized incomplete beta. Signifikan jika p &lt; 0.0125 (koreksi Bonferroni α = 0.05 / 4). Tahap bottleneck yang diuji: Tahap {normalBundle.bottleneckStageA}.
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2.5 font-semibold">Perbandingan</th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        Selisih Wq (mnt)
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        CI 95% Selisih Wq
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        p-value Wq
                      </th>
                      <th className="px-3 py-2.5 text-center font-semibold">
                        Sig. Wq
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        Selisih Util. Puncak Bottleneck
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        CI 95% Selisih Util.
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold">
                        p-value Util.
                      </th>
                      <th className="px-3 py-2.5 text-center font-semibold">
                        Sig. Util.
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {normalBundle.pairedTests.map((pt) => (
                      <tr key={pt.scenario}>
                        <td className="px-3 py-2.5 font-sans font-bold text-slate-900">
                          {pt.scenario} vs A
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-semibold ${
                            pt.wqDiff.meanDiff < 0
                              ? 'text-emerald-700'
                              : pt.wqDiff.meanDiff > 0
                                ? 'text-red-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {pt.wqDiff.meanDiff >= 0 ? '+' : ''}
                          {pt.wqDiff.meanDiff.toFixed(3)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700">
                          [{pt.wqDiff.ciLow.toFixed(3)}, {pt.wqDiff.ciHigh.toFixed(3)}]
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700">
                          {formatPValue(pt.wqDiff.pValue)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-sans">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                              pt.wqDiff.significantBonferroni
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {pt.wqDiff.significantBonferroni
                              ? 'Signifikan'
                              : 'Tidak'}
                          </span>
                        </td>

                        <td
                          className={`px-3 py-2.5 text-right font-semibold ${
                            pt.bottleneckPeakUtilDiff.meanDiff < 0
                              ? 'text-emerald-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {pt.bottleneckPeakUtilDiff.meanDiff >= 0 ? '+' : ''}
                          {(pt.bottleneckPeakUtilDiff.meanDiff * 100).toFixed(2)}%
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700">
                          [{(pt.bottleneckPeakUtilDiff.ciLow * 100).toFixed(2)}%,{' '}
                          {(pt.bottleneckPeakUtilDiff.ciHigh * 100).toFixed(2)}%]
                        </td>
                        <td className="px-3 py-2.5 text-right text-slate-700">
                          {formatPValue(pt.bottleneckPeakUtilDiff.pValue)}
                        </td>
                        <td className="px-3 py-2.5 text-center font-sans">
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${
                              pt.bottleneckPeakUtilDiff.significantBonferroni
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {pt.bottleneckPeakUtilDiff.significantBonferroni
                              ? 'Signifikan'
                              : 'Tidak'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 5 Grafik Analisis */}
          <AnalysisCharts summaries={normalBundle.summaries} />
        </>
      )}

      {/* Sensitivitas Hari Sangat Sibuk (1.3x) */}
      {busyDayBundle && (
        <section className="rounded-xl border border-amber-300 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Uji Sensitivitas: Hari Sangat Sibuk (Kedatangan × 1.3)
              </h2>
              <p className="text-xs text-slate-500">
                Membandingkan status kelulusan tiap skenario pada beban kedatangan +30% terhadap kondisi normal (N = {busyDayBundle.replications}, bottleneck Skenario A sibuk: Tahap {busyDayBundle.bottleneckStageA}).
              </p>
            </div>
            <button
              type="button"
              onClick={() => downloadPerReplicationCsv(busyDayBundle)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              CSV Hari Sibuk
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 font-semibold">Skenario</th>
                  <th className="px-3 py-2 font-semibold">Status Normal (1.0×)</th>
                  <th className="px-3 py-2 font-semibold">Status Hari Sibuk (1.3×)</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    Wq Normal → Sibuk (mnt)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    % Lulus Normal → Sibuk
                  </th>
                  <th className="px-3 py-2 font-semibold">Dampak Ketahanan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {busyDayBundle.summaries.map((busyS) => {
                  const normS = normalBundle?.summaries.find(
                    (x) => x.scenario === busyS.scenario,
                  );
                  const stillPasses = busyS.passStatus !== 'GAGAL';
                  return (
                    <tr key={busyS.scenario}>
                      <td className="px-3 py-2.5 font-bold text-slate-900">
                        Skenario {busyS.scenario} ({busyS.countersPerStage.join(', ')})
                      </td>
                      <td className="px-3 py-2.5">
                        {normS ? (
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${getStatusBadgeClasses(
                              normS.passStatus,
                            )}`}
                          >
                            {formatStatusLabel(normS.passStatus)}
                          </span>
                        ) : (
                          <span className="text-slate-400">Belum dijalankan</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${getStatusBadgeClasses(
                            busyS.passStatus,
                          )}`}
                        >
                          {formatStatusLabel(busyS.passStatus)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {normS ? `${normS.wqAvg.mean.toFixed(2)} → ` : ''}
                        <span
                          className={
                            busyS.wqAvg.mean <= 20
                              ? 'font-semibold text-slate-900'
                              : 'font-bold text-red-700'
                          }
                        >
                          {busyS.wqAvg.mean.toFixed(2)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {normS ? `${normS.passRatePercent.toFixed(1)}% → ` : ''}
                        <span
                          className={
                            busyS.passRatePercent >= 80
                              ? 'font-bold text-emerald-700'
                              : 'font-bold text-red-700'
                          }
                        >
                          {busyS.passRatePercent.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {stillPasses ? (
                          <span className="font-semibold text-emerald-700">
                            Tetap bertahan ({formatStatusLabel(busyS.passStatus)})
                          </span>
                        ) : normS && normS.passStatus !== 'GAGAL' ? (
                          <span className="font-semibold text-red-700">
                            Turun menjadi GAGAL ({busyS.failReasons[0] ?? 'melebihi batas'})
                          </span>
                        ) : (
                          <span className="text-red-700">
                            Gagal ({busyS.failReasons[0] ?? 'melebihi batas'})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Hasil Pencarian Konfigurasi Minimum (125 kombinasi) */}
      {minConfigResult && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Pencarian Konfigurasi Loket Minimum (125 Kombinasi 1–5 per Tahap)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Syarat layak: status rata-rata TIDAK GAGAL (LULUS atau LULUS DENGAN PERINGATAN) dan % replikasi lulus ≥ 80% pada N = {minConfigResult.replications} replikasi (seed dasar {minConfigResult.baseSeed}). Ditemukan {minConfigResult.feasibleCount} dari {minConfigResult.totalTested} kombinasi yang layak.
              </p>
            </div>

            <button
              type="button"
              onClick={() => downloadMinConfigCsv(minConfigResult)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              CSV 125 Kombinasi
            </button>
          </div>

          {minConfigResult.bestMinimum ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-emerald-800">
                      Konfigurasi Minimum Terbaik
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold text-emerald-950">
                      ({minConfigResult.bestMinimum.counters.join(', ')}) — Total{' '}
                      {minConfigResult.bestMinimum.totalCounters} loket
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs text-emerald-900">
                    <div>
                      Status: {formatStatusLabel(minConfigResult.bestMinimum.passStatus)}
                    </div>
                    <div>
                      % Lulus: {minConfigResult.bestMinimum.passRatePercent.toFixed(1)}% · Wq:{' '}
                      {minConfigResult.bestMinimum.meanAvgWait.toFixed(2)} mnt
                    </div>
                  </div>
                </div>
                {minConfigResult.bestMinimum.warnings.length > 0 && (
                  <div className="mt-2 text-xs text-amber-900">
                    Peringatan kapasitas berlebih:{' '}
                    {minConfigResult.bestMinimum.warnings.join(' · ')}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2 font-semibold">#</th>
                      <th className="px-3 py-2 font-semibold">Konfigurasi (c1,c2,c3)</th>
                      <th className="px-3 py-2 text-right font-semibold">Total Loket</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                      <th className="px-3 py-2 text-right font-semibold">% Lulus</th>
                      <th className="px-3 py-2 text-right font-semibold">Wq Rata-rata</th>
                      <th className="px-3 py-2 text-right font-semibold">Wq P90</th>
                      <th className="px-3 py-2 text-right font-semibold">
                        Util. Puncak (T1 / T2 / T3)
                      </th>
                      <th className="px-3 py-2 font-semibold">
                        Peringatan Kapasitas Berlebih
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {minConfigResult.top10Feasible.map((c, idx) => (
                      <tr
                        key={c.counters.join('-')}
                        className={idx === 0 ? 'bg-emerald-50/40' : undefined}
                      >
                        <td className="px-3 py-2 font-mono font-semibold text-slate-700">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-slate-900">
                          ({c.counters.join(', ')})
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                          {c.totalCounters}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[10px] font-bold ${getStatusBadgeClasses(
                              c.passStatus,
                            )}`}
                          >
                            {formatStatusLabel(c.passStatus)}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-emerald-700">
                          {c.passRatePercent.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                          {c.meanAvgWait.toFixed(2)} ± {c.ciHalfWidthWait.toFixed(2)} mnt
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                          {c.meanP90Wait.toFixed(2)} mnt
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {c.meanPeakUtilPerStage.map((u, sIdx) => (
                            <span
                              key={sIdx}
                              className={`ml-1.5 ${
                                u > 0.9
                                  ? 'text-red-700 font-bold'
                                  : u < 0.7
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-emerald-700 font-semibold'
                              }`}
                            >
                              T{sIdx + 1}:{(u * 100).toFixed(1)}%
                            </span>
                          ))}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-amber-800">
                          {c.warnings.length > 0 ? c.warnings.join('; ') : 'Tidak ada'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              <div>
                <div className="font-bold">
                  Tidak ada konfigurasi yang layak pada rentang 1–5 loket per tahap.
                </div>
                <p className="mt-0.5">
                  Dari 125 kombinasi yang diuji, tidak ada kombinasi yang memenuhi syarat status rata-rata tidak GAGAL dan % replikasi lulus ≥ 80%. Anda tetap dapat mengunduh CSV 125 kombinasi untuk melihat rinciannya.
                </p>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Hasil Verifikasi 1-7 */}
      {verificationChecks && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Hasil Uji Verifikasi Mesin Simulasi (7 Kriteria)
              </h2>
              <p className="text-xs text-slate-500">
                Dijalankan langsung terhadap mesin di{' '}
                <code className="rounded bg-slate-100 px-1 py-0.5">src/sim/</code> dalam mode cepat &amp; mode bertahap.
              </p>
            </div>
            <span
              className={`rounded-lg border px-3 py-1 font-mono text-xs font-bold ${
                verificationChecks.every((c) => c.passed)
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-red-300 bg-red-50 text-red-800'
              }`}
            >
              {verificationChecks.filter((c) => c.passed).length}/
              {verificationChecks.length} LULUS
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {verificationChecks.map((item) => (
              <div
                key={item.id}
                className={`rounded-lg border p-3.5 ${
                  item.passed
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-red-200 bg-red-50/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    {item.passed ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
                    )}
                    <h3 className="text-xs font-bold text-slate-900">
                      {item.title}
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                      item.passed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-red-600 text-white'
                    }`}
                  >
                    {item.passed ? 'LULUS' : 'GAGAL'}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] font-medium text-slate-800">
                  {item.summary}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">{item.details}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
