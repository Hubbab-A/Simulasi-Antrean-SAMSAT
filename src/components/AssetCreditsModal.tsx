import { useEffect, useState } from 'react';
import { Award, Check, X } from 'lucide-react';
import { assetManager, type AssetItemRecord } from '../assets';

interface AssetCreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface DraftCredit {
  author: string;
  license: string;
}

export function AssetCreditsModal({ isOpen, onClose }: AssetCreditsModalProps) {
  const [records, setRecords] = useState<readonly AssetItemRecord[]>(() =>
    assetManager.getRecords(),
  );
  const [drafts, setDrafts] = useState<Record<string, DraftCredit>>({});
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const current = assetManager.getRecords();
    setRecords(current);
    const initialDrafts: Record<string, DraftCredit> = {};
    for (const r of current) {
      initialDrafts[r.path] = {
        author: r.credit.author ?? '',
        license: r.credit.license ?? '',
      };
    }
    setDrafts(initialDrafts);
    setSavedNotice(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleFieldChange = (
    pathStr: string,
    field: keyof DraftCredit,
    value: string,
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [pathStr]: {
        author: prev[pathStr]?.author ?? '',
        license: prev[pathStr]?.license ?? '',
        [field]: value,
      },
    }));
    setSavedNotice(false);
  };

  const handleSaveAll = () => {
    for (const rec of records) {
      const d = drafts[rec.path];
      if (d) {
        assetManager.saveCredit(rec.path, d);
      }
    }
    setRecords(assetManager.getRecords());
    setSavedNotice(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-credits-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-sky-700" />
            <h2
              id="asset-credits-title"
              className="text-base font-bold text-slate-900"
            >
              Kredit Aset 3D, Tekstur &amp; HDRI
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Tutup modal kredit aset"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="mb-3 text-xs text-slate-600">
            Catat pembuat (author) dan lisensi tiap berkas di <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">public/</code>. Perubahan disimpan otomatis di peramban (<code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">localStorage</code>).
          </p>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Berkas</th>
                  <th className="px-3 py-2 font-semibold">Pembuat / Author</th>
                  <th className="px-3 py-2 font-semibold">Lisensi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((rec) => {
                  const draft = drafts[rec.path] ?? { author: '', license: '' };
                  return (
                    <tr key={rec.path} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium text-slate-900">{rec.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {rec.relativePath}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          type="text"
                          placeholder="Contoh: Poly Haven / Mixamo"
                          value={draft.author}
                          onChange={(e) =>
                            handleFieldChange(rec.path, 'author', e.target.value)
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <input
                          type="text"
                          placeholder="Contoh: CC0 / CC-BY 4.0"
                          value={draft.license}
                          onChange={(e) =>
                            handleFieldChange(rec.path, 'license', e.target.value)
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <div className="text-xs font-medium text-emerald-700">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5" />
                Kredit aset tersimpan ke localStorage
              </span>
            ) : (
              <span className="text-slate-500">{records.length} berkas terdaftar</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              className="rounded-lg bg-sky-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-800 cursor-pointer"
            >
              Simpan Kredit
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
