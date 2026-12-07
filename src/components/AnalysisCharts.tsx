import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ErrorBar,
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
import { computeBoxPlotQuantiles } from '../analysis/stats';
import type { ScenarioAnalysisSummary } from '../analysis/types';
import { formatSimClock } from '../scene/layout';
import type { ScenarioId } from '../sim';

const SCENARIO_COLORS: Record<ScenarioId, string> = {
  A: '#dc2626',
  B: '#2563eb',
  C: '#0d9488',
  D: '#7c3aed',
  E: '#d97706',
  CUSTOM: '#475569',
};

interface AnalysisChartsProps {
  summaries: ScenarioAnalysisSummary[];
}

export function AnalysisCharts({ summaries }: AnalysisChartsProps) {
  const [queueMode, setQueueMode] = useState<'total' | 0 | 1 | 2>('total');

  const wqBarData = useMemo(
    () =>
      summaries.map((s) => ({
        scenario: `Skenario ${s.scenario}`,
        scenarioId: s.scenario,
        wqMean: Number(s.wqAvg.mean.toFixed(3)),
        wqCiHalfWidth: Number(s.wqAvg.halfWidth.toFixed(3)),
        ciLow: s.wqAvg.ciLow,
        ciHigh: s.wqAvg.ciHigh,
      })),
    [summaries],
  );

  const peakUtilData = useMemo(
    () =>
      summaries.map((s) => ({
        scenario: `Skenario ${s.scenario}`,
        t1: Number(((s.utilizationPeakPerStage[0]?.mean ?? 0) * 100).toFixed(2)),
        t2: Number(((s.utilizationPeakPerStage[1]?.mean ?? 0) * 100).toFixed(2)),
        t3: Number(((s.utilizationPeakPerStage[2]?.mean ?? 0) * 100).toFixed(2)),
      })),
    [summaries],
  );

  const passRateData = useMemo(
    () =>
      summaries.map((s) => ({
        scenario: `Skenario ${s.scenario}`,
        passRate: Number(s.passRatePercent.toFixed(1)),
      })),
    [summaries],
  );

  const boxPlotData = useMemo(
    () =>
      summaries.map((s) => ({
        scenario: s.scenario,
        ...computeBoxPlotQuantiles(s.replicationWqValues),
      })),
    [summaries],
  );

  const { queueSeriesData, maxTime } = useMemo(() => {
    let maxT = 420;
    for (const s of summaries) {
      const last = s.meanQueueSeries[s.meanQueueSeries.length - 1];
      if (last && last.time > maxT) maxT = last.time;
    }
    const rows: Array<Record<string, number>> = [];
    for (let t = 0; t <= maxT; t++) {
      const row: Record<string, number> = { time: t };
      for (const s of summaries) {
        const pt = s.meanQueueSeries[t];
        const val = pt
          ? queueMode === 'total'
            ? pt.totalQueue
            : (pt.queues[queueMode] ?? 0)
          : 0;
        row[s.scenario] = Number(val.toFixed(2));
      }
      rows.push(row);
    }
    return { queueSeriesData: rows, maxTime: maxT };
  }, [summaries, queueMode]);

  // Skala SVG Box Plot
  const boxMaxVal = useMemo(() => {
    let m = 25;
    for (const b of boxPlotData) {
      if (b.max > m) m = b.max;
    }
    return Math.ceil(m * 1.1);
  }, [boxPlotData]);

  if (summaries.length === 0) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Grafik 1: Bar Chart Wq Rata-rata + Error Bar CI 95% */}
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Wq Rata-rata per Skenario (CI 95%)
            </h3>
            <p className="text-xs text-slate-500">
              Garis putus merah menandai target maksimum Wq rata-rata ≤ 20 menit.
            </p>
          </div>
          <div className="h-[270px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={wqBarData}
                margin={{ top: 14, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="scenario" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit=" m" />
                <Tooltip
                  formatter={(value, _name, item) => {
                    const p = item?.payload as (typeof wqBarData)[number] | undefined;
                    if (!p) return [`${value} menit`, 'Wq Rata-rata'];
                    return [
                      `${p.wqMean.toFixed(2)} ± ${p.wqCiHalfWidth.toFixed(2)} mnt (CI 95%: ${p.ciLow.toFixed(2)}–${p.ciHigh.toFixed(2)})`,
                      'Wq Rata-rata',
                    ];
                  }}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '8px',
                    borderColor: '#cbd5e1',
                  }}
                />
                <ReferenceLine
                  y={20}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: 'Target ≤ 20 mnt',
                    position: 'insideTopRight',
                    fill: '#b91c1c',
                    fontSize: 11,
                  }}
                />
                <Bar dataKey="wqMean" name="Wq Rata-rata" radius={[4, 4, 0, 0]}>
                  {wqBarData.map((entry) => (
                    <Cell
                      key={entry.scenarioId}
                      fill={entry.wqMean <= 20 ? '#0284c7' : '#dc2626'}
                    />
                  ))}
                  <ErrorBar
                    dataKey="wqCiHalfWidth"
                    width={8}
                    strokeWidth={2}
                    stroke="#0f172a"
                    direction="y"
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Grafik 2: Bar Chart % Replikasi Lulus */}
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Persentase Replikasi Lulus per Skenario
            </h3>
            <p className="text-xs text-slate-500">
              Proporsi replikasi yang berstatus LULUS atau LULUS DENGAN PERINGATAN (patokan 80%).
            </p>
          </div>
          <div className="h-[270px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={passRateData}
                margin={{ top: 14, right: 16, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="scenario" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} unit="%" />
                <Tooltip
                  formatter={(value) => [`${value}%`, '% Replikasi Lulus']}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '8px',
                    borderColor: '#cbd5e1',
                  }}
                />
                <ReferenceLine
                  y={80}
                  stroke="#0369a1"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  label={{
                    value: 'Patokan 80%',
                    position: 'insideTopRight',
                    fill: '#0369a1',
                    fontSize: 11,
                  }}
                />
                <Bar dataKey="passRate" name="% Replikasi Lulus" radius={[4, 4, 0, 0]}>
                  {passRateData.map((entry) => (
                    <Cell
                      key={entry.scenario}
                      fill={
                        entry.passRate >= 80
                          ? '#059669'
                          : entry.passRate >= 50
                            ? '#d97706'
                            : '#dc2626'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Grafik 3: Bar Chart Utilisasi Jam Puncak Per Tahap Per Skenario */}
      <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3">
          <h3 className="text-sm font-bold text-slate-900">
            Utilisasi Jam Puncak (08.00–11.00) per Tahap per Skenario
          </h3>
          <p className="text-xs text-slate-500">
            Garis merah (90%): batas maksimum kelulusan. Garis kuning putus-putus (70%): nilai di bawah 70% hanya peringatan kapasitas berlebih (tidak menggagalkan).
          </p>
        </div>
        <div className="h-[290px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={peakUtilData}
              margin={{ top: 16, right: 20, left: 0, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="scenario" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis
                domain={[0, (dataMax: number) => Math.max(105, Math.ceil(dataMax + 5))]}
                tick={{ fontSize: 11, fill: '#475569' }}
                unit="%"
              />
              <Tooltip
                formatter={(value, name) => [`${value}%`, String(name)]}
                contentStyle={{
                  fontSize: '12px',
                  borderRadius: '8px',
                  borderColor: '#cbd5e1',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <ReferenceLine
                y={90}
                stroke="#dc2626"
                strokeWidth={1.5}
                label={{
                  value: '90% Batas Maks',
                  position: 'insideTopRight',
                  fill: '#b91c1c',
                  fontSize: 11,
                }}
              />
              <ReferenceLine
                y={70}
                stroke="#d97706"
                strokeDasharray="5 5"
                strokeWidth={1.5}
                label={{
                  value: '70% (< 70% hanya peringatan)',
                  position: 'insideBottomRight',
                  fill: '#b45309',
                  fontSize: 11,
                }}
              />
              <Bar dataKey="t1" name="Tahap 1 (Berkas)" fill="#2563eb" radius={[3, 3, 0, 0]} />
              <Bar dataKey="t2" name="Tahap 2 (Pajak)" fill="#0d9488" radius={[3, 3, 0, 0]} />
              <Bar dataKey="t3" name="Tahap 3 (STNK)" fill="#7c3aed" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Grafik 4: Box Plot Sebaran Wq Rata-rata Antar Replikasi */}
      <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3">
          <h3 className="text-sm font-bold text-slate-900">
            Box Plot Sebaran Wq Rata-rata Antar Replikasi per Skenario
          </h3>
          <p className="text-xs text-slate-500">
            Menampilkan minimum, kuartil bawah (Q1), median, kuartil atas (Q3), maksimum, serta titik rata-rata (berlian putih). Garis putus merah = batas 20 menit.
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox="0 0 760 250"
            className="h-[250px] w-full min-w-[540px]"
            role="img"
            aria-label="Box plot sebaran Wq rata-rata antar replikasi per skenario"
          >
            {/* Grid Y */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const val = boxMaxVal * frac;
              const y = 210 - frac * 180;
              return (
                <g key={frac}>
                  <line x1={55} y1={y} x2={735} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                  <text
                    x={48}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 font-mono text-[10px]"
                  >
                    {val.toFixed(0)}
                  </text>
                </g>
              );
            })}

            {/* Target 20 menit */}
            {20 <= boxMaxVal && (
              <g>
                <line
                  x1={55}
                  y1={210 - (20 / boxMaxVal) * 180}
                  x2={735}
                  y2={210 - (20 / boxMaxVal) * 180}
                  stroke="#dc2626"
                  strokeDasharray="5 4"
                  strokeWidth={1.5}
                />
                <text
                  x={730}
                  y={210 - (20 / boxMaxVal) * 180 - 5}
                  textAnchor="end"
                  className="fill-red-700 font-mono text-[10px] font-semibold"
                >
                  Target 20 mnt
                </text>
              </g>
            )}

            {/* Axis Y label */}
            <text
              x={16}
              y={120}
              textAnchor="middle"
              transform="rotate(-90 16 120)"
              className="fill-slate-600 text-[11px] font-medium"
            >
              Wq Rata-rata (menit)
            </text>

            {/* Boxes per scenario */}
            {boxPlotData.map((b, idx) => {
              const colWidth = 660 / boxPlotData.length;
              const cx = 65 + colWidth * (idx + 0.5);
              const toY = (v: number) => 210 - (v / boxMaxVal) * 180;
              const yMin = toY(b.min);
              const yQ1 = toY(b.q1);
              const yMed = toY(b.median);
              const yQ3 = toY(b.q3);
              const yMax = toY(b.max);
              const yMean = toY(b.mean);
              const color = SCENARIO_COLORS[b.scenario];

              return (
                <g key={b.scenario}>
                  {/* Whisker line */}
                  <line x1={cx} y1={yMax} x2={cx} y2={yMin} stroke="#334155" strokeWidth={1.5} />
                  <line x1={cx - 12} y1={yMax} x2={cx + 12} y2={yMax} stroke="#334155" strokeWidth={1.5} />
                  <line x1={cx - 12} y1={yMin} x2={cx + 12} y2={yMin} stroke="#334155" strokeWidth={1.5} />

                  {/* IQR Box */}
                  <rect
                    x={cx - 24}
                    y={yQ3}
                    width={48}
                    height={Math.max(2, yQ1 - yQ3)}
                    fill={color}
                    fillOpacity={0.22}
                    stroke={color}
                    strokeWidth={2}
                    rx={3}
                  />

                  {/* Median */}
                  <line
                    x1={cx - 24}
                    y1={yMed}
                    x2={cx + 24}
                    y2={yMed}
                    stroke={color}
                    strokeWidth={2.5}
                  />

                  {/* Mean diamond */}
                  <polygon
                    points={`${cx},${yMean - 5} ${cx + 5},${yMean} ${cx},${yMean + 5} ${cx - 5},${yMean}`}
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth={1.5}
                  />

                  <text
                    x={cx}
                    y={232}
                    textAnchor="middle"
                    className="fill-slate-800 text-[11px] font-semibold"
                  >
                    Skenario {b.scenario}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-3 overflow-x-auto border-t border-slate-100 pt-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-500">
                <th className="py-1 pr-3 font-medium">Skenario</th>
                <th className="px-2 py-1 text-right font-medium">Min</th>
                <th className="px-2 py-1 text-right font-medium">Q1</th>
                <th className="px-2 py-1 text-right font-medium">Median</th>
                <th className="px-2 py-1 text-right font-medium">Rata-rata</th>
                <th className="px-2 py-1 text-right font-medium">Q3</th>
                <th className="py-1 pl-2 text-right font-medium">Maks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {boxPlotData.map((b) => (
                <tr key={b.scenario}>
                  <td className="py-1 pr-3 font-sans font-semibold text-slate-800">
                    Skenario {b.scenario}
                  </td>
                  <td className="px-2 py-1 text-right">{b.min.toFixed(2)}</td>
                  <td className="px-2 py-1 text-right">{b.q1.toFixed(2)}</td>
                  <td className="px-2 py-1 text-right font-semibold">{b.median.toFixed(2)}</td>
                  <td className="px-2 py-1 text-right text-sky-700">{b.mean.toFixed(2)}</td>
                  <td className="px-2 py-1 text-right">{b.q3.toFixed(2)}</td>
                  <td className="py-1 pl-2 text-right">{b.max.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Grafik 5: Garis Rata-rata Panjang Antrean per Menit (08.00-15.00+) */}
      <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Rata-rata Panjang Antrean per Menit Antar Replikasi
            </h3>
            <p className="text-xs text-slate-500">
              Area kuning teduh menunjukkan jam puncak (08.00–11.00).
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
            {(
              [
                { id: 'total', label: 'Total Antrean' },
                { id: 0, label: 'Tahap 1' },
                { id: 1, label: 'Tahap 2' },
                { id: 2, label: 'Tahap 3' },
              ] as const
            ).map((opt) => (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => setQueueMode(opt.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors cursor-pointer ${
                  queueMode === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[290px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={queueSeriesData}
              margin={{ top: 10, right: 16, left: 0, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <ReferenceArea
                x1={0}
                x2={180}
                fill="#fef3c7"
                fillOpacity={0.65}
                ifOverflow="extendDomain"
              />
              <XAxis
                dataKey="time"
                type="number"
                domain={[0, maxTime]}
                ticks={[0, 60, 120, 180, 240, 300, 360, 420]}
                tickFormatter={(v) => formatSimClock(Number(v))}
                tick={{ fontSize: 11, fill: '#475569' }}
              />
              <YAxis tick={{ fontSize: 11, fill: '#475569' }} width={36} />
              <Tooltip
                labelFormatter={(v) => `Jam ${formatSimClock(Number(v))} (menit ${v})`}
                formatter={(val, name) => [`${val} warga`, String(name)]}
                contentStyle={{
                  fontSize: '12px',
                  borderRadius: '8px',
                  borderColor: '#cbd5e1',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              {summaries.map((s) => (
                <Line
                  key={s.scenario}
                  type="monotone"
                  dataKey={s.scenario}
                  name={`Skenario ${s.scenario}`}
                  stroke={SCENARIO_COLORS[s.scenario]}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
