import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, ScrollText } from 'lucide-react';
import type { SimOutputEvent } from '../sim';
import { formatSimClock } from '../scene/layout';

export interface EventLogEntry {
  id: number;
  time: number;
  clock: string;
  type: SimOutputEvent['type'];
  citizenId: number | null;
  stage: number | null;
  counterId: number | null;
  message: string;
}

export function formatSimEventToLogEntry(
  id: number,
  ev: SimOutputEvent,
): EventLogEntry {
  const clock = formatSimClock(ev.time);
  switch (ev.type) {
    case 'arrival':
      return {
        id,
        time: ev.time,
        clock,
        type: ev.type,
        citizenId: ev.citizenId,
        stage: ev.stage + 1,
        counterId: null,
        message: `${clock} Warga #${ev.citizenId} ${
          ev.isInitial ? 'sudah menunggu sejak buka' : 'tiba'
        } (antrean #${ev.queueNumber}, ${
          ev.incompleteDoc ? 'berkas tidak lengkap' : 'berkas lengkap'
        })`,
      };
    case 'serviceStart':
      return {
        id,
        time: ev.time,
        clock,
        type: ev.type,
        citizenId: ev.citizenId,
        stage: ev.stage + 1,
        counterId: ev.counterId,
        message: `${clock} Warga #${ev.citizenId} mulai dilayani di Loket T${
          ev.stage + 1
        }-${String(ev.counterId).padStart(2, '0')}, tunggu ${ev.waitTime.toFixed(1)} menit`,
      };
    case 'serviceEnd':
      return {
        id,
        time: ev.time,
        clock,
        type: ev.type,
        citizenId: ev.citizenId,
        stage: ev.stage + 1,
        counterId: ev.counterId,
        message: `${clock} Warga #${ev.citizenId} selesai dilayani di Loket T${
          ev.stage + 1
        }-${String(ev.counterId).padStart(2, '0')} (durasi ${ev.serviceDuration.toFixed(1)} menit)`,
      };
    case 'exit':
      return {
        id,
        time: ev.time,
        clock,
        type: ev.type,
        citizenId: ev.citizenId,
        stage: 3,
        counterId: null,
        message: `${clock} Warga #${ev.citizenId} keluar sistem (total tunggu ${ev.totalWaitTime.toFixed(
          1,
        )} menit, di sistem ${ev.totalTimeInSystem.toFixed(1)} menit)`,
      };
    case 'counterOpened':
      return {
        id,
        time: ev.time,
        clock,
        type: ev.type,
        citizenId: null,
        stage: ev.stage + 1,
        counterId: ev.counterId,
        message: `${clock} Loket tambahan T${ev.stage + 1}-${String(
          ev.counterId,
        ).padStart(2, '0')} DIBUKA (aktif: ${ev.activeCount})`,
      };
    case 'counterClosed':
      return {
        id,
        time: ev.time,
        clock,
        type: ev.type,
        citizenId: null,
        stage: ev.stage + 1,
        counterId: ev.counterId,
        message: `${clock} Loket tambahan T${ev.stage + 1}-${String(
          ev.counterId,
        ).padStart(2, '0')} DITUTUP (aktif: ${ev.activeCount})`,
      };
  }
}

function escapeCsvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

interface EventLogPanelProps {
  recentEntries: EventLogEntry[];
  totalCount: number;
  getAllEntries: () => EventLogEntry[];
  scenario: string;
  seed: number;
}

export function EventLogPanel({
  recentEntries,
  totalCount,
  getAllEntries,
  scenario,
  seed,
}: EventLogPanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  const handleDownloadCsv = () => {
    const entries = getAllEntries();
    const header = [
      'No',
      'Waktu_Menit',
      'Jam',
      'Jenis_Kejadian',
      'Warga_ID',
      'Tahap',
      'Loket',
      'Keterangan',
    ].join(',');

    const rows = entries.map((e, idx) =>
      [
        String(idx + 1),
        e.time.toFixed(4),
        e.clock,
        e.type,
        e.citizenId !== null ? String(e.citizenId) : '',
        e.stage !== null ? String(e.stage) : '',
        e.counterId !== null ? String(e.counterId) : '',
        escapeCsvField(e.message),
      ].join(','),
    );

    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `log_samsat_skenario_${scenario}_seed_${seed}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <button
          type="button"
          onClick={() => setIsOpen((o) => !o)}
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 hover:text-sky-700 cursor-pointer"
        >
          <ScrollText className="h-4 w-4 text-slate-600" />
          <span>Log Kejadian Simulasi</span>
          <span className="font-mono text-xs font-normal tabular-nums text-slate-500">
            ({totalCount} total kejadian, tampil 50 terakhir)
          </span>
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        <button
          type="button"
          onClick={handleDownloadCsv}
          disabled={totalCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh log CSV
        </button>
      </div>

      {isOpen && (
        <div className="border-t border-slate-200 bg-slate-950 px-5 py-3">
          {recentEntries.length === 0 ? (
            <p className="font-mono text-xs text-slate-400">
              Belum ada kejadian tercatat. Tekan Mulai untuk menjalankan simulasi.
            </p>
          ) : (
            <ul className="max-h-64 space-y-1 overflow-y-auto font-mono text-xs leading-relaxed text-slate-200">
              {recentEntries.map((entry) => (
                <li
                  key={entry.id}
                  className={`border-b border-slate-900/80 pb-1 ${
                    entry.type === 'counterOpened'
                      ? 'text-emerald-300'
                      : entry.type === 'counterClosed'
                        ? 'text-amber-300'
                        : entry.type === 'exit'
                          ? 'text-sky-300'
                          : 'text-slate-200'
                  }`}
                >
                  {entry.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
