import { useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ErrorBar, Legend, Line, LineChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts';
import { Play, Square, RotateCcw, Download } from 'lucide-react';
import { GAME_META, type GameId, type SimResult, type SensitivityResult } from '../../simulation/runner';
import type { ParamDef } from '../../simulation/params';
import { histogram } from '../../engines/stats';
import { useSimWorker } from '../../hooks/useSimWorker';
import { Callout, InfoTip, NumberSlider, Panel, Progress, Segmented } from '../common/ui';
import { Heatmap } from '../charts/Heatmap';
import { GRID, SERIES } from '../charts/theme';
import { downloadCSV, downloadJSON } from '../../utils/download';
import { fmt, pct } from '../../utils/format';

const RUN_OPTIONS = [100, 500, 1000, 5000, 10000];

export function SimulationLab({ game, paramDefs, params, setParams, result, setResult, sens, setSens, extraControls, defaultStrategies, describeAssumptions, unitFmt }: {
  game: GameId;
  paramDefs: ParamDef[];
  params: Record<string, number | string>;
  setParams: (p: Record<string, number | string>) => void;
  result: SimResult | null;
  setResult: (r: SimResult | null) => void;
  sens: SensitivityResult | null;
  setSens: (r: SensitivityResult | null) => void;
  extraControls: ReactNode;
  defaultStrategies: string[];
  describeAssumptions: ReactNode;
  unitFmt: (v: number) => string;
}) {
  const meta = GAME_META[game];
  const [strategies, setStrategies] = useState<string[]>(defaultStrategies);
  const [runs, setRuns] = useState(500);
  const [seed, setSeed] = useState(2026);
  const [target, setTarget] = useState<number | ''>('');
  const [view, setView] = useState<'dist' | 'compare' | 'risk' | 'cdf' | 'converge' | 'metrics'>('dist');
  const [tab, setTab] = useState<'batch' | 'sens'>('batch');
  const [sx, setSx] = useState(paramDefs[0].key);
  const [sy, setSy] = useState<string>('');
  const [sStrategy, setSStrategy] = useState(defaultStrategies[defaultStrategies.length - 1]);
  const [cellRuns, setCellRuns] = useState(40);
  const w = useSimWorker();
  const val = (k: string) => {
    const d = paramDefs.find((p) => p.key === k);
    const v = params[k];
    return typeof v === 'number' ? v : d?.default ?? 0;
  };
  const toggle = (id: string) => setStrategies((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const start = () => {
    if (!strategies.length) return;
    w.run({ game, strategies, runs, seed, params }, (r) => setResult(r));
  };
  const grid = (k: string) => {
    const d = paramDefs.find((p) => p.key === k)!;
    const n = 5;
    return Array.from({ length: n }, (_, i) => Math.round((d.min + ((d.max - d.min) * i) / (n - 1)) / d.step) * d.step).map((v) => Math.round(v * 1000) / 1000).filter((v, i, a) => a.indexOf(v) === i);
  };
  const startSens = () => w.runSens({ game, strategy: sStrategy, seed, runsPerCell: cellRuns, params, x: { key: sx, values: grid(sx) }, y: sy ? { key: sy, values: grid(sy) } : undefined }, (r) => setSens(r));
  const lowerBetter = !meta.higherIsBetter;

  const charts = useMemo(() => {
    if (!result) return null;
    const all = result.results.flatMap((r) => r.outcomes.map((o) => o.primary));
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    const bins = histogram(all, 30, lo, hi).map((b) => b.mid);
    const hists = result.results.map((r) => histogram(r.outcomes.map((o) => o.primary), 30, lo, hi));
    const dist = bins.map((mid, i) => ({ x: mid, ...Object.fromEntries(result.results.map((r, k) => [r.label, hists[k][i].share])) }));
    const cdfX = Array.from({ length: 60 }, (_, i) => lo + ((hi - lo) * i) / 59);
    const cdf = cdfX.map((x) => ({ x, ...Object.fromEntries(result.results.map((r) => [r.label, r.outcomes.filter((o) => o.primary <= x).length / r.outcomes.length])) }));
    const n = result.results[0]?.outcomes.length ?? 0;
    const step = Math.max(1, Math.floor(n / 80));
    const conv: Record<string, number>[] = [];
    const sums = result.results.map(() => 0);
    for (let i = 0; i < n; i++) {
      result.results.forEach((r, k) => (sums[k] += r.outcomes[i].primary));
      if (i % step === 0 || i === n - 1) conv.push({ run: i + 1, ...Object.fromEntries(result.results.map((r, k) => [r.label, sums[k] / (i + 1)])) });
    }
    const compare = result.results.map((r) => ({ name: r.label, mean: r.summary.mean, err: [r.summary.mean - r.summary.p5, r.summary.p95 - r.summary.mean] }));
    const risk = result.results.map((r) => ({ name: r.label, sd: r.summary.sd, mean: r.summary.mean }));
    return { dist, cdf, conv, compare, risk };
  }, [result]);

  const probTarget = (r: SimResult['results'][number]) => (target === '' ? null : r.outcomes.filter((o) => (lowerBetter ? o.primary <= target : o.primary >= target)).length / r.outcomes.length);
  const probLoss = (r: SimResult['results'][number]) => {
    if (game === 'ev') return r.outcomes.filter((o) => (o.metrics.cumProfit ?? 0) < 0).length / r.outcomes.length;
    if (game === 'sc') return r.outcomes.filter((o) => (o.metrics.savings ?? 0) < 0).length / r.outcomes.length;
    return r.outcomes.filter((o) => o.metrics.breakdowns > 0).length / r.outcomes.length;
  };
  const lossLabel = game === 'ev' ? 'P(cumulative loss)' : game === 'sc' ? 'P(costlier than legacy)' : 'P(negotiation breakdown)';

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
      <div className="space-y-4">
        <Panel title="Experiment setup" sub="Every run plays the real game engine with an automated strategy.">
          <div className="space-y-3">
            {extraControls}
            {paramDefs.map((d) => (
              <NumberSlider key={d.key} label={d.label} unit={d.unit} help={d.help} value={val(d.key)} min={d.min} max={d.max} step={d.step} onChange={(v) => setParams({ ...params, [d.key]: v })} />
            ))}
            <button className="btn-quiet w-full" onClick={() => setParams({})}>
              <RotateCcw size={15} />
              Reset parameters
            </button>
          </div>
        </Panel>
      </div>
      <div className="min-w-0 space-y-4">
        <Segmented value={tab} onChange={setTab} options={[{ id: 'batch', label: 'Strategy comparison (Monte Carlo)' }, { id: 'sens', label: 'Sensitivity analysis' }]} />
        {tab === 'batch' ? (
          <Panel title="Strategies to compare" sub="Each strategy is a fixed set of decision rules; open a strategy's description to see them.">
            <div className="grid gap-2 sm:grid-cols-2">
              {meta.policies.map((p) => (
                <label key={p.id} className="choice flex-row cursor-pointer gap-2" aria-pressed={strategies.includes(p.id)}>
                  <input type="checkbox" className="mt-1" checked={strategies.includes(p.id)} onChange={() => toggle(p.id)} />
                  <span>
                    <span className="block text-[14px] font-semibold">{p.label}</span>
                    <span className="muted block text-[12.5px] leading-snug">{p.description}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="label">
                Runs per strategy
                <select className="field mt-1 w-32" value={runs} onChange={(e) => setRuns(Number(e.target.value))}>
                  {RUN_OPTIONS.map((r) => (
                    <option key={r} value={r}>{r.toLocaleString('en-IN')}</option>
                  ))}
                </select>
              </label>
              <label className="label">
                Random seed <InfoTip tip="Run i uses seed + i for every strategy (common random numbers), so strategies face identical scenarios and the same seed always reproduces the same results." />
                <input className="field mt-1 w-28" type="number" value={seed} onChange={(e) => setSeed(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
              </label>
              <label className="label">
                Target ({lowerBetter ? 'at most' : 'at least'})
                <input className="field mt-1 w-32" type="number" placeholder="optional" value={target} onChange={(e) => setTarget(e.target.value === '' ? '' : Number(e.target.value))} />
              </label>
              {w.status === 'running' ? (
                <button className="btn bg-bad text-white" onClick={w.cancel}><Square size={15} />Cancel</button>
              ) : (
                <button className="btn-primary" disabled={!strategies.length} onClick={start}><Play size={15} />Run {(runs * strategies.length).toLocaleString('en-IN')} games</button>
              )}
            </div>
            {runs >= 5000 && <p className="muted mt-2 text-[12.5px]">Large batches run in a background worker and can take a minute on slower devices. You can keep using the app or cancel.</p>}
            {w.status === 'running' && (
              <div className="mt-3">
                <Progress value={w.progress.done} max={w.progress.total} />
                <div className="muted mt-1 text-[12px] tabular-nums">{w.progress.done.toLocaleString('en-IN')} of {w.progress.total.toLocaleString('en-IN')} games</div>
              </div>
            )}
            {w.status === 'cancelled' && <div className="mt-3"><Callout tone="warn">Simulation cancelled. Previous results (if any) are still shown.</Callout></div>}
            {w.status === 'error' && <div className="mt-3"><Callout tone="bad" title="The simulation stopped">{w.error}. Try fewer runs or reload the page.</Callout></div>}
          </Panel>
        ) : (
          <Panel title="Sensitivity analysis" sub="Vary one or two assumptions on a grid; each cell averages several full games.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="label">Strategy
                <select className="field mt-1" value={sStrategy} onChange={(e) => setSStrategy(e.target.value)}>
                  {meta.policies.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <label className="label">Parameter X
                <select className="field mt-1" value={sx} onChange={(e) => setSx(e.target.value)}>
                  {paramDefs.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </label>
              <label className="label">Parameter Y (optional)
                <select className="field mt-1" value={sy} onChange={(e) => setSy(e.target.value)}>
                  <option value="">None (one-way)</option>
                  {paramDefs.filter((p) => p.key !== sx).map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                </select>
              </label>
              <label className="label">Games per cell
                <select className="field mt-1" value={cellRuns} onChange={(e) => setCellRuns(Number(e.target.value))}>
                  {[20, 40, 100, 200].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-3 flex items-center gap-2">
              {w.status === 'running' ? (
                <button className="btn bg-bad text-white" onClick={w.cancel}><Square size={15} />Cancel</button>
              ) : (
                <button className="btn-primary" onClick={startSens}><Play size={15} />Run sensitivity</button>
              )}
              {w.status === 'running' && <div className="w-48"><Progress value={w.progress.done} max={w.progress.total} /></div>}
            </div>
            {sens && sens.config.game === game && (
              <div className="mt-4">
                <div className="mb-2 text-[13.5px] font-semibold">Mean {meta.primaryLabel.toLowerCase()} — {meta.policies.find((p) => p.id === sens.config.strategy)?.label}</div>
                {sens.config.y ? (
                  <Heatmap xs={sens.config.x.values} ys={sens.config.y.values} value={(x, y) => sens.cells.find((c) => c.x === x && c.y === y)?.mean ?? null} xLabel={paramDefs.find((p) => p.key === sens.config.x.key)?.label ?? ''} yLabel={paramDefs.find((p) => p.key === sens.config.y!.key)?.label ?? ''} fmtV={(v) => fmt(v, 0)} higherIsBetter={meta.higherIsBetter} />
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer>
                      <LineChart data={sens.cells.map((c) => ({ x: c.x, mean: c.mean, lo: c.mean - c.sd, hi: c.mean + c.sd }))} margin={{ left: 10, right: 10, top: 10, bottom: 20 }}>
                        <CartesianGrid stroke={GRID} />
                        <XAxis dataKey="x" label={{ value: paramDefs.find((p) => p.key === sens.config.x.key)?.label, position: 'insideBottom', offset: -10, fontSize: 12 }} />
                        <YAxis tickFormatter={(v) => fmt(v, 0)} width={70} />
                        <Tooltip formatter={(v: number) => fmt(v, 1)} />
                        <Line dataKey="mean" name="Mean" stroke={SERIES[0]} strokeWidth={2.5} />
                        <Line dataKey="lo" name="Mean − 1 sd" stroke={SERIES[1]} strokeDasharray="4 3" dot={false} />
                        <Line dataKey="hi" name="Mean + 1 sd" stroke={SERIES[1]} strokeDasharray="4 3" dot={false} />
                        <Legend />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <button className="btn-quiet mt-2" onClick={() => downloadCSV(`strategos-${game}-sensitivity.csv`, sens.cells.map((c) => ({ [sens.config.x.key]: c.x, ...(sens.config.y ? { [sens.config.y.key]: c.y } : {}), mean: c.mean, sd: c.sd })))}><Download size={15} />Download sensitivity results (CSV)</button>
              </div>
            )}
          </Panel>
        )}

        {tab === 'batch' && result && result.config.game === game && charts && (
          <>
            <Panel title="Results" sub={`${result.results[0]?.outcomes.length.toLocaleString('en-IN')} games per strategy · seed ${result.config.seed} · ${meta.primaryLabel}${lowerBetter ? ' (lower is better)' : ''}`}
              actions={
                <div className="flex gap-2">
                  <button className="btn-quiet" onClick={() => downloadCSV(`strategos-${game}-simulation-raw.csv`, result.results.flatMap((r) => r.outcomes.map((o) => ({ strategy: r.label, seed: o.seed, primary: o.primary, ...o.metrics }))))}><Download size={15} />Raw runs</button>
                  <button className="btn-quiet" onClick={() => downloadCSV(`strategos-${game}-simulation-summary.csv`, result.results.map((r) => ({ strategy: r.label, ...r.summary, probLoss: probLoss(r), probTarget: probTarget(r) ?? '' })))}><Download size={15} />Summary</button>
                  <button className="btn-quiet" onClick={() => downloadJSON(`strategos-${game}-simulation-config.json`, result.config)}><Download size={15} />Config</button>
                </div>
              }>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Strategy</th><th>Mean</th><th>Median</th><th>Std dev</th><th>5th pct</th><th>95th pct</th><th>Min</th><th>Max</th><th>{lossLabel}</th>{target !== '' && <th>P(target)</th>}<th>Mean ÷ sd <InfoTip tip="A simple consistency ratio: average outcome per unit of variability. It is not a financial Sharpe ratio (no risk-free rate) and is only meaningful when outcomes are positive." /></th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.results.map((r, k) => {
                      const best = lowerBetter ? Math.min(...result.results.map((x) => x.summary.mean)) : Math.max(...result.results.map((x) => x.summary.mean));
                      return (
                        <tr key={r.strategy}>
                          <td><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: SERIES[k % SERIES.length] }} />{r.label}</td>
                          <td className={`font-bold ${r.summary.mean === best ? 'text-good' : ''}`}>{unitFmt(r.summary.mean)}</td>
                          <td>{unitFmt(r.summary.median)}</td>
                          <td>{unitFmt(r.summary.sd)}</td>
                          <td>{unitFmt(r.summary.p5)}</td>
                          <td>{unitFmt(r.summary.p95)}</td>
                          <td>{unitFmt(r.summary.min)}</td>
                          <td>{unitFmt(r.summary.max)}</td>
                          <td>{pct(probLoss(r), 1)}</td>
                          {target !== '' && <td>{pct(probTarget(r), 1)}</td>}
                          <td>{r.summary.sd > 0 ? (r.summary.mean / r.summary.sd).toFixed(2) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel title="Explore the distributions">
              <div className="mb-3 overflow-x-auto">
                <Segmented size="sm" value={view} onChange={setView} options={[{ id: 'dist', label: 'Histogram' }, { id: 'compare', label: 'Mean & 90% range' }, { id: 'risk', label: 'Risk vs return' }, { id: 'cdf', label: 'Cumulative' }, { id: 'converge', label: 'Convergence' }, { id: 'metrics', label: 'Other metrics' }]} />
              </div>
              {view === 'metrics' ? (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead><tr><th>Metric (mean across runs)</th>{result.results.map((r) => <th key={r.strategy}>{r.label}</th>)}</tr></thead>
                    <tbody>
                      {Object.entries(result.metricLabels).map(([k, label]) => (
                        <tr key={k}><td>{label}</td>{result.results.map((r) => <td key={r.strategy}>{fmt(r.metricSummaries[k]?.mean, Math.abs(r.metricSummaries[k]?.mean ?? 0) < 10 ? 3 : 0)}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-80">
                  <ResponsiveContainer>
                    {view === 'dist' ? (
                      <LineChart data={charts.dist} margin={{ left: 10, right: 10, top: 5, bottom: 20 }}>
                        <CartesianGrid stroke={GRID} />
                        <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v) => fmt(v, 0)} label={{ value: meta.primaryLabel, position: 'insideBottom', offset: -10, fontSize: 12 }} />
                        <YAxis tickFormatter={(v) => pct(v)} width={50} />
                        <Tooltip formatter={(v: number) => pct(v, 1)} labelFormatter={(v: number) => fmt(v, 0)} />
                        <Legend verticalAlign="top" />
                        {result.results.map((r, k) => <Line key={r.strategy} type="stepAfter" dataKey={r.label} stroke={SERIES[k % SERIES.length]} dot={false} strokeWidth={2} />)}
                      </LineChart>
                    ) : view === 'compare' ? (
                      <BarChart data={charts.compare} margin={{ left: 10, right: 10, top: 5, bottom: 50 }}>
                        <CartesianGrid stroke={GRID} vertical={false} />
                        <XAxis dataKey="name" angle={-15} textAnchor="end" interval={0} height={60} fontSize={11} />
                        <YAxis tickFormatter={(v) => fmt(v, 0)} width={70} />
                        <Tooltip formatter={(v: number) => fmt(v, 1)} />
                        <Bar dataKey="mean" name="Mean" fill={SERIES[0]}><ErrorBar dataKey="err" width={6} stroke="#13203A" /></Bar>
                      </BarChart>
                    ) : view === 'risk' ? (
                      <ScatterChart margin={{ left: 10, right: 20, top: 10, bottom: 25 }}>
                        <CartesianGrid stroke={GRID} />
                        <XAxis dataKey="sd" type="number" name="Std dev" tickFormatter={(v) => fmt(v, 0)} label={{ value: 'Risk: standard deviation', position: 'insideBottom', offset: -12, fontSize: 12 }} />
                        <YAxis dataKey="mean" type="number" name="Mean" tickFormatter={(v) => fmt(v, 0)} width={70} label={{ value: 'Mean outcome', angle: -90, position: 'insideLeft', fontSize: 12 }} domain={['auto', 'auto']} />
                        <ZAxis range={[120, 120]} />
                        <Tooltip formatter={(v: number) => fmt(v, 1)} />
                        <Legend verticalAlign="top" />
                        {charts.risk.map((r, k) => <Scatter key={r.name} name={r.name} data={[r]} fill={SERIES[k % SERIES.length]} />)}
                      </ScatterChart>
                    ) : view === 'cdf' ? (
                      <LineChart data={charts.cdf} margin={{ left: 10, right: 10, top: 5, bottom: 20 }}>
                        <CartesianGrid stroke={GRID} />
                        <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v) => fmt(v, 0)} label={{ value: meta.primaryLabel, position: 'insideBottom', offset: -10, fontSize: 12 }} />
                        <YAxis tickFormatter={(v) => pct(v)} width={50} domain={[0, 1]} />
                        <Tooltip formatter={(v: number) => pct(v, 1)} labelFormatter={(v: number) => `≤ ${fmt(v, 0)}`} />
                        <Legend verticalAlign="top" />
                        {result.results.map((r, k) => <Line key={r.strategy} dataKey={r.label} stroke={SERIES[k % SERIES.length]} dot={false} strokeWidth={2} />)}
                      </LineChart>
                    ) : (
                      <LineChart data={charts.conv} margin={{ left: 10, right: 10, top: 5, bottom: 20 }}>
                        <CartesianGrid stroke={GRID} />
                        <XAxis dataKey="run" label={{ value: 'Number of runs', position: 'insideBottom', offset: -10, fontSize: 12 }} />
                        <YAxis tickFormatter={(v) => fmt(v, 0)} width={70} domain={['auto', 'auto']} />
                        <Tooltip formatter={(v: number) => fmt(v, 1)} />
                        <Legend verticalAlign="top" />
                        {result.results.map((r, k) => <Line key={r.strategy} dataKey={r.label} stroke={SERIES[k % SERIES.length]} dot={false} strokeWidth={2} />)}
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
              <p className="muted mt-2 text-[12.5px]">
                {view === 'dist' && 'Share of runs in each outcome band. Wide or two-humped shapes mean the strategy is a gamble on the scenario.'}
                {view === 'compare' && 'Bars show the mean; whiskers span the 5th to 95th percentile of outcomes.'}
                {view === 'risk' && (lowerBetter ? 'Lower-left is best: low cost and low variability.' : 'Upper-left is best: high outcome with low variability.')}
                {view === 'cdf' && 'Share of runs at or below each value. A curve further right means higher outcomes across the whole distribution.'}
                {view === 'converge' && 'Running average as runs accumulate. Flat lines mean the estimate has stabilised.'}
              </p>
            </Panel>
          </>
        )}
        {tab === 'batch' && !result && (
          <Callout tone="info" title="No results yet">Choose strategies and press Run. Results stay here while you switch tabs.</Callout>
        )}
        <Panel title="Model assumptions">{describeAssumptions}</Panel>
      </div>
    </div>
  );
}
