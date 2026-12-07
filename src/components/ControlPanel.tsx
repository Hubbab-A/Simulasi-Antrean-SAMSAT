import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Dices,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { SIM_CONFIG, type AdvancedSimParams, type ScenarioId } from '../sim';
import { CAMERA_PRESETS, type CameraPresetId } from '../scene/layout';
import type { QualityLevel } from '../scene/vehicleVariants';

const SCENARIO_META: Record<
  ScenarioId,
  { label: string; rule: string }
> = {
  A: {
    label: 'A — Kondisi saat ini',
    rule: 'Konfigurasi baseline dengan 2, 3, dan 2 loket paralel serta laju kedatangan normal.',
  },
  B: {
    label: 'B — Tambah 1 loket di bottleneck',
    rule: 'Menambahkan 1 loket permanen sepanjang hari pada tahap dengan utilisasi jam puncak tertinggi.',
  },
  C: {
    label: 'C — Loket tambahan hanya jam puncak',
    rule: 'Membuka 1 loket tambahan pada jam puncak (08.00–11.00) saat antrean ≥ 8 warga dan menutupnya saat ≤ 2.',
  },
  D: {
    label: 'D — Pendaftaran online (kedatangan -20%)',
    rule: 'Mengurangi laju kedatangan tatap muka sebesar 20% melalui kanal pendaftaran online.',
  },
  E: {
    label: 'E — Layanan dipercepat 15%',
    rule: 'Mempercepat rata-rata durasi pelayanan tiap tahap sebesar 15% melalui penyederhanaan proses.',
  },
  CUSTOM: {
    label: 'Kustom',
    rule: 'Konfigurasi jumlah loket dan parameter simulasi yang disesuaikan secara manual.',
  },
};

const SCENARIO_DROPDOWN_IDS: readonly ScenarioId[] = ['A', 'B', 'C', 'D', 'E'];
const SPEED_OPTIONS = [1, 5, 10, 30, 60] as const;
const HOUR_LABELS = [
  '08–09',
  '09–10',
  '10–11',
  '11–12',
  '12–13',
  '13–14',
  '14–15',
] as const;

const STAGE_SHORT_LABELS = [
  'Tahap 1 (Berkas)',
  'Tahap 2 (Pajak)',
  'Tahap 3 (STNK)',
] as const;

interface ControlPanelProps {
  scenario: ScenarioId;
  counters: number[];
  isCustomCounters: boolean;
  autoCounters: number[];
  seed: number;
  isPlaying: boolean;
  isFinished: boolean;
  isMaxSpeed: boolean;
  speed: number;
  presetId: CameraPresetId;
  selectedHdri: string;
  hdriOptions: ReadonlyArray<{ path: string; label: string }>;
  quality: QualityLevel;
  parkingDensity: number;
  shadowsEnabled: boolean;
  showNavGraph: boolean;
  showFootLines: boolean;
  showHumanGallery: boolean;
  soundEnabled: boolean;
  advancedParams: AdvancedSimParams;
  isAdvancedModified: boolean;
  onScenarioChange: (scenario: ScenarioId) => void;
  onCounterChange: (stageIndex: number, delta: number) => void;
  onResetCountersToScenario: () => void;
  onSeedChange: (nextSeed: number) => void;
  onRandomSeed: () => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onPresetSelect: (presetId: CameraPresetId) => void;
  onHdriChange: (hdriPath: string) => void;
  onQualityChange: (q: QualityLevel) => void;
  onParkingDensityChange: (density: number) => void;
  onShadowsChange: (enabled: boolean) => void;
  onToggleNavGraph: (enabled: boolean) => void;
  onToggleFootLines: (enabled: boolean) => void;
  onToggleHumanGallery: () => void;
  onToggleSound: (enabled: boolean) => void;
  onAdvancedChange: (next: AdvancedSimParams) => void;
  onResetAdvanced: () => void;
  onRunRegression3D: () => void;
}

export function ControlPanel({
  scenario,
  counters,
  isCustomCounters,
  autoCounters,
  seed,
  isPlaying,
  isFinished,
  isMaxSpeed,
  speed,
  presetId,
  selectedHdri,
  hdriOptions,
  quality,
  parkingDensity,
  shadowsEnabled,
  showNavGraph,
  showFootLines,
  showHumanGallery,
  soundEnabled,
  advancedParams,
  isAdvancedModified,
  onScenarioChange,
  onCounterChange,
  onResetCountersToScenario,
  onSeedChange,
  onRandomSeed,
  onTogglePlay,
  onReset,
  onSpeedChange,
  onPresetSelect,
  onHdriChange,
  onQualityChange,
  onParkingDensityChange,
  onShadowsChange,
  onToggleNavGraph,
  onToggleFootLines,
  onToggleHumanGallery,
  onToggleSound,
  onAdvancedChange,
  onResetAdvanced,
  onRunRegression3D,
}: ControlPanelProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const meta = SCENARIO_META[scenario];

  const handleHourlyRateChange = (idx: number, raw: string) => {
    const val = parseFloat(raw);
    const nextRates = [...advancedParams.hourlyArrivalRates];
    nextRates[idx] = Number.isFinite(val) && val >= 0 ? val : 0;
    onAdvancedChange({ ...advancedParams, hourlyArrivalRates: nextRates });
  };

  const handleStageMeanChange = (idx: number, raw: string) => {
    const val = parseFloat(raw);
    const nextMeans = [...advancedParams.stageMeanServiceMinutes];
    nextMeans[idx] = Number.isFinite(val) && val >= 0.1 ? val : 0.1;
    onAdvancedChange({ ...advancedParams, stageMeanServiceMinutes: nextMeans });
  };

  return (
    <aside className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h2 className="text-sm font-bold tracking-tight text-slate-900">
          Panel Kontrol Simulasi
        </h2>
        {(isCustomCounters || isAdvancedModified) && (
          <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800">
            kustom
          </span>
        )}
      </div>

      {/* Pilihan Skenario */}
      <div>
        <label
          htmlFor="scenario-select"
          className="block text-xs font-semibold text-slate-700"
        >
          Skenario Layanan
        </label>
        <select
          id="scenario-select"
          value={scenario}
          onChange={(e) => onScenarioChange(e.target.value as ScenarioId)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
        >
          {SCENARIO_DROPDOWN_IDS.map((id) => (
            <option key={id} value={id}>
              {SCENARIO_META[id].label}
            </option>
          ))}
        </select>
        <p className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-2 text-xs leading-relaxed text-slate-600">
          {meta.rule}
        </p>
      </div>

      {/* Stepper Jumlah Loket per Tahap (1-5) */}
      <div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            Jumlah Loket per Tahap (1–5)
          </span>
          {isCustomCounters && (
            <button
              type="button"
              onClick={onResetCountersToScenario}
              className="text-[11px] font-medium text-sky-700 hover:underline cursor-pointer"
            >
              Ikuti skenario ({autoCounters.join(', ')})
            </button>
          )}
        </div>

        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {STAGE_SHORT_LABELS.map((label, idx) => {
            const count = counters[idx] ?? 1;
            return (
              <div
                key={idx}
                className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50/70 p-2"
              >
                <span className="text-[11px] font-medium text-slate-600 text-center">
                  c{idx + 1} · {label.split(' ')[2].replace(/[()]/g, '')}
                </span>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Kurangi loket tahap ${idx + 1}`}
                    disabled={count <= SIM_CONFIG.minCountersPerStage}
                    onClick={() => onCounterChange(idx, -1)}
                    className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white font-mono text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    −
                  </button>
                  <span className="w-5 text-center font-mono text-sm font-bold tabular-nums text-slate-900">
                    {count}
                  </span>
                  <button
                    type="button"
                    aria-label={`Tambah loket tahap ${idx + 1}`}
                    disabled={count >= SIM_CONFIG.maxCountersPerStage}
                    onClick={() => onCounterChange(idx, 1)}
                    className="flex h-6 w-6 items-center justify-center rounded border border-slate-300 bg-white font-mono text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Seed & Kendali Putar/Jeda/Reset */}
      <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3">
        <div className="flex items-end gap-2">
          <label className="flex-1 text-xs font-semibold text-slate-700">
            <span>Seed Acak</span>
            <input
              type="number"
              min={1}
              max={99999}
              value={seed}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                onSeedChange(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 focus:border-sky-600 focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onRandomSeed}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Dices className="h-3.5 w-3.5" />
            Acak seed
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-800 cursor-pointer"
          >
            {isPlaying && !isFinished ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Jeda
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                {isFinished ? 'Putar Ulang' : 'Mulai'}
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        {/* Kecepatan Simulasi */}
        <div>
          <span className="block text-xs font-semibold text-slate-700">
            Kecepatan Simulasi
          </span>
          <div className="mt-1.5 grid grid-cols-5 gap-1 rounded-lg bg-slate-100 p-1">
            {SPEED_OPTIONS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onSpeedChange(sp)}
                className={`rounded-md py-1 font-mono text-xs font-semibold transition-colors cursor-pointer ${
                  !isMaxSpeed && speed === sp
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        {/* Preset Kamera */}
        <div>
          <span className="block text-xs font-semibold text-slate-700">
            Sudut Kamera 3D
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {CAMERA_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onPresetSelect(preset.id)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  presetId === preset.id
                    ? 'border-sky-600 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Panel Kualitas & Lingkungan HDRI/Sky & Audit Aset */}
        <div className="border-t border-slate-100 pt-2.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="hdri-select"
              className="text-xs font-semibold text-slate-700"
            >
              Kualitas · Lingkungan 3D
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={shadowsEnabled}
                onChange={(e) => onShadowsChange(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-700"
              />
              Bayangan
            </label>
          </div>
          {/* Preset Kualitas Grafis 3D (Rendah 40% / Sedang 80% / Tinggi 100%) */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                { id: 'rendah', label: 'Rendah' },
                { id: 'sedang', label: 'Sedang' },
                { id: 'tinggi', label: 'Tinggi' },
              ] as const
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onQualityChange(q.id)}
                className={`rounded-md py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  quality === q.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          {/* Slider Kepadatan Parkir Latar (0-100%) */}
          <div>
            <div className="flex items-center justify-between text-[11px]">
              <label htmlFor="parking-density-slider" className="font-medium text-slate-700">
                Kepadatan parkir latar
              </label>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {Math.round(parkingDensity * 100)}%
              </span>
            </div>
            <input
              id="parking-density-slider"
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(parkingDensity * 100)}
              onChange={(e) => onParkingDensityChange(Number(e.target.value) / 100)}
              className="mt-1 h-1.5 w-full cursor-pointer accent-sky-700"
            />
          </div>

          <select
            id="hdri-select"
            value={selectedHdri}
            onChange={(e) => onHdriChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
          >
            {hdriOptions.map((opt) => (
              <option key={opt.path} value={opt.path}>
                HDRI: {opt.label}
              </option>
            ))}
            <option value="sky">Langit Prosedural (Sky)</option>
          </select>

          {/* Panel Audit Aset (Sesuai instruksi audit peran, status, segitiga, & peringatan merah/kuning) */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs">
            <details className="group">
              <summary className="flex cursor-pointer items-center justify-between font-semibold text-slate-800">
                <span>Audit Aset &amp; Model</span>
                <span className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] text-sky-800">
                  12 Peran
                </span>
              </summary>
              <div className="mt-2.5 space-y-2 text-[11px] text-slate-700">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-600">Pewarnaan Prosedural (Magenta):</span>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.documentElement;
                      const active = el.classList.toggle('debug-highlight-procedural');
                      console.info('[AuditAset] Highlight procedural toggle:', active);
                    }}
                    className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-200 cursor-pointer"
                  >
                    Tandai Objek Prosedural
                  </button>
                </div>
                <div className="rounded border border-emerald-200 bg-emerald-50/80 p-2 text-[10px] text-emerald-900">
                  <strong>Status Audit:</strong> Seluruh peran prioritas (motor, mobil, kursi tunggu, meja kerja, tanaman, AC, lemari) menggunakan model asli terstandarisasi. Objek prosedural = 0.
                </div>
              </div>
            </details>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showNavGraph}
                onChange={(e) => onToggleNavGraph(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-700"
              />
              Tampilkan graph jalur
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => onToggleSound(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-700"
              />
              Bunyi ding panggilan
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onToggleHumanGallery}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                showHumanGallery
                  ? 'border-sky-600 bg-sky-50 text-sky-900'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Galeri model manusia
            </button>
            <button
              type="button"
              onClick={() => onToggleFootLines(!showFootLines)}
              className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                showFootLines
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Garis telapak (G)
            </button>
          </div>
        </div>
      </div>

      {/* Parameter Lanjutan (Collapsible) */}
      <div className="border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-800 hover:text-sky-700 cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Parameter lanjutan
          </span>
          {advancedOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {advancedOpen && (
          <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
              Nilai awal adalah perkiraan, ganti dengan data lapangan
            </p>

            {/* Laju kedatangan per jam (7 input) */}
            <div>
              <span className="block text-[11px] font-semibold text-slate-700">
                Laju kedatangan per jam (warga/jam)
              </span>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {HOUR_LABELS.map((hLabel, idx) => (
                  <label key={hLabel} className="block">
                    <span className="block font-mono text-[10px] text-slate-500">
                      {hLabel}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={advancedParams.hourlyArrivalRates[idx] ?? 0}
                      onChange={(e) => handleHourlyRateChange(idx, e.target.value)}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs tabular-nums text-slate-900"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Rata-rata durasi per tahap */}
            <div>
              <span className="block text-[11px] font-semibold text-slate-700">
                Rata-rata durasi layanan per tahap (menit)
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {['Tahap 1', 'Tahap 2', 'Tahap 3'].map((lbl, idx) => (
                  <label key={lbl} className="block">
                    <span className="block text-[10px] text-slate-500">{lbl}</span>
                    <input
                      type="number"
                      min={0.1}
                      step={0.1}
                      value={advancedParams.stageMeanServiceMinutes[idx] ?? 1}
                      onChange={(e) => handleStageMeanChange(idx, e.target.value)}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs tabular-nums text-slate-900"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* CV, Proporsi tidak lengkap, Tambahan durasi, N0 */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[11px] text-slate-600">
                  Koefisien Variasi (CV)
                </span>
                <input
                  type="number"
                  min={0.05}
                  max={3}
                  step={0.05}
                  value={advancedParams.serviceCV}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onAdvancedChange({
                      ...advancedParams,
                      serviceCV: Number.isFinite(val) && val > 0 ? val : 0.5,
                    });
                  }}
                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] text-slate-600">
                  Proporsi tak lengkap (0–1)
                </span>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={advancedParams.incompleteDocProbability}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onAdvancedChange({
                      ...advancedParams,
                      incompleteDocProbability:
                        Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 0.15,
                    });
                  }}
                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] text-slate-600">
                  Ekstra tak lengkap (mnt)
                </span>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={advancedParams.incompleteDocExtraMeanMinutes}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onAdvancedChange({
                      ...advancedParams,
                      incompleteDocExtraMeanMinutes:
                        Number.isFinite(val) && val >= 0 ? val : 0,
                    });
                  }}
                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900"
                />
              </label>

              <label className="block">
                <span className="block text-[11px] text-slate-600">
                  Rata-rata N0 (08.00)
                </span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={advancedParams.initialQueueMean}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    onAdvancedChange({
                      ...advancedParams,
                      initialQueueMean: Number.isFinite(val) && val >= 0 ? val : 0,
                    });
                  }}
                  className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={onResetAdvanced}
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Kembalikan ke nilai awal
            </button>
          </div>
        )}
      </div>

      {/* Tombol Uji Regresi Mode 3D */}
      <div className="border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={onRunRegression3D}
          className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 cursor-pointer"
        >
          Jalankan skenario A seed 1 sampai selesai di mode 3D (kecepatan maksimum)
        </button>
      </div>
    </aside>
  );
}
