import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart, ReferenceLine } from 'recharts';
import { Play } from 'lucide-react';
import { ConceptCard, LearnLayout } from '../../components/game-ui/ConceptCard';
import { PayoffMatrix } from '../../components/charts/PayoffMatrix';
import { GameTree } from '../../components/charts/GameTree';
import { Callout, KV, NumberSlider, ProbBar, Segmented } from '../../components/common/ui';
import { GRID, SERIES } from '../../components/charts/theme';
import { iteratedElimination, type MatrixGame } from '../../engines/normalForm';
import { entryGame, isThreatCredible } from '../../engines/sequential';
import { cournotEquilibrium, monopolyBenchmark, competitiveBenchmark, bertrandHomogeneousEquilibrium, bertrandUndercutPath, logitEquilibrium } from '../../engines/competition';
import { grimThreshold, tftThreshold, tournament, playMatch, strategyById, STRATEGIES } from '../../engines/repeated';
import { bayesSequence } from '../../engines/bayesian';
import { beautyContest, levelKGuess } from '../../engines/auction';
import { fmt, pct } from '../../utils/format';
import { EV_CONCEPTS } from './content';

const PRESETS: Record<string, MatrixGame> = {
  pd: { rowLabels: ['Hold price', 'Cut price'], colLabels: ['Hold price', 'Cut price'], rowPlayer: 'Telecom A', colPlayer: 'Telecom B', payoffs: [[[60, 60], [10, 80]], [[80, 10], [30, 30]]] },
  coord: { rowLabels: ['CCS2 plug', 'Bharat plug'], colLabels: ['CCS2 plug', 'Bharat plug'], rowPlayer: 'Carmaker', colPlayer: 'Charger firm', payoffs: [[[50, 40], [0, 0]], [[0, 0], [40, 50]]] },
  pennies: { rowLabels: ['Audit plant A', 'Audit plant B'], colLabels: ['Cut corners at A', 'Cut corners at B'], rowPlayer: 'Inspector', colPlayer: 'Supplier', payoffs: [[[1, -1], [-1, 1]], [[-1, 1], [1, -1]]] },
  chicken: { rowLabels: ['Expand', 'Wait'], colLabels: ['Expand', 'Wait'], rowPlayer: 'Firm A', colPlayer: 'Firm B', payoffs: [[[-20, -20], [60, 10]], [[10, 60], [20, 20]]] },
  ieds: { rowLabels: ['Premium', 'Mid', 'Budget'], colLabels: ['Premium', 'Mid', 'Budget'], rowPlayer: 'You', colPlayer: 'Rival', payoffs: [[[4, 3], [5, 1], [6, 2]], [[2, 1], [8, 4], [3, 6]], [[3, 0], [9, 6], [2, 8]]] },
};

export function EVLearn() {
  const [t, setT] = useState('matrix');
  const topics = [
    { id: 'matrix', label: 'Payoff matrices & dominance' },
    { id: 'mixed', label: 'Mixed strategies' },
    { id: 'tree', label: 'Game trees & credible threats' },
    { id: 'cournot', label: 'Cournot competition' },
    { id: 'bertrand', label: 'Bertrand competition' },
    { id: 'repeated', label: 'Repeated games & Folk theorem' },
    { id: 'bayes', label: 'Bayesian updating' },
    { id: 'beauty', label: "Keynes' beauty contest" },
  ];
  return (
    <LearnLayout topics={topics} active={t} onPick={setT}>
      {t === 'matrix' && <MatrixLab />}
      {t === 'mixed' && <MixedLab />}
      {t === 'tree' && <TreeLab />}
      {t === 'cournot' && <CournotLab />}
      {t === 'bertrand' && <BertrandLab />}
      {t === 'repeated' && <RepeatedLab />}
      {t === 'bayes' && <BayesLab />}
      {t === 'beauty' && <BeautyLab />}
    </LearnLayout>
  );
}

function MatrixLab() {
  const [key, setKey] = useState('pd');
  const [g, setG] = useState<MatrixGame>(PRESETS.pd);
  const ie = iteratedElimination(g);
  return (
    <ConceptCard title="Normal-form games, dominance and Nash equilibrium" text={EV_CONCEPTS.matrix}>
      <div className="mb-3 flex flex-wrap gap-2">
        {[['pd', "Prisoner's Dilemma (price war)"], ['coord', 'Coordination (charging standard)'], ['chicken', 'Chicken (capacity race)'], ['ieds', '3×3 elimination example']].map(([k, l]) => (
          <button key={k} className="btn-ghost" aria-pressed={key === k} onClick={() => { setKey(k); setG(PRESETS[k]); }}>{l}</button>
        ))}
      </div>
      <p className="muted mb-2 text-[13px]">Edit any payoff (row player first). Nash equilibria, dominance and Pareto-optimal cells update instantly.</p>
      <PayoffMatrix game={g} editable onChange={setG} />
      {ie.steps.length > 0 && (
        <div className="subpanel mt-3 p-3 text-[13px]">
          <div className="mb-1 font-semibold">Iterated elimination of strictly dominated strategies</div>
          <ol className="list-decimal pl-5">
            {ie.steps.map((s, i) => <li key={i}>{s.player === 'row' ? g.rowPlayer : g.colPlayer} drops "{s.player === 'row' ? g.rowLabels[s.removed] : g.colLabels[s.removed]}" (beaten everywhere by "{s.player === 'row' ? g.rowLabels[s.dominatedBy] : g.colLabels[s.dominatedBy]}").</li>)}
          </ol>
          <p className="mt-1">Surviving: {ie.rows.map((r) => g.rowLabels[r]).join(', ')} vs {ie.cols.map((c) => g.colLabels[c]).join(', ')}.</p>
        </div>
      )}
    </ConceptCard>
  );
}

function MixedLab() {
  const g = PRESETS.pennies;
  const [p, setP] = useState(0.7);
  // inspector audits A with prob p; supplier best-responds
  const payA = p * -1 + (1 - p) * 1; // supplier payoff cutting at A
  const payB = p * 1 + (1 - p) * -1;
  const data = Array.from({ length: 21 }, (_, i) => {
    const pp = i / 20;
    return { p: pp, A: -pp + (1 - pp), B: pp - (1 - pp), inspector: -Math.max(-pp + (1 - pp), pp - (1 - pp)) };
  });
  return (
    <ConceptCard title="Mixed strategies: the logic of being unpredictable" text={EV_CONCEPTS.mixed}>
      <PayoffMatrix game={g} />
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          <NumberSlider label="Probability the inspector audits plant A" value={p} min={0} max={1} step={0.05} onChange={setP} />
          <KV k="Supplier's payoff if it cuts corners at A" v={payA.toFixed(2)} />
          <KV k="Supplier's payoff if it cuts corners at B" v={payB.toFixed(2)} />
          <Callout tone={Math.abs(p - 0.5) < 0.01 ? 'good' : 'warn'}>{Math.abs(p - 0.5) < 0.01 ? 'At 50/50 the supplier is indifferent — it cannot exploit you. This is the mixed-strategy equilibrium.' : `The supplier exploits you by cutting corners at plant ${payA > payB ? 'A' : 'B'}. Any predictable bias can be exploited.`}</Callout>
        </div>
        <div className="h-56">
          <ResponsiveContainer>
            <LineChart data={data} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
              <CartesianGrid stroke={GRID} />
              <XAxis dataKey="p" type="number" domain={[0, 1]} fontSize={11} label={{ value: 'P(audit A)', position: 'insideBottom', offset: -8, fontSize: 11 }} />
              <YAxis fontSize={11} width={30} domain={[-1, 1]} />
              <Tooltip formatter={(v: number) => v.toFixed(2)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line dataKey="inspector" name="Inspector's payoff (supplier best-responds)" stroke={SERIES[0]} dot={false} strokeWidth={2.5} />
              <Line dataKey="A" name="Supplier: cut at A" stroke={SERIES[1]} dot={false} />
              <Line dataKey="B" name="Supplier: cut at B" stroke={SERIES[2]} dot={false} />
              <ReferenceLine x={p} stroke="#94A3B8" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </ConceptCard>
  );
}

function TreeLab() {
  const [ea, setEa] = useState(2);
  const [ef, setEf] = useState(-1);
  const [ia, setIa] = useState(3);
  const [iF, setIf] = useState(-1);
  const [so, setSo] = useState(6);
  const tree = entryGame({ enterAccommodate: [ea, ia], enterFight: [ef, iF], stayOut: [0, so] });
  const cred = isThreatCredible(tree, 'inc', 1);
  return (
    <ConceptCard title="Game trees, backward induction and credible threats" text={EV_CONCEPTS.tree}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Entrant: if accommodated" value={ea} min={-5} max={10} step={1} onChange={setEa} />
          <NumberSlider label="Entrant: if fought" value={ef} min={-5} max={10} step={1} onChange={setEf} />
          <NumberSlider label="Incumbent: accommodates" value={ia} min={-5} max={10} step={1} onChange={setIa} />
          <NumberSlider label="Incumbent: fights" value={iF} min={-5} max={10} step={1} onChange={setIf} help="Raise this to model a committed incumbent (e.g. sunk excess capacity or a reputation it values)." />
          <NumberSlider label="Incumbent: monopoly if no entry" value={so} min={0} max={12} step={1} onChange={setSo} />
        </div>
        <div>
          <GameTree root={tree} playerNames={['Entrant', 'Incumbent']} />
          <Callout tone={cred.credible ? 'warn' : 'good'} title={cred.credible ? 'The threat to fight is credible' : 'The threat to fight is NOT credible'}>
            Once entry has happened, fighting gives the incumbent {cred.threatPayoff} vs {cred.bestPayoff} from its best reply. {cred.credible ? 'Fighting is (weakly) optimal, so the entrant should believe it.' : 'A rational incumbent would accommodate, so the entrant can ignore the threat.'}
          </Callout>
        </div>
      </div>
    </ConceptCard>
  );
}

function CournotLab() {
  const [a, setA] = useState(100);
  const [b, setB] = useState(1);
  const [c1, setC1] = useState(20);
  const [c2, setC2] = useState(20);
  const [cap1, setCap1] = useState(100);
  const eq = cournotEquilibrium({ a, b, costs: [c1, c2], capacities: [cap1, Infinity] });
  const br1 = (q2: number) => Math.min(cap1, Math.max(0, (a - c1 - b * q2) / (2 * b)));
  const br2 = (q1: number) => Math.max(0, (a - c2 - b * q1) / (2 * b));
  const maxQ = (a / b) * 0.8;
  const data = Array.from({ length: 41 }, (_, i) => {
    const x = (i / 40) * maxQ;
    return { q: x, br1: br1(x), br2inv: null as number | null };
  });
  // firm 2's BR as a curve in (q1 on y-axis vs q2 on x-axis): plot points (q2 = br2(q1), q1)
  const br2pts = Array.from({ length: 41 }, (_, i) => {
    const q1 = (i / 40) * maxQ;
    return { q: br2(q1), br2: q1 };
  });
  const mono = monopolyBenchmark(a, b, Math.min(c1, c2));
  const comp = competitiveBenchmark(a, b, Math.min(c1, c2));
  return (
    <ConceptCard title="Cournot quantity competition" text={EV_CONCEPTS.cournot}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Demand intercept a" value={a} min={40} max={200} step={5} onChange={setA} />
          <NumberSlider label="Slope b" value={b} min={0.5} max={3} step={0.1} onChange={setB} />
          <NumberSlider label="Firm 1 marginal cost" value={c1} min={0} max={80} step={1} onChange={setC1} />
          <NumberSlider label="Firm 2 marginal cost" value={c2} min={0} max={80} step={1} onChange={setC2} />
          <NumberSlider label="Firm 1 capacity" value={cap1} min={0} max={100} step={1} onChange={setCap1} help="Capacity limits make the best response flat at the cap. The engine solves the constrained equilibrium exactly instead of applying the textbook formula." />
        </div>
        <div>
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart margin={{ left: 0, right: 10, top: 5, bottom: 20 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="q" type="number" domain={[0, maxQ]} fontSize={11} tickFormatter={(v) => fmt(v, 0)} label={{ value: 'Firm 2 output q₂', position: 'insideBottom', offset: -10, fontSize: 11 }} />
                <YAxis type="number" domain={[0, maxQ]} fontSize={11} width={34} tickFormatter={(v) => fmt(v, 0)} label={{ value: 'q₁', angle: -90, position: 'insideLeft', fontSize: 11 }} />
                <Tooltip formatter={(v: number) => v.toFixed(2)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line data={data} dataKey="br1" name="Firm 1 best response" stroke={SERIES[0]} dot={false} strokeWidth={2.5} />
                <Line data={br2pts} dataKey="br2" name="Firm 2 best response" stroke={SERIES[1]} dot={false} strokeWidth={2.5} />
                <ReferenceDot x={eq.q[1]} y={eq.q[0]} r={6} fill="#13203A" stroke="white" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Cournot equilibrium</div><KV k="q₁, q₂" v={`${eq.q[0].toFixed(2)}, ${eq.q[1].toFixed(2)}`} /><KV k="Price" v={eq.P.toFixed(2)} /><KV k="Profits" v={`${fmt(eq.profits[0], 0)}, ${fmt(eq.profits[1], 0)}`} /></div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Monopoly / cartel</div><KV k="Total Q" v={mono.Q.toFixed(2)} /><KV k="Price" v={mono.P.toFixed(2)} /><KV k="Profit" v={fmt(mono.profit, 0)} /></div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Perfect competition</div><KV k="Total Q" v={comp.Q.toFixed(2)} /><KV k="Price" v={comp.P.toFixed(2)} /><KV k="Profit" v="0" /></div>
          </div>
          {eq.binding.some((x) => x !== 'none') && <p className="muted mt-2 text-[12.5px]">Binding constraints: {eq.binding.map((x, i) => (x === 'none' ? null : `firm ${i + 1} at ${x === 'zero' ? 'zero output' : 'capacity'}`)).filter(Boolean).join(', ')}.</p>}
        </div>
      </div>
    </ConceptCard>
  );
}

function BertrandLab() {
  const [mode, setMode] = useState<'homog' | 'diff'>('homog');
  const [c1, setC1] = useState(20);
  const [c2, setC2] = useState(20);
  const [lam, setLam] = useState(0.35);
  const eq = bertrandHomogeneousEquilibrium(100, 1, c1, c2);
  const path = bertrandUndercutPath(60, [c1, c2], 1, 80);
  const diffData = useMemo(() => {
    return [0.15, 0.2, 0.25, 0.3, 0.35, 0.45, 0.6, 0.8, 1.0, 1.5].map((l) => {
      const e = logitEquilibrium({ M: 100, lambda: l, alphas: [5, 5], costs: [12, 12] });
      return { lambda: l, price: e.prices[0], markup: e.prices[0] - 12 };
    });
  }, []);
  const cur = logitEquilibrium({ M: 100, lambda: lam, alphas: [5, 5], costs: [12, 12] });
  return (
    <ConceptCard title="Bertrand price competition" text={EV_CONCEPTS.bertrand}>
      <Segmented value={mode} onChange={setMode} options={[{ id: 'homog', label: 'Classical (identical products)' }, { id: 'diff', label: 'Differentiated products (used in the game)' }]} />
      {mode === 'homog' ? (
        <div className="mt-3 grid gap-4 md:grid-cols-[260px_1fr]">
          <div className="space-y-2">
            <NumberSlider label="Firm 1 marginal cost" value={c1} min={0} max={50} step={1} onChange={setC1} />
            <NumberSlider label="Firm 2 marginal cost" value={c2} min={0} max={50} step={1} onChange={setC2} />
            <div className="subpanel p-2.5 text-[13px]"><KV k="Equilibrium prices" v={eq.prices.map((x) => x.toFixed(1)).join(', ')} /><KV k="Profits" v={eq.profits.map((x) => fmt(x, 0)).join(', ')} /><p className="muted mt-1 text-[12px]">{eq.note}</p></div>
          </div>
          <div className="h-60">
            <ResponsiveContainer>
              <LineChart data={path} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="round" fontSize={11} label={{ value: 'Undercutting round (₹1 ticks)', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis fontSize={11} width={34} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line dataKey="p1" name="Firm 1 price" stroke={SERIES[0]} dot={false} strokeWidth={2} />
                <Line dataKey="p2" name="Firm 2 price" stroke={SERIES[1]} dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid gap-4 md:grid-cols-[260px_1fr]">
          <div className="space-y-2">
            <NumberSlider label="Price sensitivity λ" value={lam} min={0.15} max={1.5} step={0.05} onChange={setLam} help="Lower λ = buyers care less about price relative to quality and brand (more differentiation)." />
            <div className="subpanel p-2.5 text-[13px]"><KV k="Equilibrium price (cost 12)" v={cur.prices[0].toFixed(2)} /><KV k="Markup" v={(cur.prices[0] - 12).toFixed(2)} /><KV k="Each firm's share" v={pct(cur.shares[0], 1)} /></div>
          </div>
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={diffData} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="lambda" fontSize={11} label={{ value: 'Price sensitivity λ', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis fontSize={11} width={34} />
                <Tooltip formatter={(v: number) => v.toFixed(2)} />
                <Bar dataKey="markup" name="Equilibrium markup over cost" fill={SERIES[0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </ConceptCard>
  );
}

function RepeatedLab() {
  const [T, setT] = useState(5);
  const [R, setR] = useState(3);
  const [P, setP] = useState(1);
  const [S, setS] = useState(0);
  const [horizon, setHorizon] = useState<'finite' | 'indef'>('indef');
  const [delta, setDelta] = useState(0.9);
  const [noise, setNoise] = useState(0);
  const [res, setRes] = useState<ReturnType<typeof tournament> | null>(null);
  const [a, setA] = useState('tft');
  const [b, setB] = useState('alld');
  const valid = T > R && R > P && P > S;
  const pd = { T, R, P, S };
  const m = valid ? playMatch(strategyById(a), strategyById(b), { pd, horizon: horizon === 'finite' ? 10 : null, continueProb: delta, delta: 1, seed: 7, noise }) : null;
  return (
    <ConceptCard title="Repeated games, trigger strategies and the Folk theorem" text={EV_CONCEPTS.repeated}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="T (temptation)" value={T} min={1} max={10} step={0.5} onChange={setT} />
          <NumberSlider label="R (reward, both cooperate)" value={R} min={0} max={10} step={0.5} onChange={setR} />
          <NumberSlider label="P (punishment, both defect)" value={P} min={0} max={10} step={0.5} onChange={setP} />
          <NumberSlider label="S (sucker's payoff)" value={S} min={-5} max={10} step={0.5} onChange={setS} />
          {!valid && <Callout tone="bad">A Prisoner's Dilemma needs T &gt; R &gt; P &gt; S.</Callout>}
          {valid && (
            <div className="subpanel p-2.5 text-[13px]">
              <KV k="Grim trigger works if δ ≥" v={grimThreshold(pd).toFixed(3)} />
              <KV k="Tit-for-Tat is an equilibrium if δ ≥" v={tftThreshold(pd).toFixed(3)} />
              <p className="muted mt-1 text-[12px]">δ* = (T − R)/(T − P): cooperating forever, R/(1−δ), must beat deviating once and being punished forever, T + δP/(1−δ). Assumes an indefinite horizon, perfect monitoring and a common discount factor.</p>
            </div>
          )}
        </div>
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <Segmented value={horizon} onChange={setHorizon} options={[{ id: 'finite', label: 'Finite: known 10 rounds' }, { id: 'indef', label: 'Indefinite' }]} />
            {horizon === 'indef' && <div className="w-56"><NumberSlider label="Continuation probability δ" value={delta} min={0.5} max={0.99} step={0.01} onChange={setDelta} /></div>}
            <div className="w-44"><NumberSlider label="Mistake probability" value={noise} min={0} max={0.2} step={0.01} onChange={setNoise} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <select className="field w-auto" value={a} onChange={(e) => setA(e.target.value)}>{STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <span className="self-center">vs</span>
            <select className="field w-auto" value={b} onChange={(e) => setB(e.target.value)}>{STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>
          {m && (
            <div className="subpanel overflow-x-auto p-2.5">
              <div className="flex gap-0.5 font-mono text-[12px]">
                {m.movesA.slice(0, 40).map((x, i) => <span key={i} className={`w-5 rounded text-center ${x === 'C' ? 'bg-good/20 text-good' : 'bg-bad/20 text-bad'}`}>{x}</span>)}
              </div>
              <div className="mt-0.5 flex gap-0.5 font-mono text-[12px]">
                {m.movesB.slice(0, 40).map((x, i) => <span key={i} className={`w-5 rounded text-center ${x === 'C' ? 'bg-good/20 text-good' : 'bg-bad/20 text-bad'}`}>{x}</span>)}
              </div>
              <p className="mt-1 text-[12.5px]">{m.rounds} rounds. Totals: {m.totalA} vs {m.totalB}. Cooperation rate {pct(m.cooperationRate)}.</p>
            </div>
          )}
          <button className="btn-primary" disabled={!valid} onClick={() => setRes(tournament(STRATEGIES.map((s) => s.id), { pd, horizon: horizon === 'finite' ? 10 : null, continueProb: delta, seed: 11, noise, reps: 8 }))}><Play size={15} />Run a round-robin tournament</button>
          {res && (
            <table className="tbl">
              <thead><tr><th>Rank</th><th>Strategy</th><th>Average payoff per round</th><th>Cooperation</th></tr></thead>
              <tbody>{res.rows.map((r, i) => <tr key={r.id}><td>{i + 1}</td><td>{r.name}</td><td>{r.average.toFixed(2)}</td><td>{pct(r.cooperationRate)}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      </div>
    </ConceptCard>
  );
}

function BayesLab() {
  const [prior, setPrior] = useState(0.5);
  const [lr, setLr] = useState(0.8);
  const [lw, setLw] = useState(0.3);
  const [signals, setSignals] = useState<boolean[]>([true]);
  const steps = bayesSequence([prior, 1 - prior], signals.map((pos) => ({ signal: pos ? 'pass' : 'fail', likelihoods: pos ? [lr, lw] : [1 - lr, 1 - lw] })));
  const post = steps.length ? steps[steps.length - 1].posterior[0] : prior;
  const s0 = steps[0];
  return (
    <ConceptCard title="Bayesian updating: reading signals" text={EV_CONCEPTS.bayes}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Prior P(low-cost rival)" value={prior} min={0.01} max={0.99} step={0.01} onChange={setPrior} />
          <NumberSlider label="P(signal | low-cost)" value={lr} min={0} max={1} step={0.01} onChange={setLr} />
          <NumberSlider label="P(signal | high-cost)" value={lw} min={0} max={1} step={0.01} onChange={setLw} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost" onClick={() => setSignals([...signals, true])}>Observe "aggressive output"</button>
            <button className="btn-ghost" onClick={() => setSignals([...signals, false])}>Observe "cautious output"</button>
            <button className="btn-quiet" onClick={() => setSignals([])}>Clear</button>
          </div>
        </div>
        <div className="space-y-3">
          <ProbBar p={post} labelA="Low-cost" labelB="High-cost" />
          {s0 && (
            <svg viewBox="0 0 480 170" className="w-full" role="img" aria-label="Probability tree for the first signal">
              {[[prior, 'Low-cost', lr, 40], [1 - prior, 'High-cost', lw, 120]].map(([pp, lab, l, y], i) => (
                <g key={i}>
                  <line x1={20} y1={85} x2={150} y2={Number(y)} stroke="#94A3B8" />
                  <text x={80} y={Number(y) < 85 ? 52 : 118} fontSize="11" className="fill-ink dark:fill-slate-200">{lab} {(Number(pp) * 100).toFixed(0)}%</text>
                  <line x1={150} y1={Number(y)} x2={300} y2={Number(y) - 18} stroke="#13795B" />
                  <line x1={150} y1={Number(y)} x2={300} y2={Number(y) + 18} stroke="#B42318" />
                  <text x={305} y={Number(y) - 14} fontSize="11" className="fill-good">signal {(Number(l) * 100).toFixed(0)}% → joint {(Number(pp) * Number(l) * 100).toFixed(1)}%</text>
                  <text x={305} y={Number(y) + 22} fontSize="11" className="fill-bad">no signal {((1 - Number(l)) * 100).toFixed(0)}% → {(Number(pp) * (1 - Number(l)) * 100).toFixed(1)}%</text>
                </g>
              ))}
            </svg>
          )}
          <table className="tbl">
            <thead><tr><th>Step</th><th>Observation</th><th>Prior</th><th>Likelihood ratio</th><th>Posterior</th></tr></thead>
            <tbody>{steps.map((s, i) => <tr key={i}><td>{i + 1}</td><td>{s.signal}</td><td>{pct(s.prior[0], 1)}</td><td>{s.likelihoods[1] > 0 ? (s.likelihoods[0] / s.likelihoods[1]).toFixed(2) : '∞'}</td><td className="font-semibold">{s.impossible ? 'impossible evidence — prior kept' : pct(s.posterior[0], 1)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </ConceptCard>
  );
}

function BeautyLab() {
  const [shares, setShares] = useState([0.25, 0.35, 0.25, 0.1, 0.05]);
  const [factor, setFactor] = useState(2 / 3);
  const r = beautyContest(shares, factor, 5, 120);
  const hist = Array.from({ length: 10 }, (_, i) => ({ bin: `${i * 10}–${i * 10 + 10}`, n: r.guesses.filter((g) => g.guess >= i * 10 && (g.guess < i * 10 + 10 || (i === 9 && g.guess === 100))).length }));
  return (
    <ConceptCard title="Keynes' beauty contest (guess 2/3 of the average)" text={EV_CONCEPTS.beauty}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Target fraction of average" value={factor} min={0.3} max={0.95} step={0.01} onChange={setFactor} />
          {shares.map((sh, k) => (
            <NumberSlider key={k} label={`Share of level-${k} thinkers`} value={sh} min={0} max={1} step={0.05} onChange={(v) => setShares(shares.map((x, i) => (i === k ? v : x)))} help={k === 0 ? 'Level-0 players guess at random.' : `Level-${k} best-responds to level-${k - 1}: guesses ${levelKGuess(k, factor).toFixed(1)}.`} />
          ))}
        </div>
        <div>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={hist}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="bin" fontSize={10} />
                <YAxis fontSize={11} width={28} />
                <Tooltip />
                <Bar dataKey="n" name="Players" fill={SERIES[2]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="subpanel p-2.5 text-[13px]"><KV k="Average guess" v={r.average.toFixed(1)} /></div>
            <div className="subpanel p-2.5 text-[13px]"><KV k="Winning target" v={r.target.toFixed(1)} /></div>
            <div className="subpanel p-2.5 text-[13px]"><KV k="Nash equilibrium" v="0" /></div>
          </div>
          <p className="muted mt-2 text-[12.5px]">The winner is whoever correctly anticipates how many steps of reasoning <i>others</i> perform — not whoever computes the equilibrium.</p>
        </div>
      </div>
    </ConceptCard>
  );
}

