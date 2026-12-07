import { useEffect, useState } from 'react';
import { Award, Boxes, Check, ChevronDown, ChevronUp, Save } from 'lucide-react';
import {
  ALL_EDITABLE_ASSET_ROLES,
  assetManager,
  isModelExtension,
  type AssetItemRecord,
  type AssetRole,
  type ModelTransformOverride,
} from '../assets';

interface AssetPanelProps {
  onOpenCredits: () => void;
}

function formatByteSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getStatusClass(status: AssetItemRecord['status']): string {
  switch (status) {
    case 'Termuat':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800';
    case 'Error':
      return 'border-red-200 bg-red-50 text-red-800';
    case 'Memuat':
      return 'border-sky-200 bg-sky-50 text-sky-800';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600';
  }
}

export function AssetPanel({ onOpenCredits }: AssetPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [transformDrafts, setTransformDrafts] = useState<
    Record<string, ModelTransformOverride>
  >({});
  const [savedPath, setSavedPath] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setRevision((r) => r + 1);
    const unsub1 = assetManager.subscribe(sync);
    const unsub2 = assetManager.subscribeProgress(sync);
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  void revision;
  const records = assetManager.getRecords();
  const counts = assetManager.getSummaryCounts();

  const getDraft = (rec: AssetItemRecord): ModelTransformOverride => {
    return transformDrafts[rec.path] ?? rec.transform;
  };

  const handleDraftField = (
    rec: AssetItemRecord,
    field: keyof ModelTransformOverride,
    raw: string,
  ) => {
    const parsed = parseFloat(raw);
    const current = getDraft(rec);
    setTransformDrafts((prev) => ({
      ...prev,
      [rec.path]: {
        ...current,
        [field]: Number.isFinite(parsed)
          ? parsed
          : field === 'scale'
            ? 1
            : 0,
      },
    }));
  };

  const handleSaveTransform = (rec: AssetItemRecord) => {
    const draft = getDraft(rec);
    assetManager.saveTransformOverride(rec.path, draft);
    setSavedPath(rec.path);
    setTimeout(() => {
      setSavedPath((cur) => (cur === rec.path ? null : cur));
    }, 1500);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-2 text-left text-sm font-bold text-slate-900 hover:text-sky-700 cursor-pointer"
        >
          <Boxes className="h-4 w-4 text-sky-700" />
          <span>Aset 3D &amp; Lingkungan</span>
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-slate-700">
            {counts.loadedFiles}/{counts.totalFiles} termuat
          </span>
          {counts.errorFiles > 0 && (
            <span className="rounded bg-red-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-red-700">
              {counts.errorFiles} error
            </span>
          )}
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenCredits}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <Award className="h-3.5 w-3.5 text-sky-700" />
          Kredit aset
        </button>
      </div>

      {isOpen && (
        <div className="space-y-4 border-t border-slate-200 p-4">
          {/* Ringkasan Jumlah Aset per Peran */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-800">Orang</div>
              <dl className="mt-1.5 space-y-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                <div className="flex justify-between">
                  <dt>Warga:</dt>
                  <dd className="font-semibold text-slate-900">{counts.citizen}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Petugas:</dt>
                  <dd className="font-semibold text-slate-900">{counts.staff}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Satpam:</dt>
                  <dd className="font-semibold text-slate-900">{counts.guard}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-800">Animasi</div>
              <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                <div className="flex justify-between">
                  <dt>idle:</dt>
                  <dd className="font-semibold text-slate-900">{counts.animations.idle}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>sitIdle:</dt>
                  <dd className="font-semibold text-slate-900">{counts.animations.sitIdle}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>walk:</dt>
                  <dd className="font-semibold text-slate-900">{counts.animations.walk}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>sit:</dt>
                  <dd className="font-semibold text-slate-900">{counts.animations.sit}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>talk:</dt>
                  <dd className="font-semibold text-slate-900">{counts.animations.talk}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>type:</dt>
                  <dd className="font-semibold text-slate-900">{counts.animations.type}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs xl:col-span-2">
              <div className="font-semibold text-slate-800">Properti</div>
              <dl className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                <div className="flex justify-between">
                  <dt>chair:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.chair}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>waitChair:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.waitingChair}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>desk:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.desk}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>cabinet:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.cabinet}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>plant:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.plant}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>bin:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.bin}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>ac:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.ac}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>monitor:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.monitor}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>unused:</dt>
                  <dd className="font-semibold text-slate-900">{counts.props.unused}</dd>
                </div>
              </dl>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs">
              <div className="font-semibold text-slate-800">Kendaraan, Tekstur &amp; HDRI</div>
              <dl className="mt-1.5 space-y-0.5 font-mono text-[11px] tabular-nums text-slate-600">
                <div className="flex justify-between">
                  <dt>Motor / Mobil / Umum:</dt>
                  <dd className="font-semibold text-slate-900">
                    {counts.vehicles.motor} / {counts.vehicles.car} / {counts.vehicles.general}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt>Tekstur PBR:</dt>
                  <dd className="font-semibold text-slate-900">{counts.textures}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>HDRI Lingkungan:</dt>
                  <dd className="font-semibold text-slate-900">{counts.hdri}</dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Tabel Daftar Berkas & Pengaturan Peran / Transformasi */}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Berkas</th>
                  <th className="px-3 py-2 text-right font-semibold">Ukuran</th>
                  <th className="px-3 py-2 font-semibold">Peran Terdeteksi</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Ubah Peran</th>
                  <th className="px-3 py-2 font-semibold">
                    Skala · Rotasi Y (°) · Offset Y (m)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((rec) => {
                  const isModel = isModelExtension(rec.ext);
                  const draft = getDraft(rec);
                  const isSaved = savedPath === rec.path;

                  return (
                    <tr key={rec.path} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium text-slate-900">{rec.name}</div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {rec.relativePath}
                        </div>
                      </td>

                      <td className="px-3 py-2 text-right align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatByteSize(rec.sizeBytes)}
                      </td>

                      <td className="px-3 py-2 align-top font-mono text-[11px] text-slate-700 whitespace-nowrap">
                        {rec.detectedRole}
                      </td>

                      <td className="px-3 py-2 align-top whitespace-nowrap">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${getStatusClass(
                            rec.status,
                          )}`}
                          title={rec.errorMessage}
                        >
                          {rec.status}
                        </span>
                        {rec.errorMessage && (
                          <div className="mt-0.5 text-[10px] text-red-600">
                            {rec.errorMessage}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2 align-top">
                        <select
                          aria-label={`Ubah peran untuk ${rec.name}`}
                          value={rec.effectiveRole}
                          onChange={(e) =>
                            assetManager.setRoleOverride(
                              rec.path,
                              e.target.value as AssetRole,
                            )
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-sky-600 focus:outline-none"
                        >
                          {ALL_EDITABLE_ASSET_ROLES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-3 py-2 align-top">
                        {isModel ? (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <input
                                type="number"
                                step={0.05}
                                min={0.05}
                                aria-label={`Skala ${rec.name}`}
                                value={draft.scale}
                                onChange={(e) =>
                                  handleDraftField(rec, 'scale', e.target.value)
                                }
                                className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] tabular-nums text-slate-900"
                                title="Skala"
                              />
                              <input
                                type="number"
                                step={15}
                                aria-label={`Rotasi Y ${rec.name}`}
                                value={draft.rotationY}
                                onChange={(e) =>
                                  handleDraftField(rec, 'rotationY', e.target.value)
                                }
                                className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] tabular-nums text-slate-900"
                                title="Rotasi Y (derajat)"
                              />
                              <input
                                type="number"
                                step={0.05}
                                aria-label={`Offset Y ${rec.name}`}
                                value={draft.offsetY}
                                onChange={(e) =>
                                  handleDraftField(rec, 'offsetY', e.target.value)
                                }
                                className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] tabular-nums text-slate-900"
                                title="Offset Y (meter)"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveTransform(rec)}
                                className="inline-flex items-center gap-1 rounded border border-sky-700 bg-sky-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-800 cursor-pointer"
                              >
                                {isSaved ? (
                                  <>
                                    <Check className="h-3 w-3" />
                                    Tersimpan
                                  </>
                                ) : (
                                  <>
                                    <Save className="h-3 w-3" />
                                    Simpan
                                  </>
                                )}
                              </button>
                            </div>

                            {rec.effectiveRole.startsWith('person:') &&
                              rec.finalHeightMeters !== undefined && (
                                <div className="space-y-0.5 font-mono text-[10px] tabular-nums text-slate-600">
                                  <div>
                                    Tinggi: <strong className="text-slate-900">{rec.finalHeightMeters.toFixed(2)} m</strong>
                                    {' · '}Sole: <strong className="text-slate-900">{((rec.soleOffsetMeters ?? 0) * 100).toFixed(1)} cm</strong>
                                    {' · '}Koreksi Y:{' '}
                                    <strong className="text-slate-900">
                                      {(rec.groundCorrectionCm ?? 0) >= 0 ? '+' : ''}
                                      {(rec.groundCorrectionCm ?? 0).toFixed(1)} cm
                                    </strong>
                                  </div>
                                  {rec.calibrationWarning && (
                                    <div className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                      Peringatan: {rec.calibrationWarning}
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
