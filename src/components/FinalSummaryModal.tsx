import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import {
  evaluatePass,
  type PassStatus,
  type ReplicationResult,
} from '../sim';
import { formatSimClock } from '../scene/layout';

const STAGE_NAMES = [
  'Pemeriksaan Berkas',
  'Penetapan & Pembayaran Pajak',
  'Pengesahan & Penyerahan STNK',
] as const;

function formatPassStatusLabel(status: PassStatus): string {
  switch (status) {
    case 'LULUS':
      return 'LULUS';
    case 'LULUS_DENGAN_PERINGATAN':
      return 'LULUS DENGAN PERINGATAN';
    case 'GAGAL':
      return 'GAGAL';
  }
}

interface FinalSummaryModalProps {
  result: ReplicationResult | null;
  isOpen: boolean;
  onClose: () => void;
  onReplay: () => void;
}

export function FinalSummaryModal({
  result,
  isOpen,
  onClose,
  onReplay,
}: FinalSummaryModalProps) {
  if (!isOpen || !result) return null;

  const passEval = evaluatePass(result);
  const statusStyles =
    passEval.passStatus === 'LULUS'
      ? {
          box: 'border-emerald-300 bg-emerald-50 text-emerald-900',
          title: 'text-emerald-800',
          Icon: CheckCircle2,
        }
      : passEval.passStatus === 'LULUS_DENGAN_PERINGATAN'
        ? {
            box: 'border-amber-300 bg-amber-50 text-amber-900',
            title: 'text-amber-800',
            Icon: AlertTriangle,
          }
        : {
            box: 'border-red-300 bg-red-50 text-red-900',
            title: 'text-red-800',
            Icon: XCircle,
          };

  const StatusIcon = statusStyles.Icon;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="summary-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header Modal */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2
              id="summary-modal-title"
              className="text-lg font-bold tracking-tight text-slate-900"
            >
              Ringkasan Akhir Simulasi SAMSAT
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500">
              Skenario {result.scenario} · Seed {result.seed} · Loket ({result.countersPerStage.join(', ')}) · Selesai pukul {formatSimClock(result.simEndTime)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup ringkasan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Status Kelulusan Tunggal (evaluatePass) */}
          <div className={`rounded-xl border p-4 ${statusStyles.box}`}>
            <div className="flex items-center gap-2.5">
              <StatusIcon className="h-5 w-5 shrink-0" />
              <span className={`text-sm font-bold ${statusStyles.title}`}>
                Status Evaluasi: {formatPassStatusLabel(passEval.passStatus)}
              </span>
            </div>

            {passEval.failReasons.length > 0 && (
              <div className="mt-2.5 rounded-lg border border-red-200 bg-white/80 p-3 text-xs text-red-900">
                <div className="font-bold text-red-800">Alasan Gagal</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 tabular-nums">
                  {passEval.failReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

            {passEval.warnings.length > 0 && (
              <div className="mt-2.5 rounded-lg border border-amber-200 bg-white/80 p-3 text-xs text-amber-900">
                <div className="font-bold text-amber-800">
                  Peringatan Kapasitas Berlebih
                </div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 tabular-nums">
                  {passEval.warnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Metrik Utama */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Wq Rata-rata (≤ 20)</dt>
              <dd
                className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                  result.avgTotalWaitTime <= 20 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {result.avgTotalWaitTime.toFixed(4)} mnt
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Wq P90 (≤ 35)</dt>
              <dd
                className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                  result.p90TotalWaitTime <= 35 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {result.p90TotalWaitTime.toFixed(4)} mnt
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Waktu Total di Sistem</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {result.avgTimeInSystem.toFixed(2)} mnt
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Throughput Total</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {result.throughput} warga
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Layanan ≤ 20 Menit</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {result.pctWaitWithin20Min.toFixed(1)}%
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Tahap Bottleneck</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-red-700">
                Tahap {result.bottleneckStage}
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Waktu Antrean Puncak</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {formatSimClock(result.peakQueueTime)}{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  ({result.peakQueueTime.toFixed(1)} mnt)
                </span>
              </dd>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <dt className="text-[11px] text-slate-500">Waktu Lembur</dt>
              <dd className="mt-0.5 font-mono text-base font-bold tabular-nums text-slate-900">
                {result.overtime.toFixed(2)} mnt
              </dd>
            </div>
          </dl>

          {/* Tabel Per Tahap */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr className="border-b border-slate-200">
                  <th className="px-3.5 py-2.5 font-semibold">Tahap</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    Lq Maksimum
                  </th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    Utilisasi Jam Puncak (08–11)
                  </th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    Utilisasi Harian (informasi)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {STAGE_NAMES.map((name, idx) => {
                  const maxQ = result.maxQueueLengthPerStage[idx] ?? 0;
                  const peakU = result.utilizationPeakPerStage[idx] ?? 0;
                  const dailyU = result.utilizationPerStage[idx] ?? 0;
                  const isBottleneck = result.bottleneckStage === idx + 1;
                  const peakColor =
                    peakU > 0.9
                      ? 'text-red-700'
                      : peakU < 0.7
                        ? 'text-amber-700'
                        : 'text-emerald-700';

                  return (
                    <tr key={name} className={isBottleneck ? 'bg-red-50/40' : undefined}>
                      <td className="px-3.5 py-2.5 font-medium text-slate-900">
                        Tahap {idx + 1} · {name}
                        {isBottleneck && (
                          <span className="ml-2 rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            BOTTLENECK
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {maxQ} warga
                      </td>
                      <td
                        className={`px-3.5 py-2.5 text-right font-mono font-bold tabular-nums ${peakColor}`}
                      >
                        {(peakU * 100).toFixed(2)}%
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {(dailyU * 100).toFixed(2)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer Modal */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onReplay}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Putar Ulang Simulasi
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
