/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assetManager } from './assets';
import {
  buildScenarioConfig,
  evaluatePass,
  runMMcVerification,
  runReplication,
  SIM_CONFIG,
  Simulation,
  type AdvancedSimParams,
  type LiveSimStats,
  type MMcVerificationResult,
  type PassStatus,
  type ReplicationResult,
  type ScenarioId,
} from './sim';
import { SceneActorStore } from './scene/actorStore';
import { formatSimClock, type CameraPresetId } from './scene/layout';
import { PeakTimeStrip } from './scene/PeakTimeStrip';
import { SamsatCanvas } from './scene/SamsatCanvas';
import type { QualityLevel } from './scene/vehicleVariants';
import { AnalysisTab } from './components/AnalysisTab';
import { AssetCreditsModal } from './components/AssetCreditsModal';
import { AssetPanel } from './components/AssetPanel';
import { ControlPanel } from './components/ControlPanel';
import {
  EventLogPanel,
  formatSimEventToLogEntry,
  type EventLogEntry,
} from './components/EventLogPanel';
import { FinalSummaryModal } from './components/FinalSummaryModal';
import { LiveDashboard } from './components/LiveDashboard';

const STAGE_NAMES = [
  'Pemeriksaan Berkas',
  'Penetapan & Pembayaran Pajak',
  'Pengesahan & Penyerahan STNK',
] as const;

interface RegressionReport {
  passed: boolean;
  throughputOk: boolean;
  avgWaitOk: boolean;
  p90WaitOk: boolean;
  bottleneckOk: boolean;
  passStatusOk: boolean;
  actual: ReplicationResult;
  expected: ReplicationResult;
  avgWaitDiff: number;
  p90WaitDiff: number;
}

interface LogSnapshot {
  totalCount: number;
  recentEntries: EventLogEntry[];
}

function getDefaultAdvancedParams(): AdvancedSimParams {
  return {
    hourlyArrivalRates: [...SIM_CONFIG.hourlyArrivalRates],
    stageMeanServiceMinutes: [...SIM_CONFIG.stageMeanServiceMinutes],
    serviceCV: SIM_CONFIG.serviceCV,
    incompleteDocProbability: SIM_CONFIG.incompleteDocProbability,
    incompleteDocExtraMeanMinutes: SIM_CONFIG.incompleteDocExtraMeanMinutes,
    initialQueueMean: SIM_CONFIG.initialQueueMean,
  };
}

function areAdvancedParamsModified(params: AdvancedSimParams): boolean {
  if (params.serviceCV !== SIM_CONFIG.serviceCV) return true;
  if (params.incompleteDocProbability !== SIM_CONFIG.incompleteDocProbability) return true;
  if (params.incompleteDocExtraMeanMinutes !== SIM_CONFIG.incompleteDocExtraMeanMinutes) return true;
  if (params.initialQueueMean !== SIM_CONFIG.initialQueueMean) return true;
  for (let i = 0; i < SIM_CONFIG.hourlyArrivalRates.length; i++) {
    if (params.hourlyArrivalRates[i] !== SIM_CONFIG.hourlyArrivalRates[i]) return true;
  }
  for (let i = 0; i < SIM_CONFIG.stageMeanServiceMinutes.length; i++) {
    if (params.stageMeanServiceMinutes[i] !== SIM_CONFIG.stageMeanServiceMinutes[i]) return true;
  }
  return false;
}

function formatPassStatusLabel(status: PassStatus): string {
  switch (status) {
    case 'LULUS':
      return 'LULUS';
    case 'LULUS_DENGAN_PERINGATAN':
      return 'LULUS dengan peringatan';
    case 'GAGAL':
      return 'GAGAL';
  }
}

function getPassStatusColors(status: PassStatus): {
  text: string;
  container: string;
} {
  switch (status) {
    case 'LULUS':
      return {
        text: 'text-emerald-700',
        container: 'border-emerald-200 bg-emerald-50 text-emerald-900',
      };
    case 'LULUS_DENGAN_PERINGATAN':
      return {
        text: 'text-amber-700',
        container: 'border-amber-200 bg-amber-50 text-amber-900',
      };
    case 'GAGAL':
      return {
        text: 'text-red-700',
        container: 'border-red-200 bg-red-50 text-red-900',
      };
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'3d' | 'analysis' | 'verification'>('3d');

  // State simulasi & kontrol
  const [scenario, setScenario] = useState<ScenarioId>('A');
  const [seed, setSeed] = useState<number>(1);
  const [speed, setSpeed] = useState<number>(5);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMaxSpeed, setIsMaxSpeed] = useState<boolean>(false);
  const [advancedParams, setAdvancedParams] = useState<AdvancedSimParams>(getDefaultAdvancedParams);
  const [counters, setCounters] = useState<number[]>(() => [...SIM_CONFIG.baselineCounters]);
  const [isCustomCounters, setIsCustomCounters] = useState<boolean>(false);

  const [presetId, setPresetId] = useState<CameraPresetId>('eksterior');
  const [presetTrigger, setPresetTrigger] = useState<number>(0);
  const isWalkMode = presetId === 'jelajah' || presetId === 'masuk-gedung';

  // State aset & kualitas tampilan 3D
  const [assetUiRevision, setAssetUiRevision] = useState<number>(0);
  const [selectedHdri, setSelectedHdri] = useState<string>(
    () => assetManager.getHdriPaths()[0] ?? 'sky',
  );
  const [quality, setQuality] = useState<QualityLevel>('sedang');
  const [parkingDensity, setParkingDensity] = useState<number>(1.0);
  const [shadowsEnabled, setShadowsEnabled] = useState<boolean>(true);
  const [showNavGraph, setShowNavGraph] = useState<boolean>(false);
  const [showFootLines, setShowFootLines] = useState<boolean>(false);
  const [showHumanGallery, setShowHumanGallery] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [selectedCitizenId, setSelectedCitizenId] = useState<number | null>(null);
  const [creditsModalOpen, setCreditsModalOpen] = useState<boolean>(false);

  useEffect(() => {
    return assetManager.subscribe(() => {
      setAssetUiRevision((r) => r + 1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'g' || e.key === 'G') {
        setShowFootLines((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hdriOptions = useMemo(() => {
    void assetUiRevision;
    return assetManager
      .getRecords()
      .filter((r) => r.effectiveRole === 'hdri:environment' && r.status !== 'Error')
      .map((r) => ({ path: r.path, label: r.name }));
  }, [assetUiRevision]);

  const speedRef = useRef<number>(speed);
  speedRef.current = speed;
  const isMaxSpeedRef = useRef<boolean>(isMaxSpeed);
  isMaxSpeedRef.current = isMaxSpeed;
  const regressionPendingRef = useRef<boolean>(false);

  // Log kejadian disimpan di ref agar tidak membebani render per frame
  const eventLogRef = useRef<EventLogEntry[]>([]);
  const nextLogIdRef = useRef<number>(1);

  const actorStore = useMemo(() => new SceneActorStore(), []);

  const createSimulation = useCallback(
    (
      scen: ScenarioId,
      s: number,
      countersOverride?: number[],
      exactCountersOverride?: boolean,
      advParams?: AdvancedSimParams,
    ) => {
      const advModified = advParams ? areAdvancedParamsModified(advParams) : false;
      const config = buildScenarioConfig(scen, s, {
        countersOverride,
        exactCountersOverride,
        advancedOverrides: advModified ? advParams : undefined,
      });

      actorStore.reset(s, config.countersPerStage);
      eventLogRef.current = [];
      nextLogIdRef.current = 1;

      const sim = new Simulation(config, s, (ev) => {
        actorStore.handleSimEvent(ev, isMaxSpeedRef.current ? 60 : speedRef.current);
        eventLogRef.current.push(
          formatSimEventToLogEntry(nextLogIdRef.current++, ev),
        );
      });
      actorStore.stepVisualSimulation(0, 0, speedRef.current);
      return sim;
    },
    [actorStore],
  );

  const initialSim = useMemo(() => createSimulation('A', 1), [createSimulation]);
  const simRef = useRef<Simulation>(initialSim);
  const tSimRef = useRef<number>(0);
  const liveStatsRef = useRef<LiveSimStats>(initialSim.getLiveStats());

  // State 3D cepat (0.12s) dan state Dasbor Waktu Nyata (1.0s)
  const [liveStats, setLiveStats] = useState<LiveSimStats>(() => initialSim.getLiveStats());
  const [dashboardStats, setDashboardStats] = useState<LiveSimStats>(() =>
    initialSim.getLiveStats(),
  );
  const [logSnapshot, setLogSnapshot] = useState<LogSnapshot>(() => ({
    totalCount: eventLogRef.current.length,
    recentEntries: eventLogRef.current.slice(-50).reverse(),
  }));

  const [actorVersion, setActorVersion] = useState<number>(() => actorStore.actorListVersion);
  const [regressionReport, setRegressionReport] = useState<RegressionReport | null>(null);
  const [summaryResult, setSummaryResult] = useState<ReplicationResult | null>(null);
  const [summaryModalOpen, setSummaryModalOpen] = useState<boolean>(false);

  // State tab Verifikasi M/M/c & JSON
  const [scenarioAResult, setScenarioAResult] = useState<ReplicationResult | null>(null);
  const [mmcResult, setMmcResult] = useState<MMcVerificationResult | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const isAdvancedModified = useMemo(
    () => areAdvancedParamsModified(advancedParams),
    [advancedParams],
  );

  const autoCounters = useMemo(() => {
    return buildScenarioConfig(scenario, seed, {
      advancedOverrides: isAdvancedModified ? advancedParams : undefined,
    }).countersPerStage;
  }, [scenario, seed, advancedParams, isAdvancedModified]);

  const syncLogSnapshot = useCallback(() => {
    setLogSnapshot({
      totalCount: eventLogRef.current.length,
      recentEntries: eventLogRef.current.slice(-50).reverse(),
    });
  }, []);

  const resetSimulation = useCallback(
    (
      nextScenario: ScenarioId,
      nextSeed: number,
      nextCounters: number[] | undefined,
      exactCounters: boolean,
      nextAdv: AdvancedSimParams,
      autoPlay = false,
      maxSpeedMode = false,
    ) => {
      const freshSim = createSimulation(
        nextScenario,
        nextSeed,
        nextCounters,
        exactCounters,
        nextAdv,
      );
      simRef.current = freshSim;
      tSimRef.current = 0;
      const freshStats = freshSim.getLiveStats();
      liveStatsRef.current = freshStats;
      setLiveStats(freshStats);
      setDashboardStats(freshStats);
      syncLogSnapshot();
      setActorVersion(actorStore.actorListVersion);
      setSelectedCitizenId(null);
      setSummaryResult(null);
      setSummaryModalOpen(false);
      setIsMaxSpeed(maxSpeedMode);
      isMaxSpeedRef.current = maxSpeedMode;
      setIsPlaying(autoPlay);
    },
    [actorStore, createSimulation, syncLogSnapshot],
  );

  const handleDashboardTick = useCallback(
    (stats: LiveSimStats) => {
      setDashboardStats(stats);
      syncLogSnapshot();
    },
    [syncLogSnapshot],
  );

  const handleScenarioChange = (nextScenario: ScenarioId) => {
    regressionPendingRef.current = false;
    setRegressionReport(null);
    setScenario(nextScenario);
    const nextAuto = buildScenarioConfig(nextScenario, seed, {
      advancedOverrides: isAdvancedModified ? advancedParams : undefined,
    }).countersPerStage;
    setCounters(nextAuto);
    setIsCustomCounters(false);
    resetSimulation(
      nextScenario,
      seed,
      undefined,
      false,
      advancedParams,
      false,
      false,
    );
  };

  const handleCounterChange = (stageIndex: number, delta: number) => {
    regressionPendingRef.current = false;
    setRegressionReport(null);
    const next = [...counters];
    const current = next[stageIndex] ?? 1;
    next[stageIndex] = Math.max(
      SIM_CONFIG.minCountersPerStage,
      Math.min(SIM_CONFIG.maxCountersPerStage, current + delta),
    );
    const matchesAuto = next.every((v, i) => v === autoCounters[i]);
    const nextCustom = !matchesAuto;
    setCounters(next);
    setIsCustomCounters(nextCustom);
    resetSimulation(
      scenario,
      seed,
      nextCustom ? next : undefined,
      nextCustom,
      advancedParams,
      false,
      false,
    );
  };

  const handleResetCountersToScenario = () => {
    regressionPendingRef.current = false;
    setRegressionReport(null);
    setCounters([...autoCounters]);
    setIsCustomCounters(false);
    resetSimulation(
      scenario,
      seed,
      undefined,
      false,
      advancedParams,
      false,
      false,
    );
  };

  const handleSeedChange = (nextSeed: number) => {
    regressionPendingRef.current = false;
    setRegressionReport(null);
    setSeed(nextSeed);
    const nextAuto = buildScenarioConfig(scenario, nextSeed, {
      advancedOverrides: isAdvancedModified ? advancedParams : undefined,
    }).countersPerStage;
    const activeCounters = isCustomCounters ? counters : nextAuto;
    if (!isCustomCounters) {
      setCounters(nextAuto);
    }
    resetSimulation(
      scenario,
      nextSeed,
      isCustomCounters ? activeCounters : undefined,
      isCustomCounters,
      advancedParams,
      false,
      false,
    );
  };

  const handleRandomSeed = () => {
    const randomSeed = Math.floor(Math.random() * 99999) + 1;
    handleSeedChange(randomSeed);
  };

  const handleAdvancedChange = (nextAdv: AdvancedSimParams) => {
    regressionPendingRef.current = false;
    setRegressionReport(null);
    setAdvancedParams(nextAdv);
    const advModified = areAdvancedParamsModified(nextAdv);
    const nextAuto = buildScenarioConfig(scenario, seed, {
      advancedOverrides: advModified ? nextAdv : undefined,
    }).countersPerStage;
    if (!isCustomCounters) {
      setCounters(nextAuto);
    }
    resetSimulation(
      scenario,
      seed,
      isCustomCounters ? counters : undefined,
      isCustomCounters,
      nextAdv,
      false,
      false,
    );
  };

  const handleResetAdvanced = () => {
    handleAdvancedChange(getDefaultAdvancedParams());
  };

  const handleTogglePlay = () => {
    if (liveStats.isFinished && actorStore.isAllVisualFinished()) {
      resetSimulation(
        scenario,
        seed,
        isCustomCounters ? counters : undefined,
        isCustomCounters,
        advancedParams,
        true,
        false,
      );
    } else {
      setIsMaxSpeed(false);
      isMaxSpeedRef.current = false;
      setIsPlaying((p) => !p);
    }
  };

  const handleReset = () => {
    regressionPendingRef.current = false;
    setRegressionReport(null);
    resetSimulation(
      scenario,
      seed,
      isCustomCounters ? counters : undefined,
      isCustomCounters,
      advancedParams,
      false,
      false,
    );
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setIsMaxSpeed(false);
    isMaxSpeedRef.current = false;
    setSpeed(nextSpeed);
  };

  const handlePresetSelect = (nextPresetId: CameraPresetId) => {
    if (nextPresetId === 'jelajah' || nextPresetId === 'masuk-gedung') {
      setSelectedCitizenId(null);
    }
    setPresetId(nextPresetId);
    setPresetTrigger((n) => n + 1);
  };

  const handleSimFinished = useCallback(() => {
    setIsPlaying(false);
    setIsMaxSpeed(false);
    isMaxSpeedRef.current = false;

    const finalResult = simRef.current.getResult();
    setSummaryResult(finalResult);
    setSummaryModalOpen(true);
    syncLogSnapshot();

    if (regressionPendingRef.current) {
      regressionPendingRef.current = false;
      const expected = runReplication('A', 1);

      const avgWaitDiff = Math.abs(finalResult.avgTotalWaitTime - expected.avgTotalWaitTime);
      const p90WaitDiff = Math.abs(finalResult.p90TotalWaitTime - expected.p90TotalWaitTime);

      const throughputOk =
        finalResult.throughput === 187 && finalResult.throughput === expected.throughput;
      const avgWaitOk =
        avgWaitDiff <= 1e-9 && Math.abs(finalResult.avgTotalWaitTime - 5.421418790883458) < 1e-4;
      const p90WaitOk =
        p90WaitDiff <= 1e-9 && Math.abs(finalResult.p90TotalWaitTime - 12.823710246279372) < 1e-4;
      const bottleneckOk =
        finalResult.bottleneckStage === 1 && finalResult.bottleneckStage === expected.bottleneckStage;
      const passStatusOk =
        finalResult.passStatus === 'GAGAL' && finalResult.passStatus === expected.passStatus;

      setRegressionReport({
        passed: throughputOk && avgWaitOk && p90WaitOk && bottleneckOk && passStatusOk,
        throughputOk,
        avgWaitOk,
        p90WaitOk,
        bottleneckOk,
        passStatusOk,
        actual: finalResult,
        expected,
        avgWaitDiff,
        p90WaitDiff,
      });
    }
  }, [syncLogSnapshot]);

  const handleRunRegression3D = () => {
    const defaults = getDefaultAdvancedParams();
    setActiveTab('3d');
    setScenario('A');
    setSeed(1);
    setAdvancedParams(defaults);
    setCounters([...SIM_CONFIG.baselineCounters]);
    setIsCustomCounters(false);
    setRegressionReport(null);
    regressionPendingRef.current = true;
    resetSimulation('A', 1, undefined, false, defaults, true, true);
  };

  const handleRunScenarioAJson = () => {
    const result = runReplication('A', 1);
    setScenarioAResult(result);
    setCopiedJson(false);
  };

  const handleRunMMc = () => {
    const result = runMMcVerification(1, 100_000);
    setMmcResult(result);
  };

  const handleCopyJson = async () => {
    if (!scenarioAResult) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(scenarioAResult, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Abaikan jika clipboard tidak tersedia
    }
  };

  const getAllLogEntries = useCallback(() => eventLogRef.current, []);

  const scenarioAEval = scenarioAResult ? evaluatePass(scenarioAResult) : null;
  const statusColors = scenarioAResult ? getPassStatusColors(scenarioAResult.passStatus) : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Header Atas 3 Zona */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white shrink-0">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-6 px-4 py-3 sm:px-6">
          <span className="whitespace-nowrap shrink-0 text-base font-bold tracking-tight text-slate-900">
            Simulasi Antrean SAMSAT
          </span>

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('3d')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeTab === '3d'
                  ? 'border-b-2 border-sky-700 text-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Simulasi 3D
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveTab('analysis');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeTab === 'analysis'
                  ? 'border-b-2 border-sky-700 text-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Analisis
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setActiveTab('verification');
              }}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeTab === 'verification'
                  ? 'border-b-2 border-sky-700 text-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Uji M/M/c &amp; JSON
            </button>
          </nav>

          <div className="hidden sm:flex items-center gap-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap shrink-0">
            <span>Jam: {formatSimClock(liveStats.time)}</span>
            <span className="text-slate-300">·</span>
            <span>Terlayani: {liveStats.throughput}</span>
            <span className="text-slate-300">·</span>
            <span>Di sistem: {liveStats.inSystemCount}</span>
          </div>
        </div>
      </header>

      {/* Tab Utama: Scene 3D Kiri/Tengah + Panel Kontrol Kanan + Dasbor di Bawah */}
      <main
        className={`mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 ${
          activeTab === '3d' ? 'block' : 'hidden'
        }`}
      >
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          {/* Kolom Kiri/Tengah: Pita Waktu & Viewport 3D (penuh saat mode Jelajah) */}
          <div
            className={`flex min-w-0 flex-col gap-3 ${
              isWalkMode ? 'lg:col-span-12' : 'lg:col-span-8'
            }`}
          >
            {!isWalkMode && (
              <PeakTimeStrip
                simMinutes={liveStats.time}
                isPeakWindow={liveStats.isPeakWindow}
                isFinished={liveStats.isFinished}
              />
            )}

            <div
              className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-200 shadow-sm ${
                isWalkMode
                  ? 'h-[540px] sm:h-[620px] lg:h-[680px]'
                  : 'h-[430px] sm:h-[510px] lg:h-[580px]'
              }`}
            >
              <SamsatCanvas
                simRef={simRef}
                actorStore={actorStore}
                actorVersion={actorVersion}
                runSeed={seed}
                tSimRef={tSimRef}
                isPlaying={isPlaying && activeTab === '3d'}
                isMaxSpeed={isMaxSpeed}
                speed={speed}
                presetId={presetId}
                presetTrigger={presetTrigger}
                selectedHdri={selectedHdri}
                quality={quality}
                parkingDensity={parkingDensity}
                shadowsEnabled={shadowsEnabled}
                showNavGraph={showNavGraph}
                showFootLines={showFootLines}
                showHumanGallery={showHumanGallery}
                soundEnabled={soundEnabled}
                selectedCitizenId={selectedCitizenId}
                liveStats={liveStats}
                liveStatsRef={liveStatsRef}
                onStatsTick={setLiveStats}
                onDashboardTick={handleDashboardTick}
                onActorsVersionChange={setActorVersion}
                onSelectCitizen={setSelectedCitizenId}
                onSimFinished={handleSimFinished}
                onPresetChange={setPresetId}
                onCloseHumanGallery={() => setShowHumanGallery(false)}
                onToggleFootLines={() => setShowFootLines((prev) => !prev)}
              />

              {/* Hasil Uji Regresi Mode 3D */}
              {regressionReport && (
                <div className="pointer-events-auto absolute top-3 right-3 z-20 w-80 rounded-xl border border-slate-300 bg-white/95 p-4 shadow-lg">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      Hasil Uji Regresi 3D (A, Seed 1)
                    </span>
                    <span
                      className={`font-mono text-xs font-bold ${
                        regressionReport.passed ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {regressionReport.passed ? 'LULUS' : 'GAGAL'}
                    </span>
                  </div>
                  <dl className="mt-2.5 space-y-1 font-mono text-[11px] tabular-nums text-slate-700">
                    <div className="flex justify-between">
                      <dt>Throughput (187):</dt>
                      <dd
                        className={
                          regressionReport.throughputOk
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        {regressionReport.actual.throughput}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Avg Wq (5.4214):</dt>
                      <dd
                        className={
                          regressionReport.avgWaitOk
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        {regressionReport.actual.avgTotalWaitTime.toFixed(4)} (Δ=
                        {regressionReport.avgWaitDiff.toExponential(1)})
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>P90 Wq (12.8237):</dt>
                      <dd
                        className={
                          regressionReport.p90WaitOk
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        {regressionReport.actual.p90TotalWaitTime.toFixed(4)} (Δ=
                        {regressionReport.p90WaitDiff.toExponential(1)})
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Bottleneck (1):</dt>
                      <dd
                        className={
                          regressionReport.bottleneckOk
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        Tahap {regressionReport.actual.bottleneckStage}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Status (GAGAL):</dt>
                      <dd
                        className={
                          regressionReport.passStatusOk
                            ? 'font-semibold text-emerald-700'
                            : 'font-semibold text-red-700'
                        }
                      >
                        {regressionReport.actual.passStatus}
                      </dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    onClick={() => setRegressionReport(null)}
                    className="mt-3 w-full rounded-md border border-slate-200 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Kolom Kanan: Panel Kontrol (disembunyikan saat Mode Jelajah) */}
          {!isWalkMode && (
            <div className="min-w-0 lg:col-span-4">
              <ControlPanel
                scenario={scenario}
                counters={counters}
                isCustomCounters={isCustomCounters}
                autoCounters={autoCounters}
                seed={seed}
                isPlaying={isPlaying}
                isFinished={liveStats.isFinished && actorStore.isAllVisualFinished()}
                isMaxSpeed={isMaxSpeed}
                speed={speed}
                presetId={presetId}
                selectedHdri={selectedHdri}
                hdriOptions={hdriOptions}
                quality={quality}
                parkingDensity={parkingDensity}
                shadowsEnabled={shadowsEnabled}
                showNavGraph={showNavGraph}
                showFootLines={showFootLines}
                showHumanGallery={showHumanGallery}
                soundEnabled={soundEnabled}
                advancedParams={advancedParams}
                isAdvancedModified={isAdvancedModified}
                onScenarioChange={handleScenarioChange}
                onCounterChange={handleCounterChange}
                onResetCountersToScenario={handleResetCountersToScenario}
                onSeedChange={handleSeedChange}
                onRandomSeed={handleRandomSeed}
                onTogglePlay={handleTogglePlay}
                onReset={handleReset}
                onSpeedChange={handleSpeedChange}
                onPresetSelect={handlePresetSelect}
                onHdriChange={setSelectedHdri}
                onQualityChange={setQuality}
                onParkingDensityChange={setParkingDensity}
                onShadowsChange={setShadowsEnabled}
                onToggleNavGraph={setShowNavGraph}
                onToggleFootLines={setShowFootLines}
                onToggleHumanGallery={() => {
                  if (isWalkMode) setPresetId('eksterior');
                  setShowHumanGallery((prev) => !prev);
                }}
                onToggleSound={setSoundEnabled}
                onAdvancedChange={handleAdvancedChange}
                onResetAdvanced={handleResetAdvanced}
                onRunRegression3D={handleRunRegression3D}
              />
            </div>
          )}
        </div>

        {/* Bagian Bawah: Dasbor Waktu Nyata, Log Kejadian, & Panel Aset (disembunyikan saat Mode Jelajah) */}
        {!isWalkMode && (
          <div className="mt-4 space-y-4">
            <LiveDashboard
              stats={dashboardStats}
              onOpenSummaryModal={() => setSummaryModalOpen(true)}
            />

            <EventLogPanel
              recentEntries={logSnapshot.recentEntries}
              totalCount={logSnapshot.totalCount}
              getAllEntries={getAllLogEntries}
              scenario={scenario}
              seed={seed}
            />

            <AssetPanel onOpenCredits={() => setCreditsModalOpen(true)} />
          </div>
        )}
      </main>

      {/* Tab Analisis Multi-Replikasi & Optimasi (dipertahankan tetap termount agar hasil worker tidak hilang) */}
      <div className={activeTab === 'analysis' ? 'block' : 'hidden'}>
        <AnalysisTab />
      </div>

      {/* Tab Verifikasi M/M/c & JSON */}
      {activeTab === 'verification' && (
        <main className="mx-auto w-full max-w-6xl px-6 py-8">
          <section className="mb-8">
            <h1 className="max-w-2xl text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Verifikasi Mesin Simulasi Perpanjangan STNK
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
              Pengujian fungsional mesin simulasi kejadian diskrit pada{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-800">
                src/sim/
              </code>{' '}
              untuk skenario baseline A serta uji kesesuaian teoretis antrean M/M/c (Erlang C) dan hukum kekekalan aliran warga.
            </p>
          </section>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Panel Kiri: Uji Verifikasi M/M/c */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Uji Verifikasi M/M/c
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  1 tahap · 3 loket · λ = 0.5/menit · μ = 0.25/menit (mean 4 menit, eksponensial) · horizon 100.000 menit
                </p>
              </div>

              <div className="mt-5">
                <button
                  type="button"
                  onClick={handleRunMMc}
                  className="inline-flex items-center justify-center whitespace-nowrap shrink-0 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-800 cursor-pointer"
                >
                  Uji verifikasi M/M/c
                </button>
              </div>

              {mmcResult ? (
                <div className="mt-6 space-y-5 border-t border-slate-200 pt-5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-slate-700">
                      Status Verifikasi Wq
                    </span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        mmcResult.percentDifference <= mmcResult.tolerancePercent
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {mmcResult.percentDifference <= mmcResult.tolerancePercent
                        ? 'LULUS (≤ 5%)'
                        : 'GAGAL (> 5%)'}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <div>
                      <dt className="text-xs text-slate-500">Wq Teoritis (Erlang C)</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {mmcResult.theoreticalWq.toFixed(3)} menit
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Wq Simulasi</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {mmcResult.simulatedWq.toFixed(4)} menit
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Selisih Persen</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {mmcResult.percentDifference.toFixed(3)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Utilisasi (Sim / Teori)</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {(mmcResult.simulatedUtilization * 100).toFixed(2)}% /{' '}
                        {(mmcResult.theoreticalUtilization * 100).toFixed(2)}%
                      </dd>
                    </div>
                  </dl>

                  <div className="border-t border-slate-200 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-700">
                        Uji Kekekalan Aliran
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold ${
                          mmcResult.conservationPassed ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {mmcResult.conservationPassed ? 'LULUS' : 'GAGAL'}
                      </span>
                    </div>
                    <p className="mt-2 font-mono text-xs tabular-nums text-slate-600">
                      Datang ({mmcResult.totalArrivals.toLocaleString('id-ID')}) = Selesai (
                      {mmcResult.completedCount.toLocaleString('id-ID')}) + Sisa (
                      {mmcResult.remainingInSystem.toLocaleString('id-ID')})
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mt-6 border-t border-slate-200 pt-5 text-xs text-slate-500">
                  Klik tombol di atas untuk menjalankan simulasi M/M/3 sepanjang 100.000 menit dan membandingkannya dengan rumus Erlang C.
                </p>
              )}
            </section>

            {/* Panel Kanan: Skenario A Seed 1 (ReplicationResult JSON) */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Skenario A (Baseline) — Seed 1
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Loket (2, 3, 2) · Jam 08.00–15.00 (420 menit) · N0 ~ Poisson(8) · Berkas tak lengkap 15%
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {scenarioAResult && (
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex items-center justify-center whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedJson ? 'Tersalin' : 'Salin JSON'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRunScenarioAJson}
                    className="inline-flex items-center justify-center whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 cursor-pointer"
                  >
                    Jalankan skenario A seed 1
                  </button>
                </div>
              </div>

              {scenarioAResult && scenarioAEval && statusColors ? (
                <div className="mt-6 space-y-5 border-t border-slate-200 pt-5">
                  <div className={`rounded-lg border p-4 ${statusColors.container}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        Status Kelulusan ({scenarioAResult.passStatus})
                      </span>
                      <span className="font-mono text-xs font-semibold">
                        {formatPassStatusLabel(scenarioAResult.passStatus)}
                      </span>
                    </div>
                  </div>

                  {scenarioAResult.failReasons.length > 0 && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-900">
                      <div className="font-semibold text-red-800">Alasan Gagal</div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4">
                        {scenarioAResult.failReasons.map((reason, idx) => (
                          <li key={idx} className="tabular-nums">
                            {reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {scenarioAResult.warnings.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                      <div className="font-semibold text-amber-800">
                        Peringatan Kapasitas
                      </div>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4">
                        {scenarioAResult.warnings.map((warning, idx) => (
                          <li key={idx} className="tabular-nums">
                            {warning}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-slate-500">Wq Rata-rata (≤ 20)</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {scenarioAResult.avgTotalWaitTime.toFixed(2)} mnt
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">P90 Tunggu (≤ 35)</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {scenarioAResult.p90TotalWaitTime.toFixed(2)} mnt
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Tahap Bottleneck</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        Tahap {scenarioAResult.bottleneckStage}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Throughput / Lembur</dt>
                      <dd className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                        {scenarioAResult.throughput} / {scenarioAResult.overtime.toFixed(1)} mnt
                      </dd>
                    </div>
                  </dl>

                  <div className="border-t border-slate-200 pt-4">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3 font-medium">Tahap</th>
                            <th className="px-3 py-2 text-right font-medium">
                              Jam Puncak (0–180)
                            </th>
                            <th className="px-3 py-2 text-right font-medium">Status Puncak</th>
                            <th className="py-2 pl-3 text-right font-medium">
                              Harian (Info)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {scenarioAResult.utilizationPeakPerStage.map((peakU, idx) => {
                            const dailyU = scenarioAResult.utilizationPerStage[idx] ?? 0;
                            const isOver = peakU > 0.9;
                            const isUnder = peakU < 0.7;
                            return (
                              <tr key={idx}>
                                <td className="py-2 pr-3 text-slate-800">
                                  <span className="font-medium">Tahap {idx + 1}</span>
                                  <span className="text-slate-400"> · </span>
                                  <span className="text-slate-600">{STAGE_NAMES[idx]}</span>
                                </td>
                                <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                                  {(peakU * 100).toFixed(2)}%
                                </td>
                                <td
                                  className={`px-3 py-2 text-right font-mono font-semibold ${
                                    isOver
                                      ? 'text-red-700'
                                      : isUnder
                                        ? 'text-amber-700'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  {isOver
                                    ? 'GAGAL (> 90%)'
                                    : isUnder
                                      ? 'PERINGATAN (< 70%)'
                                      : 'LULUS'}
                                </td>
                                <td className="py-2 pl-3 text-right font-mono tabular-nums text-slate-600">
                                  {(dailyU * 100).toFixed(2)}%
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <pre className="max-h-[380px] overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                    {JSON.stringify(scenarioAResult, null, 2)}
                  </pre>
                </div>
              ) : (
                <p className="mt-6 border-t border-slate-200 pt-5 text-xs text-slate-500">
                  Klik tombol &ldquo;Jalankan skenario A seed 1&rdquo; untuk menampilkan hasil lengkap{' '}
                  <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800">
                    ReplicationResult
                  </code>{' '}
                  dalam format JSON.
                </p>
              )}
            </section>
          </div>
        </main>
      )}

      {/* Layar Ringkasan Akhir */}
      <FinalSummaryModal
        result={summaryResult}
        isOpen={summaryModalOpen}
        onClose={() => setSummaryModalOpen(false)}
        onReplay={() => {
          setSummaryModalOpen(false);
          resetSimulation(
            scenario,
            seed,
            isCustomCounters ? counters : undefined,
            isCustomCounters,
            advancedParams,
            true,
            false,
          );
        }}
      />

      {/* Modal Kredit Aset */}
      <AssetCreditsModal
        isOpen={creditsModalOpen}
        onClose={() => setCreditsModalOpen(false)}
      />
    </div>
  );
}
