import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { StepForward } from 'lucide-react';
import { ConceptCard, LearnLayout } from '../../components/game-ui/ConceptCard';
import { Callout, KV, NumberSlider } from '../../components/common/ui';
import { TernaryCore } from '../../components/charts/TernaryCore';
import { GRID, SERIES } from '../../components/charts/theme';
import { gameFromLetters, shapley, checkCore, leastCore, orderings, dummyPlayers, symmetricPairs, isConvex, isSuperadditive, shapleyShubik, banzhaf, minimalWinningCoalitions, coalitionName, type TUGame } from '../../engines/cooperative';
import { nashBargainingSplit } from '../../engines/bargaining';
import { pct } from '../../utils/format';
import { CC_CONCEPTS } from './content';

const L = ['A', 'B', 'C'];
const PRESETS: Record<string, { label: string; v: Record<string, number> }> = {
  A: { label: 'Example A: non-empty Core, Shapley inside', v: { A: 100, B: 80, C: 60, AB: 300, AC: 260, BC: 220, ABC: 450 } },
  B: { label: 'Example B: empty Core', v: { A: 0, B: 0, C: 0, AB: 310, AC: 310, BC: 310, ABC: 450 } },
  C: { label: 'Example C: Shapley outside a non-empty Core', v: { A: 0, B: 0, C: 0, AB: 90, AC: 90, BC: 0, ABC: 100 } },
  D: { label: 'Dummy player C', v: { A: 10, B: 10, C: 5, AB: 50, AC: 15, BC: 15, ABC: 55 } },
};

export function CCLearn() {
  const [t, setT] = useState('core');
  const topics = [
    { id: 'core', label: 'Characteristic function & the Core' },
    { id: 'shapley', label: 'Shapley value & axioms' },
    { id: 'voting', label: 'Voting power (Shapley–Shubik)' },
    { id: 'nbs', label: 'Nash bargaining vs Shapley' },
    { id: 'coopnon', label: 'Cooperative vs non-cooperative' },
  ];
  return (
    <LearnLayout topics={topics} active={t} onPick={setT}>
      {t === 'core' && <CoreLab />}
      {t === 'shapley' && <ShapleyLab />}
      {t === 'voting' && <VotingLab />}
      {t === 'nbs' && <NBSLab />}
      {t === 'coopnon' && <ConceptCard title="Cooperative versus non-cooperative game theory" text={CC_CONCEPTS.coopnon} />}
    </LearnLayout>
  );
}

function useGame3(initial = 'A') {
  const [vals, setVals] = useState<Record<string, number>>(PRESETS[initial].v);
  const g = useMemo(() => gameFromLetters(['Firm A', 'Firm B', 'Firm C'], L, vals), [vals]);
  return { vals, setVals, g };
}

function ValueEditor({ vals, setVals }: { vals: Record<string, number>; setVals: (v: Record<string, number>) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {['A', 'B', 'C', 'AB', 'AC', 'BC', 'ABC'].map((k) => (
        <label key={k} className="label text-[12.5px]">v({k.split('').join(',')})
          <input className="field mt-0.5 px-2 py-1" type="number" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: Number(e.target.value) || 0 })} />
        </label>
      ))}
    </div>
  );
}

function CoreLab() {
  const { vals, setVals, g } = useGame3('A');
  const phi = shapley(g);
  const lc = leastCore(g);
  const V = g.v[7];
  const [x1, setX1] = useState(180);
  const [x2, setX2] = useState(150);
  const x = [x1, x2, V - x1 - x2];
  const chk = checkCore(g, x);
  const chkPhi = checkCore(g, phi);
  return (
    <ConceptCard title="The characteristic function and the Core" text={CC_CONCEPTS.core}>
      <div className="mb-3 flex flex-wrap gap-2">{Object.entries(PRESETS).map(([k, p]) => <button key={k} className="btn-ghost px-2.5 py-1.5 text-[13px]" onClick={() => { setVals(p.v); const ph = shapley(gameFromLetters(['A', 'B', 'C'], L, p.v)); setX1(Math.round(ph[0])); setX2(Math.round(ph[1])); }}>{p.label}</button>)}</div>
      <div className="grid gap-4 md:grid-cols-[280px_1fr]">
        <div className="space-y-3">
          <ValueEditor vals={vals} setVals={setVals} />
          <div className="subpanel p-2.5 text-[13px]">
            <div className="mb-1 font-semibold">Your test allocation (must sum to {V})</div>
            <NumberSlider label="Firm A" value={x1} min={-50} max={V + 50} step={1} onChange={setX1} />
            <NumberSlider label="Firm B" value={x2} min={-50} max={V + 50} step={1} onChange={setX2} />
            <KV k="Firm C (remainder)" v={(V - x1 - x2).toFixed(1)} />
          </div>
        </div>
        <div className="space-y-3">
          <TernaryCore game={g} points={[{ label: 'Your test', x, color: SERIES[0] }, { label: 'Shapley', x: phi, color: SERIES[1] }, ...(!lc.coreNonEmpty ? [{ label: 'Least core', x: lc.allocation, color: SERIES[2] }] : [])]} />
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Core (LP test)</div><p>{lc.coreNonEmpty ? 'Non-empty' : 'Empty'}</p><KV k="Least-core ε" v={lc.epsilon.toFixed(2)} /></div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Shapley ({phi.map((p) => p.toFixed(1)).join(', ')})</div><p className={chkPhi.inCore ? 'text-good' : 'text-bad'}>{chkPhi.inCore ? 'Inside the Core' : `Outside: blocked by ${chkPhi.blocking.map((b) => coalitionName(b.mask, g, true)).join(', ')}`}</p></div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Your test</div><p className={chk.inCore ? 'text-good' : 'text-bad'}>{chk.inCore ? 'Inside the Core' : chk.blocking.length ? `Blocked by ${chk.blocking.map((b) => `${coalitionName(b.mask, g, true)} (+${b.excess.toFixed(1)})`).join(', ')}` : 'Not efficient'}</p></div>
          </div>
          <p className="muted text-[12.5px]">Superadditive: {isSuperadditive(g) ? 'yes' : 'no'} · Convex (guarantees Shapley ∈ Core): {isConvex(g) ? 'yes' : 'no'}. For Example B, the three pair constraints need 3 × 310 = 930 but can at most receive 2 × 450 = 900 in total — hence the empty Core.</p>
        </div>
      </div>
    </ConceptCard>
  );
}

function ShapleyLab() {
  const { vals, setVals, g } = useGame3('A');
  const ords = orderings(g);
  const [k, setK] = useState(0);
  const phi = shapley(g);
  const o = ords[k % ords.length];
  const dummies = dummyPlayers(g);
  const sym = symmetricPairs(g);
  const eq = [g.v[7] / 3, g.v[7] / 3, g.v[7] / 3];
  const tot = g.v[1] + g.v[2] + g.v[4];
  const prop = [g.v[1], g.v[2], g.v[4]].map((s) => (tot > 0 ? (g.v[7] * s) / tot : g.v[7] / 3));
  const data = g.players.map((p, i) => ({ name: p, Shapley: phi[i], Equal: eq[i], Proportional: prop[i] }));
  return (
    <ConceptCard title="The Shapley value: fair shares from marginal contributions" text={CC_CONCEPTS.shapley}>
      <div className="mb-3 flex flex-wrap gap-2">{Object.entries(PRESETS).map(([kk, p]) => <button key={kk} className="btn-ghost px-2.5 py-1.5 text-[13px]" onClick={() => setVals(p.v)}>{p.label}</button>)}</div>
      <div className="grid gap-4 md:grid-cols-[280px_1fr]">
        <ValueEditor vals={vals} setVals={setVals} />
        <div className="space-y-3">
          <div className="subpanel p-3">
            <div className="mb-2 flex items-center justify-between"><b className="text-[14px]">Arrival order {(k % 6) + 1} of 6: {o.order.map((i) => L[i]).join(' → ')}</b><button className="btn-ghost px-2 py-1" onClick={() => setK(k + 1)}><StepForward size={15} />Next order</button></div>
            <ol className="text-[13px]">
              {o.order.map((i, step) => {
                const before = o.order.slice(0, step);
                const S = before.reduce((m, j) => m | (1 << j), 0);
                return <li key={i}>{L[i]} joins {before.length ? `{${before.map((j) => L[j]).join(',')}}` : 'an empty room'}: v rises from {g.v[S]} to {g.v[S | (1 << i)]} → marginal contribution <b>{o.marginals[i]}</b></li>;
              })}
            </ol>
          </div>
          <table className="tbl">
            <thead><tr><th>Order</th>{L.map((l) => <th key={l}>{l}</th>)}</tr></thead>
            <tbody>
              {ords.map((r, i) => <tr key={i} className={i === k % 6 ? 'accent-soft' : ''}><td>{r.order.map((j) => L[j]).join(' → ')}</td>{r.marginals.map((m, j) => <td key={j}>{m}</td>)}</tr>)}
              <tr className="font-bold"><td>Average (Shapley)</td>{phi.map((p, j) => <td key={j}>{p.toFixed(2)}</td>)}</tr>
            </tbody>
          </table>
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={data}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={40} />
                <Tooltip formatter={(v: number) => v.toFixed(1)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Shapley" fill={SERIES[0]} />
                <Bar dataKey="Equal" fill={SERIES[1]} />
                <Bar dataKey="Proportional" fill={SERIES[2]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="grid gap-2 text-[13px] sm:grid-cols-2">
            <Callout tone="good" title="Efficiency">Shares sum to {phi.reduce((a, b) => a + b, 0).toFixed(2)} = v(ABC) = {g.v[7]}.</Callout>
            <Callout tone={sym.length ? 'good' : 'info'} title="Symmetry">{sym.length ? `${sym.map(([a, b]) => `${L[a]} and ${L[b]}`).join(', ')} contribute identically and get equal shares.` : 'No two players are interchangeable here.'}</Callout>
            <Callout tone={dummies.length ? 'good' : 'info'} title="Dummy player">{dummies.length ? `${dummies.map((d) => L[d]).join(', ')} only ever adds its standalone value, and gets exactly that.` : 'No dummy player here (try the dummy preset).'}</Callout>
            <Callout tone="info" title="Additivity">If two independent projects run together, each player's Shapley value of the combined game equals the sum of its values in each (verified in the test suite).</Callout>
          </div>
        </div>
      </div>
    </ConceptCard>
  );
}

function VotingLab() {
  const [w, setW] = useState([50, 49, 1]);
  const [q, setQ] = useState(51);
  const names = w.map((_, i) => `Member ${String.fromCharCode(65 + i)}`);
  const vg = { players: names, weights: w, quota: q };
  const ss = shapleyShubik(vg);
  const bz = banzhaf(vg);
  const tot = w.reduce((a, b) => a + b, 0);
  const mwc = minimalWinningCoalitions(vg);
  const data = names.map((n, i) => ({ name: n, Weight: w[i] / tot, 'Shapley–Shubik': ss.index[i], Banzhaf: bz[i] }));
  return (
    <ConceptCard title="Voting power: the Shapley–Shubik index" text={CC_CONCEPTS.voting}>
      <div className="grid gap-4 md:grid-cols-[280px_1fr]">
        <div className="space-y-2">
          {w.map((x, i) => <NumberSlider key={i} label={`${names[i]} weight`} value={x} min={0} max={100} step={1} onChange={(v) => setW(w.map((y, j) => (j === i ? v : y)))} />)}
          <div className="flex gap-2">
            {w.length < 5 && <button className="btn-ghost flex-1" onClick={() => setW([...w, 10])}>Add member</button>}
            {w.length > 2 && <button className="btn-ghost flex-1" onClick={() => setW(w.slice(0, -1))}>Remove</button>}
          </div>
          <NumberSlider label="Approval quota (votes needed)" value={q} min={1} max={tot} step={1} onChange={setQ} />
          <p className="muted text-[12.5px]">Quota = {pct(q / Math.max(1, tot))} of {tot} votes.</p>
        </div>
        <div className="space-y-2">
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={data}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} width={40} tickFormatter={(v) => pct(v)} />
                <Tooltip formatter={(v: number) => pct(v, 1)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Weight" fill="#94A3B8" />
                <Bar dataKey="Shapley–Shubik" fill={SERIES[2]} />
                <Bar dataKey="Banzhaf" fill={SERIES[1]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <table className="tbl"><thead><tr><th>Member</th><th>Weight</th><th>Pivotal in</th><th>Shapley–Shubik</th></tr></thead><tbody>{names.map((n, i) => <tr key={n}><td>{n}</td><td>{pct(w[i] / tot, 1)}</td><td>{ss.pivots[i]} of {ss.orders} orders</td><td className="font-semibold">{pct(ss.index[i], 1)}</td></tr>)}</tbody></table>
          <p className="text-[13px]"><b>Minimal winning coalitions:</b> {mwc.map((m) => `{${names.filter((_, i) => m & (1 << i)).map((n) => n.split(' ')[1]).join(',')}}`).join(', ') || 'none'}</p>
          <p className="muted text-[12.5px]">The Shapley–Shubik index of a voting game measures pivotal power; it is a different object from the Shapley value of a money-sharing game, though computed with the same formula.</p>
        </div>
      </div>
    </ConceptCard>
  );
}

function NBSLab() {
  const [v1, setV1] = useState(20);
  const [v2, setV2] = useState(40);
  const [v12, setV12] = useState(160);
  const [o1, setO1] = useState(20);
  const [o2, setO2] = useState(70);
  const g: TUGame = gameFromLetters(['Firm 1', 'Firm 2'], ['A', 'B'], { A: v1, B: v2, AB: v12 });
  const phi = shapley(g);
  const nbs = nashBargainingSplit(v12, v1, v2, 0.5);
  const nbsOut = nashBargainingSplit(v12, o1, o2, 0.5);
  return (
    <ConceptCard title="Nash bargaining and the Shapley value" text={CC_CONCEPTS.nbs}>
      <div className="grid gap-4 md:grid-cols-[280px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="v(Firm 1 alone)" value={v1} min={0} max={100} step={1} onChange={setV1} />
          <NumberSlider label="v(Firm 2 alone)" value={v2} min={0} max={100} step={1} onChange={setV2} />
          <NumberSlider label="v(both together)" value={v12} min={0} max={300} step={1} onChange={setV12} />
          <NumberSlider label="Firm 1's outside offer (BATNA)" value={o1} min={0} max={150} step={1} onChange={setO1} />
          <NumberSlider label="Firm 2's outside offer (BATNA)" value={o2} min={0} max={150} step={1} onChange={setO2} />
        </div>
        <div className="space-y-2">
          <table className="tbl">
            <thead><tr><th>Rule</th><th>Firm 1</th><th>Firm 2</th></tr></thead>
            <tbody>
              <tr><td>Shapley value</td><td>{phi[0].toFixed(1)}</td><td>{phi[1].toFixed(1)}</td></tr>
              <tr><td>Nash bargaining, disagreement = standalone values</td><td>{nbs.x1.toFixed(1)}</td><td>{nbs.x2.toFixed(1)}</td></tr>
              <tr><td>Nash bargaining, disagreement = outside offers</td><td>{nbsOut.feasible ? nbsOut.x1.toFixed(1) : '—'}</td><td>{nbsOut.feasible ? nbsOut.x2.toFixed(1) : '—'}</td></tr>
            </tbody>
          </table>
          <Callout tone="info">With two players and disagreement payoffs equal to standalone values, the symmetric Nash bargaining solution and the Shapley value coincide: each gets its standalone value plus half the surplus. When outside options differ from standalone values (a new offer, a BATNA), they diverge.</Callout>
          {!nbsOut.feasible && <Callout tone="bad">The outside offers sum to more than the joint value: no agreement beats both BATNAs.</Callout>}
        </div>
      </div>
    </ConceptCard>
  );
}
