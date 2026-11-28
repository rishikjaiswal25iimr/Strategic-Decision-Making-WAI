import { useMemo, useState } from 'react';
import { RotateCcw, Shuffle, FlaskConical } from 'lucide-react';
import { useSC } from '../../store/gameStores';
import { randomSeed } from '../../engines/rng';
import { Badge, Callout, Panel } from '../../components/common/ui';
import { FeedbackAndAchievements, ReportActions, ReviewList, ScoreBreakdown, ScoreDial, Timeline } from '../../components/game-ui/Report';
import { lk, pct, fmt } from '../../utils/format';
import { downloadCSV, downloadJSON } from '../../utils/download';
import { createSCGame, totalCost, type SCState } from './engine';
import { buildSCReport, scCounterfactuals } from './report';

export function SCReport({ game }: { game: SCState }) {
  const setGame = useSC((s) => s.setGame);
  const setConfig = useSC((s) => s.setConfig);
  const rep = useMemo(() => buildSCReport(game), [game]);
  const [cf, setCf] = useState<ReturnType<typeof scCounterfactuals> | null>(null);
  const mt = rep.score.metrics;
  const replay = (seed: number) => {
    const cfg = { ...game.config, seed };
    setConfig(cfg);
    setGame(createSCGame(cfg));
  };
  const costRows: [string, number][] = [
    ['Purchase cost (new suppliers)', game.costs.purchase],
    ['Legacy supplier (months 1–4)', game.costs.legacy],
    ['Spot-market purchases', game.costs.spot],
    ['Verification (screening)', game.costs.verification],
    ['Negotiation delay', game.costs.negotiationDelay],
    ['Inspection handling of caught defects', game.costs.handling],
    ['Quality failures (escaped defects)', game.costs.qualityFailure],
    ['Production disruption (shortages)', game.costs.disruption],
    ['Inventory holding', game.costs.holding],
    ['Bonuses and goodwill', game.costs.bonuses],
    ['Supplier development', game.costs.development],
    ['Expediting', game.costs.expedite],
    ['Penalties recovered (reduces cost)', -game.costs.penaltiesRecovered],
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Panel>
          <ScoreDial score={rep.score.total} label={rep.classification} />
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><div className="muted text-[12px]">Total procurement cost</div><div className="wide text-[17px] font-bold">{lk(mt.tco, 0)}</div></div>
            <div><div className="muted text-[12px]">Savings vs legacy</div><div className="wide text-[17px] font-bold">{pct(mt.savingsPct, 1)}</div></div>
            <div><div className="muted text-[12px]">Fulfilment</div><div className="wide text-[17px] font-bold">{pct(mt.fulfilment, 1)}</div></div>
            <div><div className="muted text-[12px]">Escaped defects</div><div className="wide text-[17px] font-bold">{fmt(mt.escapedPpm)} ppm</div></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => replay(game.config.seed)}><RotateCcw size={15} />Replay the same scenario</button>
            <button className="btn-ghost" onClick={() => replay(randomSeed())}><Shuffle size={15} />New scenario</button>
          </div>
        </Panel>
        <Panel title="How your score was calculated"><ScoreBreakdown components={rep.score.components} /></Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Total procurement cost, component by component" sub="Each cost is counted exactly once. Matching and partnership savings are deducted from purchase cost.">
          <table className="tbl"><tbody>{costRows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="text-right font-semibold">{lk(v, 1)}</td></tr>)}<tr className="font-bold"><td>Total</td><td className="text-right">{lk(totalCost(game.costs), 1)}</td></tr></tbody></table>
        </Panel>
        <Panel title="Hidden information, now revealed">
          <table className="tbl">
            <thead><tr><th>Supplier</th><th>True type</th><th>Your final belief</th><th>True cost</th><th>Personality</th></tr></thead>
            <tbody>{game.suppliers.map((s) => <tr key={s.id}><td>{s.name}</td><td><Badge tone={s.type === 'reliable' ? 'good' : 'bad'}>{s.type}</Badge></td><td>{pct(s.belief)} reliable</td><td>₹{s.cost}</td><td>{s.personality}{s.personality === 'adaptive' ? ` (learned P(squeeze) = ${pct(s.adaptiveBeta[0] / (s.adaptiveBeta[0] + s.adaptiveBeta[1]))})` : ''}</td></tr>)}</tbody>
          </table>
        </Panel>
      </div>
      <Panel title="Decision-by-decision review"><ReviewList reviews={rep.reviews} /></Panel>
      <Panel title="Counterfactual explorer" sub="Fixed-action counterfactuals hold supplier behaviour constant; strategy replays use the same seed and let suppliers respond.">
        {!cf ? <button className="btn-primary" onClick={() => setCf(scCounterfactuals(game))}><FlaskConical size={15} />Run counterfactuals</button> : (
          <table className="tbl">
            <thead><tr><th>Scenario</th><th>Type</th><th>Total cost</th><th>Fulfilment</th><th>vs. your year</th></tr></thead>
            <tbody>{cf.map((r, i) => <tr key={i} className={i === 0 ? 'font-bold' : ''}><td>{r.label}</td><td><Badge tone={r.kind === 'fixed' ? 'warn' : r.kind === 'policy' ? 'accent' : 'neutral'}>{r.kind === 'fixed' ? 'others fixed' : r.kind === 'policy' ? 'suppliers respond' : 'actual'}</Badge></td><td>{lk(r.tco, 0)}</td><td>{pct(r.fulfilment, 1)}</td><td className={r.delta <= 0 ? 'text-good' : 'text-bad'}>{i === 0 ? '—' : lk(r.delta, 0)}</td></tr>)}</tbody>
          </table>
        )}
      </Panel>
      <FeedbackAndAchievements feedback={rep.feedback} achievements={rep.achievements} />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Strategic timeline"><Timeline items={game.log.filter((l) => l.kind !== 'info' || l.text.includes('You')).slice(0, 30).map((l) => ({ t: `M${l.m}`, label: l.text, tone: l.kind }))} /></Panel>
        <Panel title="Download your results">
          <ReportActions
            onHistory={() => downloadCSV('strategos-supplychain-history.csv', game.months.flatMap((m) => [{ month: m.m, supplier: 'ALL', demand: m.demand, fulfilment: m.fulfilment, otif: m.otif, shortage: m.shortage, spot: m.spot, from_stock: m.fromStock, month_cost_lakh: totalCost(m.costs) }, ...m.deliveries.map((d) => ({ month: m.m, supplier: game.suppliers.find((s) => s.id === d.supplierId)?.name, allocated: d.allocated, delivered_on_time: d.delivered, defects: d.defects, escaped: d.escaped, effort: d.effort, late: d.late, price: d.price, penalty_lakh: d.penalty, bonus_lakh: d.bonus }))]))}
            onMetrics={() => downloadCSV('strategos-supplychain-metrics.csv', [{ score: rep.score.total, classification: rep.classification, ...Object.fromEntries(rep.score.components.map((c) => [c.label, c.score])), ...mt, benchmark_tco: rep.benchmarkTco }])}
            onParams={() => downloadJSON('strategos-supplychain-scenario.json', { config: game.config, decisions: game.decisions })}
          />
          <div className="mt-3"><Callout tone="info">Choose "Save as PDF" in the print dialog for a PDF copy.</Callout></div>
        </Panel>
      </div>
    </div>
  );
}
