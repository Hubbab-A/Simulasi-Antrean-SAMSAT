import { formatSimClock } from './layout';

interface PeakTimeStripProps {
  simMinutes: number;
  isPeakWindow: boolean;
  isFinished: boolean;
}

export function PeakTimeStrip({ simMinutes, isPeakWindow, isFinished }: PeakTimeStripProps) {
  const totalDayMinutes = 420; // 08.00 - 15.00
  const peakEndMinutes = 180; // 11.00
  const peakWidthPct = (peakEndMinutes / totalDayMinutes) * 100;
  const markerPct = Math.min(100, Math.max(0, (simMinutes / totalDayMinutes) * 100));

  const ticks = [
    { label: '08:00', min: 0 },
    { label: '09:00', min: 60 },
    { label: '10:00', min: 120 },
    { label: '11:00', min: 180 },
    { label: '12:00', min: 240 },
    { label: '13:00', min: 300 },
    { label: '14:00', min: 360 },
    { label: '15:00', min: 420 },
  ];

  return (
    <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 shadow-sm">
      <div className="mb-1.5 flex items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2.5">
          <span className="font-semibold text-slate-800">Pita Waktu Operasional (08.00–15.00)</span>
          {isPeakWindow && !isFinished ? (
            <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-800">
              JAM PUNCAK
            </span>
          ) : simMinutes > peakEndMinutes ? (
            <span className="font-mono text-[11px] text-slate-500">
              Di luar jam puncak (nilai puncak dibekukan)
            </span>
          ) : null}
        </div>
        <div className="font-mono text-xs font-semibold tabular-nums text-slate-700">
          {formatSimClock(simMinutes)}
          {simMinutes > totalDayMinutes ? ` (+${Math.round(simMinutes - totalDayMinutes)} mnt lembur)` : ''}
        </div>
      </div>

      {/* Strip progress 08.00 - 15.00 dengan blok jam puncak 08.00 - 11.00 */}
      <div className="relative h-3 w-full overflow-hidden rounded-md bg-slate-200">
        {/* Jendela jam puncak 08.00-11.00 */}
        <div
          className="absolute inset-y-0 left-0 bg-amber-300/80 border-r-2 border-amber-600"
          style={{ width: `${peakWidthPct}%` }}
          title="Jam Puncak 08.00 - 11.00"
        />

        {/* Jejak waktu berjalan */}
        <div
          className="absolute inset-y-0 left-0 bg-sky-600/35"
          style={{ width: `${markerPct}%` }}
        />

        {/* Penanda posisi jam simulasi saat ini */}
        <div
          className="absolute inset-y-0 w-1 -translate-x-1/2 bg-slate-900"
          style={{ left: `${markerPct}%` }}
        />
      </div>

      <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-slate-500">
        {ticks.map((t) => (
          <span
            key={t.min}
            className={t.min === 180 ? 'font-semibold text-amber-700' : undefined}
          >
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}
