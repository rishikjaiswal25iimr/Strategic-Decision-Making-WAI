import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { RotateCcw, Shuffle, FlaskConical } from 'lucide-react';
import { useEV } from '../../store/gameStores';
import { randomSeed } from '../../engines/rng';
import { PERSONALITY_INFO } from '../../types/common';
import { Accordion, Badge, Callout, Panel } from '../../components/common/ui';
import { FeedbackAndAchievements, ReportActions, ReviewList, ScoreBreakdown, ScoreDial, Timeline } from '../../components/game-ui/Report';
import { GRID, SERIES } from '../../components/charts/theme';
import { cr, pct } from '../../utils/format';
import { downloadCSV, downloadJSON } from '../../utils/download';
import { createEVGame, type EVState } from './engine';
import { buildEVReport, evCounterfactuals, type CounterfactualRow } from './report';

export function EVReport({ game }: { game: EVState }) {
  const setGame = useEV((s) => s.setGame);
  const setConfig = useEV((s) => s.setConfig);
  const rep = useMemo(() => buildEVReport(game), [game]);
  const [cf, setCf] = useState<CounterfactualRow[] | null>(null);
  const replay = (seed: number) => {
    const cfg = { ...game.config, seed };
    setConfig(cfg);
    setGame(createEVGame(cfg));
  };
  const history = game.history.flatMap((r) => r.firms.map((f) => ({ quarter: r.q, phase: r.phase, company: game.firms.find((x) => x.id === f.id)?.name ?? f.id, output: f.quantity, price: f.price, sales: f.sales, revenue: f.revenue, variable_cost: f.variableCost, fixed_cost: f.fixedCost, profit: f.profit, share: f.share, cash: f.cash, capacity: f.capacity, unit_cost: f.mc })));
  const vol = game.firms.find((f) => f.id === 'volt')!;
  const vahan = game.firms.find((f) => f.id === 'vahan')!;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Panel>
          <ScoreDial score={rep.score.total} label={rep.classification} />
          <div className="mt-4 grid grid-cols-2 gap-2 text-[13.5px] sm:grid-cols-4">
            <div><div className="muted text-[12px]">Final company value</div><div className="wide text-[17px] font-bold">{cr(rep.score.finalValue)}</div></div>
            <div><div className="muted text-[12px]">Value rank</div><div className="wide text-[17px] font-bold">#{rep.score.rank} of {game.firms.length}</div></div>
            <div><div className="muted text-[12px]">Cumulative profit</div><div className="wide text-[17px] font-bold">{cr(rep.score.cumulativeProfit)}</div></div>
            <div><div className="muted text-[12px]">Final share</div><div className="wide text-[17px] font-bold">{pct(rep.score.finalShare, 1)}</div></div>
          </div>
          <p className="muted mt-3 text-[12.5px]">Financial results and game-theoretic decision quality are scored separately: deviating from equilibrium against a non-equilibrium rival can be the right call.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => replay(game.config.seed)}><RotateCcw size={15} />Replay the same scenario</button>
            <button className="btn-ghost" onClick={() => replay(randomSeed())}><Shuffle size={15} />New scenario</button>
          </div>
        </Panel>
        <Panel title="How your score was calculated">
          <ScoreBreakdown components={rep.score.components} />
        </Panel>
      </div>

      <Panel title="Final standings" sub="Company value = cash + 50% of capacity replacement cost + 3 × average profit of the last two quarters (a simple terminal value).">
        <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
          <table className="tbl">
            <thead><tr><th>Company</th><th>Value</th><th>Cumulative profit</th><th>Final share</th></tr></thead>
            <tbody>{rep.rankings.map((r) => <tr key={r.name} className={r.isHuman ? 'font-bold' : ''}><td>{r.name}</td><td>{cr(r.value)}</td><td>{cr(r.cumProfit)}</td><td>{pct(r.share, 1)}</td></tr>)}</tbody>
          </table>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={rep.rankings.map((r) => ({ name: r.name.split(' ')[0], value: r.value, human: r.isHuman }))}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={48} />
                <Tooltip formatter={(v: number) => cr(v)} />
                <Bar dataKey="value" name="Company value" isAnimationActive={false}>{rep.rankings.map((r, i) => <Cell key={i} fill={r.isHuman ? SERIES[0] : '#94A3B8'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Panel>

      <Panel title="Hidden information, now revealed">
        <div className="grid gap-3 text-[13.5px] md:grid-cols-2">
          <div>
            <p><b>Vahan Motors</b> valued a tough reputation at {cr(vahan.reputationValue)} — {vahan.reputationValue > 0 ? 'its threat to fight a small entrant was credible.' : 'its threat was cheap talk.'}</p>
            <p className="mt-1"><b>VoltRide</b> was a <b>{vol.costType}-cost</b> producer (unit cost ₹{vol.baseMc.toFixed(1)} lakh at the start).</p>
          </div>
          <ul className="space-y-1">
            {game.firms.filter((f) => !f.isHuman).map((f) => (
              <li key={f.id}><b>{f.name}</b>: {PERSONALITY_INFO[f.personality].label} {PERSONALITY_INFO[f.personality].learning && <Badge tone="accent">learning</Badge>}
                {f.personality === 'adaptive' && f.learner.posteriorHistory.length > 0 && (
                  <span className="muted block text-[12.5px]">Final belief about you: disciplined {pct(f.learner.typePosterior[0])}, reciprocator {pct(f.learner.typePosterior[1])}, aggressor {pct(f.learner.typePosterior[2])}. Prediction accuracy {pct(f.learner.predictions.filter((p) => p.actual !== '?' && p.correct).length / Math.max(1, f.learner.predictions.filter((p) => p.actual !== '?').length))}.</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel title="Decision-by-decision review"><ReviewList reviews={rep.reviews} /></Panel>

      <Panel title="Counterfactual explorer" sub="Two kinds of 'what if', kept separate: holding rivals' actions fixed, or replaying the same scenario (same seed) so rivals respond strategically.">
        {!cf ? (
          <button className="btn-primary" onClick={() => setCf(evCounterfactuals(game))}><FlaskConical size={15} />Run counterfactual replays</button>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Scenario</th><th>Type</th><th>Final company value</th><th>Cumulative profit</th><th>vs. your game</th></tr></thead>
              <tbody>
                {cf.map((r, i) => (
                  <tr key={i} className={i === 0 ? 'font-bold' : ''}>
                    <td>{r.label}</td>
                    <td><Badge tone={r.kind === 'fixed' ? 'warn' : r.kind === 'policy' ? 'neutral' : 'accent'}>{r.kind === 'fixed' ? 'rivals fixed' : r.kind === 'policy' ? 'full strategy' : 'rivals respond'}</Badge></td>
                    <td>{cr(r.value)}</td>
                    <td>{cr(r.cumProfit)}</td>
                    <td className={r.value - cf[0].value >= 0 ? 'text-good' : 'text-bad'}>{i === 0 ? '—' : cr(r.value - cf[0].value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted mt-2 text-[12.5px]">"Rivals fixed" adds each quarter's ex-post best-response gain and ignores retaliation, so it overstates what was achievable. "Rivals respond" replays the identical scenario with one decision changed and all your other recorded decisions kept.</p>
          </div>
        )}
      </Panel>

      <FeedbackAndAchievements feedback={rep.feedback} achievements={rep.achievements} />

      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Strategic timeline">
          <Timeline items={game.log.filter((l) => l.kind !== 'info' || l.text.startsWith('You')).slice(0, 30).map((l) => ({ t: `Q${l.q}`, label: l.text, tone: l.kind }))} />
        </Panel>
        <Panel title="Download your results">
          <ReportActions
            onHistory={() => downloadCSV('strategos-ev-history.csv', history)}
            onMetrics={() => downloadCSV('strategos-ev-metrics.csv', [{ score: rep.score.total, classification: rep.classification, ...Object.fromEntries(rep.score.components.map((c) => [c.label, c.score])), final_value: rep.score.finalValue, benchmark_value: rep.score.benchmarkValue, cumulative_profit: rep.score.cumulativeProfit, nash_benchmark_profit: rep.score.cumulativeNash, decision_quality: rep.score.decisionQuality, final_share: rep.score.finalShare, rank: rep.score.rank }])}
            onParams={() => downloadJSON('strategos-ev-scenario.json', { config: game.config, decisions: game.decisions })}
          />
          <div className="mt-3"><Callout tone="info">Use "Printable summary" and choose "Save as PDF" in the print dialog for a PDF copy.</Callout></div>
          <div className="mt-3"><Accordion title="Full decision log">
            <table className="tbl"><tbody>{game.decisions.map((d) => <tr key={d.q}><td className="tabular-nums">Q{d.q}</td><td>{d.stage}</td><td>{d.summary}</td></tr>)}</tbody></table>
          </Accordion></div>
        </Panel>
      </div>
    </div>
  );
}
