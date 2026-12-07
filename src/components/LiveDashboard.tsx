import { memo, useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileBarChart2,
  XCircle,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { evaluatePass, type LiveSimStats, type PassStatus } from '../sim';
import { formatSimClock } from '../scene/layout';

const STAGE_TITLES = [
  'Tahap 1 · Pemeriksaan Berkas',
  'Tahap 2 · Penetapan & Pembayaran Pajak',
  'Tahap 3 · Pengesahan & Penyerahan STNK',
] as const;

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

function getOperationalBadgeStyle(status: LiveSimStats['operationalStatus']): string {
  switch (status) {
    case 'Jam puncak':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    case 'Buka':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'Pintu antrean ditutup':
      return 'border-orange-300 bg-orange-50 text-orange-800';
    case 'Lembur':
      return 'border-red-300 bg-red-50 text-red-800';
    case 'Selesai':
      return 'border-slate-300 bg-slate-100 text-slate-800';
  }
}

interface LiveDashboardProps {
  stats: LiveSimStats;
  onOpenSummaryModal?: () => void;
}

export const LiveDashboard = memo(function LiveDashboard({
  stats,
  onOpenSummaryModal,
}: LiveDashboardProps) {
  const passEval = useMemo(
    () =>
      evaluatePass({
        avgTotalWaitTime: stats.avgTotalWaitTimeSoFar,
        p90TotalWaitTime: stats.p90TotalWaitTimeSoFar,
        utilizationPeakPerStage: stats.utilizationPeakPerStage,
      }),
    [
      stats.avgTotalWaitTimeSoFar,
      stats.p90TotalWaitTimeSoFar,
      stats.utilizationPeakPerStage,
    ],
  );

  const chartData = useMemo(
    () =>
      stats.queueTimeSeriesSoFar.map((pt) => ({
        time: pt.time,
        t1: pt.queues[0] ?? 0,
        t2: pt.queues[1] ?? 0,
        t3: pt.queues[2] ?? 0,
      })),
    [stats.queueTimeSeriesSoFar],
  );

  const maxDomainTime = Math.max(420, Math.ceil(stats.time));
  const peakMarkerX = Math.round(stats.peakQueueTimeSoFar);

  const statusStyles =
    passEval.passStatus === 'LULUS'
      ? {
          container: 'border-emerald-200 bg-emerald-50 text-emerald-900',
          badge: 'bg-emerald-600 text-white',
          Icon: CheckCircle2,
        }
      : passEval.passStatus === 'LULUS_DENGAN_PERINGATAN'
        ? {
            container: 'border-amber-200 bg-amber-50 text-amber-900',
            badge: 'bg-amber-600 text-white',
            Icon: AlertTriangle,
          }
        : {
            container: 'border-red-200 bg-red-50 text-red-900',
            badge: 'bg-red-600 text-white',
            Icon: XCircle,
          };

  const StatusIcon = statusStyles.Icon;

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      {/* Header Dasbor & Status Kelulusan */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-bold tracking-tight text-slate-900">
            Dasbor Waktu Nyata
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-slate-800">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            {formatSimClock(stats.time)}
            <span className="text-slate-400">({stats.time.toFixed(0)} mnt)</span>
          </span>
          <span
            className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${getOperationalBadgeStyle(
              stats.operationalStatus,
            )}`}
          >
            {stats.operationalStatus}
          </span>
          {stats.peakWindowFrozen && (
            <span className="text-[11px] font-medium text-slate-500">
              Utilisasi puncak 08.00–11.00 dibekukan
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {stats.isFinished && onOpenSummaryModal && (
            <button
              type="button"
              onClick={onOpenSummaryModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              Lihat Ringkasan Akhir
            </button>
          )}
          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold ${statusStyles.container}`}
          >
            <StatusIcon className="h-4 w-4 shrink-0" />
            <span>Status: {formatPassStatusLabel(passEval.passStatus)}</span>
          </div>
        </div>
      </div>

      {/* Indikator Target (Sumber Tunggal: evaluatePass) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <div
          className={`rounded-lg border px-3 py-2.5 ${
            stats.avgTotalWaitTimeSoFar <= 20
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-red-200 bg-red-50/80'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-600">
            Target Wq Rata-rata ≤ 20 mnt
          </div>
          <div
            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
              stats.avgTotalWaitTimeSoFar <= 20 ? 'text-emerald-800' : 'text-red-700'
            }`}
          >
            {stats.avgTotalWaitTimeSoFar.toFixed(2)} mnt{' '}
            <span className="text-xs font-semibold">
              ({stats.avgTotalWaitTimeSoFar <= 20 ? 'Memenuhi' : 'Melebihi'})
            </span>
          </div>
        </div>

        <div
          className={`rounded-lg border px-3 py-2.5 ${
            stats.p90TotalWaitTimeSoFar <= 35
              ? 'border-emerald-200 bg-emerald-50/70'
              : 'border-red-200 bg-red-50/80'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-600">
            Target Wq P90 ≤ 35 mnt
          </div>
          <div
            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
              stats.p90TotalWaitTimeSoFar <= 35 ? 'text-emerald-800' : 'text-red-700'
            }`}
          >
            {stats.p90TotalWaitTimeSoFar.toFixed(2)} mnt{' '}
            <span className="text-xs font-semibold">
              ({stats.p90TotalWaitTimeSoFar <= 35 ? 'Memenuhi' : 'Melebihi'})
            </span>
          </div>
        </div>

        {stats.utilizationPeakPerStage.map((u, idx) => {
          const isOver = u > 0.9;
          const isUnder = u < 0.7;
          return (
            <div
              key={idx}
              className={`rounded-lg border px-3 py-2.5 ${
                isOver
                  ? 'border-red-200 bg-red-50/80'
                  : isUnder
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-emerald-200 bg-emerald-50/70'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-600">
                Puncak Tahap {idx + 1} (≤ 90%)
              </div>
              <div
                className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                  isOver
                    ? 'text-red-700'
                    : isUnder
                      ? 'text-amber-800'
                      : 'text-emerald-800'
                }`}
              >
                {(u * 100).toFixed(1)}%{' '}
                <span className="text-xs font-semibold">
                  {isOver
                    ? '(> 90% Gagal)'
                    : isUnder
                      ? '(< 70% Berlebih)'
                      : '(Ideal)'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Daftar Alasan Gagal & Peringatan Kapasitas dari evaluatePass */}
      {(passEval.failReasons.length > 0 || passEval.warnings.length > 0) && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {passEval.failReasons.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              <div className="font-bold text-red-800">Alasan Tidak Memenuhi Syarat</div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 tabular-nums">
                {passEval.failReasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          )}
          {passEval.warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <div className="font-bold text-amber-800">
                Peringatan Kapasitas Berlebih (Tidak Menggagalkan)
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 tabular-nums">
                {passEval.warnings.map((warning, idx) => (
                  <li key={idx}>{warning}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Kartu Ringkasan 5 Metrik */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="text-[11px] font-medium text-slate-500">Total Warga Tiba</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {stats.totalEnteredCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="text-[11px] font-medium text-slate-500">Sudah Terlayani</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-700">
            {stats.throughput}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="text-[11px] font-medium text-slate-500">Masih di Sistem</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-sky-700">
            {stats.inSystemCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="text-[11px] font-medium text-slate-500">Wq Rata-rata Sejauh Ini</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {stats.avgTotalWaitTimeSoFar.toFixed(2)}{' '}
            <span className="text-xs font-medium text-slate-500">mnt</span>
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-medium text-slate-500">Tunggu ≤ 20 Menit</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {stats.throughput > 0 ? `${stats.pctWaitWithin20MinSoFar.toFixed(1)}%` : '—'}
          </div>
        </div>
      </div>

      {/* 3 Kartu Per Tahap */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {STAGE_TITLES.map((title, idx) => {
          const queueLen = stats.queueLengths[idx] ?? 0;
          const busyCount = stats.busyCountersPerStage[idx] ?? 0;
          const activeCount = stats.activeCountersPerStage[idx] ?? 0;
          const peakUtil = stats.utilizationPeakPerStage[idx] ?? 0;
          const dailyUtil = stats.utilizationDailyPerStage[idx] ?? 0;
          const avgStageWait = stats.avgWaitPerStage[idx] ?? 0;
          const lastCalled = stats.lastCalledNumbers[idx] ?? 0;
          const isBottleneck = stats.liveBottleneckStage === idx + 1;

          const peakTextClass =
            peakUtil > 0.9
              ? 'text-red-700'
              : peakUtil < 0.7
                ? 'text-amber-700'
                : 'text-emerald-700';

          return (
            <div
              key={title}
              className={`rounded-xl border p-4 transition-colors ${
                isBottleneck
                  ? 'border-red-300 bg-red-50/30'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900">{title}</h3>
                {isBottleneck && (
                  <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    BOTTLENECK
                  </span>
                )}
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
                <div>
                  <dt className="text-[11px] text-slate-500">Panjang Antrean</dt>
                  <dd className="font-mono text-base font-bold tabular-nums text-slate-900">
                    {queueLen} <span className="text-[11px] font-normal text-slate-500">warga</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Loket Sibuk / Aktif</dt>
                  <dd className="font-mono text-base font-bold tabular-nums text-slate-900">
                    {busyCount} / {activeCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">
                    Utilisasi Jam Puncak {stats.peakWindowFrozen ? '(Beku)' : '(08–11)'}
                  </dt>
                  <dd className={`font-mono text-sm font-bold tabular-nums ${peakTextClass}`}>
                    {(peakUtil * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">
                    Utilisasi Harian <span className="italic">(informasi)</span>
                  </dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-slate-600">
                    {(dailyUtil * 100).toFixed(1)}%
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Rata-rata Tunggu Tahap</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-slate-800">
                    {avgStageWait.toFixed(2)} mnt
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Nomor Terakhir Dipanggil</dt>
                  <dd className="font-mono text-sm font-semibold tabular-nums text-sky-700">
                    {lastCalled > 0 ? `#${lastCalled}` : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>

      {/* Grafik Garis Recharts Panjang Antrean vs Waktu */}
      <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Grafik Panjang Antrean per Tahap (08.00–15.00+)
            </h3>
            <p className="text-[11px] text-slate-500">
              Area kuning = jam puncak (08.00–11.00) · Garis putus merah = waktu antrean puncak (
              {formatSimClock(stats.peakQueueTimeSoFar)})
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-slate-500">
            {chartData.length} titik sampel
          </span>
        </div>

        <div className="h-[260px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <ReferenceArea
                x1={0}
                x2={180}
                fill="#fef3c7"
                fillOpacity={0.6}
                ifOverflow="extendDomain"
              />
              {stats.peakQueueTimeSoFar > 0 && (
                <ReferenceLine
                  x={peakMarkerX}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: `Puncak ${formatSimClock(stats.peakQueueTimeSoFar)}`,
                    position: 'insideTopRight',
                    fill: '#b91c1c',
                    fontSize: 10,
                  }}
                />
              )}
              <XAxis
                dataKey="time"
                type="number"
                domain={[0, maxDomainTime]}
                ticks={[0, 60, 120, 180, 240, 300, 360, 420]}
                tickFormatter={(val) => formatSimClock(Number(val))}
                tick={{ fontSize: 11, fill: '#475569' }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#475569' }}
                width={32}
              />
              <Tooltip
                labelFormatter={(val) =>
                  `Jam ${formatSimClock(Number(val))} (menit ${Number(val)})`
                }
                formatter={(value, name) => [`${value} warga`, String(name)]}
                contentStyle={{
                  fontSize: '12px',
                  borderRadius: '8px',
                  borderColor: '#cbd5e1',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                type="monotone"
                dataKey="t1"
                name="Tahap 1 (Berkas)"
                stroke="#2563eb"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="t2"
                name="Tahap 2 (Pajak)"
                stroke="#0d9488"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="t3"
                name="Tahap 3 (STNK)"
                stroke="#7c3aed"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
});
