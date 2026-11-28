import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { Play, StepForward } from 'lucide-react';
import { ConceptCard, LearnLayout } from '../../components/game-ui/ConceptCard';
import { Callout, KV, NumberSlider, ProbBar, Segmented } from '../../components/common/ui';
import { MatchingNetwork } from '../../components/charts/MatchingNetwork';
import { GRID, SERIES } from '../../components/charts/theme';
import { simulateAuctionFormats, firstPriceReverseBid, expectedSecondLowest } from '../../engines/auction';
import { histogram, mean, stdev } from '../../engines/stats';
import { nashBargainingPrice, rubinsteinShare, finiteAlternatingOffers, zopa, behaviouralAcceptProb } from '../../engines/bargaining';
import { bayesUpdate } from '../../engines/bayesian';
import { galeShapley, blockingPairs, matchRanks } from '../../engines/matching';
import { RNG } from '../../engines/rng';
import { pct, rs } from '../../utils/format';
import { SC_CONCEPTS } from './content';

export function SCLearn() {
  const [t, setT] = useState('auction');
  const topics = [
    { id: 'auction', label: 'Reverse auctions' },
    { id: 'lemons', label: 'Adverse selection & lemons' },
    { id: 'screening', label: 'Signalling & screening' },
    { id: 'bargain', label: 'Bargaining: ZOPA, Nash, Rubinstein' },
    { id: 'ultimatum', label: 'Ultimatum game: theory vs behaviour' },
    { id: 'moral', label: 'Moral hazard & incentives' },
    { id: 'matching', label: 'Stable matching (Gale–Shapley)' },
  ];
  return (
    <LearnLayout topics={topics} active={t} onPick={setT}>
      {t === 'auction' && <AuctionLab />}
      {t === 'lemons' && <LemonsLab />}
      {t === 'screening' && <ScreeningLab />}
      {t === 'bargain' && <BargainLab />}
      {t === 'ultimatum' && <UltimatumLab />}
      {t === 'moral' && <MoralLab />}
      {t === 'matching' && <MatchingLab />}
    </LearnLayout>
  );
}

function AuctionLab() {
  const [n, setN] = useState(4);
  const [res, setRes] = useState<ReturnType<typeof simulateAuctionFormats> | null>(null);
  const bidLine = Array.from({ length: 21 }, (_, i) => {
    const c = 700 + i * 15;
    return { cost: c, firstPrice: firstPriceReverseBid(c, n, 700, 1000), truthful: c };
  });
  const hist = res ? (() => {
    const lo = Math.min(...res.firstPrice, ...res.secondPrice);
    const hi = Math.max(...res.firstPrice, ...res.secondPrice);
    const a = histogram(res.firstPrice, 25, lo, hi);
    const b = histogram(res.secondPrice, 25, lo, hi);
    return a.map((x, i) => ({ price: Math.round(x.mid), 'First-price': x.share, 'Second-price': b[i].share }));
  })() : null;
  return (
    <ConceptCard title="Procurement (reverse) auctions" text={SC_CONCEPTS.auction}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Number of bidders" value={n} min={2} max={10} step={1} onChange={(v) => { setN(v); setRes(null); }} />
          <KV k="Expected price (both formats)" v={rs(expectedSecondLowest(n, 700, 1000))} />
          <button className="btn-primary w-full" onClick={() => setRes(simulateAuctionFormats(n, 700, 1000, 5000, 3))}><Play size={15} />Simulate 5,000 auctions</button>
          {res && (
            <div className="subpanel p-2.5 text-[13px]">
              <KV k="First-price: mean price" v={rs(mean(res.firstPrice))} />
              <KV k="Second-price: mean price" v={rs(mean(res.secondPrice))} />
              <KV k="First-price: std dev" v={rs(stdev(res.firstPrice))} />
              <KV k="Second-price: std dev" v={rs(stdev(res.secondPrice))} />
            </div>
          )}
        </div>
        <div className="space-y-3">
          <div className="h-52">
            <ResponsiveContainer>
              <LineChart data={bidLine} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="cost" fontSize={11} label={{ value: 'Supplier\'s private cost (₹)', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis fontSize={11} width={40} domain={[700, 1000]} />
                <Tooltip formatter={(v: number) => rs(v)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line dataKey="firstPrice" name="Equilibrium bid, first-price" stroke={SERIES[0]} dot={false} strokeWidth={2} />
                <Line dataKey="truthful" name="Bid = cost (second-price)" stroke={SERIES[1]} dot={false} strokeDasharray="4 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {hist && (
            <div className="h-52">
              <ResponsiveContainer>
                <BarChart data={hist}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="price" fontSize={10} />
                  <YAxis fontSize={11} tickFormatter={(v) => pct(v)} width={40} />
                  <Tooltip formatter={(v: number) => pct(v, 1)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="First-price" fill={SERIES[0]} />
                  <Bar dataKey="Second-price" fill={SERIES[1]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </ConceptCard>
  );
}

function LemonsLab() {
  const [shareGood, setShareGood] = useState(0.5);
  const [vGood, setVGood] = useState(1000);
  const [vBad, setVBad] = useState(600);
  const [cGood, setCGood] = useState(850);
  // buyer offers expected value of the pool; good sellers stay only if price ≥ their cost
  const rounds = useMemo(() => {
    const out: { round: number; price: number; goodShare: number }[] = [];
    let g = shareGood;
    for (let r = 1; r <= 8; r++) {
      const price = g * vGood + (1 - g) * vBad;
      out.push({ round: r, price, goodShare: g });
      const stay = price >= cGood ? 1 : Math.max(0, (price - vBad) / Math.max(1, cGood - vBad)) * 0.5;
      const newG = (g * stay) / (g * stay + (1 - g));
      if (Math.abs(newG - g) < 1e-6) break;
      g = newG;
    }
    return out;
  }, [shareGood, vGood, vBad, cGood]);
  const last = rounds[rounds.length - 1];
  return (
    <ConceptCard title="Adverse selection and the market for lemons" text={SC_CONCEPTS.lemons}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Initial share of reliable suppliers" value={shareGood} min={0.1} max={0.9} step={0.05} onChange={setShareGood} />
          <NumberSlider label="Value to you of a reliable part (₹)" value={vGood} min={700} max={1300} step={10} onChange={setVGood} />
          <NumberSlider label="Value of an unreliable part (₹)" value={vBad} min={300} max={900} step={10} onChange={setVBad} />
          <NumberSlider label="Reliable supplier's cost (₹)" value={cGood} min={500} max={1200} step={10} onChange={setCGood} />
        </div>
        <div>
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={rounds} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="round" fontSize={11} label={{ value: 'Market round', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis yAxisId="p" fontSize={11} width={40} />
                <YAxis yAxisId="s" orientation="right" fontSize={11} width={40} domain={[0, 1]} tickFormatter={(v) => pct(v)} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line yAxisId="p" dataKey="price" name="Price buyers will pay (₹)" stroke={SERIES[0]} strokeWidth={2} />
                <Line yAxisId="s" dataKey="goodShare" name="Share of reliable suppliers" stroke={SERIES[3]} strokeWidth={2} />
                <ReferenceLine yAxisId="p" y={cGood} stroke="#B42318" strokeDasharray="4 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <Callout tone={last.goodShare < 0.15 ? 'bad' : 'good'}>{last.goodShare < 0.15 ? 'The market unravels: buyers pay only average quality, reliable suppliers cannot cover their costs and exit, so average quality falls further.' : 'Average-quality pricing still covers reliable suppliers\' costs, so they stay.'}</Callout>
        </div>
      </div>
    </ConceptCard>
  );
}

function ScreeningLab() {
  const [prior, setPrior] = useState(0.5);
  const tests = [
    { id: 'audit', label: 'Factory audit', r: 0.9, u: 0.3 },
    { id: 'sample', label: 'Sample test', r: 0.85, u: 0.45 },
    { id: 'warranty', label: 'Warranty accepted', r: 0.9, u: 0.35 },
  ];
  const [obs, setObs] = useState<{ id: string; pass: boolean }[]>([]);
  let p = prior;
  const rows = obs.map((o) => {
    const t = tests.find((x) => x.id === o.id)!;
    const st = bayesUpdate([p, 1 - p], o.pass ? [t.r, t.u] : [1 - t.r, 1 - t.u]);
    const row = { label: `${t.label}: ${o.pass ? 'pass' : 'fail'}`, prior: p, post: st.posterior[0], lr: o.pass ? t.r / t.u : (1 - t.r) / (1 - t.u) };
    p = st.posterior[0];
    return row;
  });
  return (
    <ConceptCard title="Signalling and screening" text={SC_CONCEPTS.screening}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Prior P(reliable)" value={prior} min={0.05} max={0.95} step={0.05} onChange={setPrior} />
          {tests.map((t) => (
            <div key={t.id} className="flex gap-1">
              <button className="btn-ghost flex-1 px-2 text-[12.5px]" onClick={() => setObs([...obs, { id: t.id, pass: true }])}>{t.label} ✓</button>
              <button className="btn-ghost px-2 text-[12.5px]" onClick={() => setObs([...obs, { id: t.id, pass: false }])}>✗</button>
            </div>
          ))}
          <button className="btn-quiet w-full" onClick={() => setObs([])}>Reset</button>
        </div>
        <div className="space-y-2">
          <ProbBar p={p} labelA="Reliable" labelB="Unreliable" />
          <table className="tbl">
            <thead><tr><th>Evidence</th><th>Prior</th><th>Likelihood ratio</th><th>Posterior</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}><td>{r.label}</td><td>{pct(r.prior, 1)}</td><td>{r.lr.toFixed(2)}×</td><td className="font-semibold">{pct(r.post, 1)}</td></tr>)}</tbody>
          </table>
          <p className="muted text-[12.5px]">The warranty is a screening device: the buyer designs an option that only the good type finds cheap to accept, so the choice itself reveals type.</p>
        </div>
      </div>
    </ConceptCard>
  );
}

function BargainLab() {
  const [rb, setRb] = useState(100);
  const [rsv, setRsv] = useState(60);
  const [w, setW] = useState(0.5);
  const [d1, setD1] = useState(0.9);
  const [d2, setD2] = useState(0.8);
  const [T, setT] = useState(4);
  const z = zopa(rb, rsv);
  const nb = nashBargainingPrice(rb, rsv, w);
  const rub = rubinsteinShare(d1, d2);
  const fin = finiteAlternatingOffers(T, d1, d2, 0);
  const curve = Array.from({ length: 30 }, (_, i) => {
    const TT = i + 1;
    return { T: TT, share: finiteAlternatingOffers(TT, d1, d2, 0).share0 };
  });
  return (
    <ConceptCard title="Bargaining: ZOPA, BATNA, Nash bargaining and Rubinstein" text={SC_CONCEPTS.bargain}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Buyer's walk-away price (BATNA)" value={rb} min={20} max={150} step={1} onChange={setRb} />
          <NumberSlider label="Seller's walk-away price" value={rsv} min={20} max={150} step={1} onChange={setRsv} />
          <NumberSlider label="Buyer's bargaining weight" value={w} min={0} max={1} step={0.05} onChange={setW} />
          <NumberSlider label="Buyer's patience δ₁ (proposes first)" value={d1} min={0.1} max={0.99} step={0.01} onChange={setD1} />
          <NumberSlider label="Seller's patience δ₂" value={d2} min={0.1} max={0.99} step={0.01} onChange={setD2} />
          <NumberSlider label="Deadline (rounds)" value={T} min={1} max={20} step={1} onChange={setT} />
        </div>
        <div className="space-y-3">
          <div className="relative h-12 rounded-lg bg-ink/5 dark:bg-white/5">
            {z.exists ? (
              <div className="absolute inset-y-2 rounded bg-good/30" style={{ left: `${(rsv / 150) * 100}%`, width: `${((rb - rsv) / 150) * 100}%` }} title="ZOPA" />
            ) : null}
            {nb.feasible && <div className="absolute inset-y-0 w-1 bg-ink dark:bg-white" style={{ left: `${(nb.price / 150) * 100}%` }} title="Nash bargaining price" />}
            <div className="absolute -bottom-5 text-[11px]" style={{ left: `${(rsv / 150) * 100}%` }}>seller {rsv}</div>
            <div className="absolute -bottom-5 text-[11px]" style={{ left: `${(rb / 150) * 100}%` }}>buyer {rb}</div>
          </div>
          <div className="mt-6 grid gap-2 sm:grid-cols-3">
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">ZOPA</div>{z.exists ? <><KV k="Range" v={`${rsv}–${rb}`} /><KV k="Surplus" v={z.surplus} /></> : <p className="text-bad">No agreement benefits both sides.</p>}</div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Nash bargaining</div>{nb.feasible ? <><KV k="Price" v={nb.price.toFixed(2)} /><KV k="Buyer gain" v={nb.buyerGain.toFixed(1)} /><KV k="Seller gain" v={nb.sellerGain.toFixed(1)} /></> : '—'}</div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Alternating offers</div><KV k="Rubinstein: buyer's share" v={rub.valid ? pct(rub.proposer, 1) : 'n/a'} /><KV k={`${T}-round deadline: buyer's share`} v={pct(fin.share0, 1)} />{z.exists && <KV k="Implied price (deadline)" v={(rb - fin.share0 * z.surplus).toFixed(2)} />}</div>
          </div>
          <div className="h-44">
            <ResponsiveContainer>
              <LineChart data={curve} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="T" fontSize={11} label={{ value: 'Deadline (rounds)', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis fontSize={11} width={40} domain={[0, 1]} tickFormatter={(v) => pct(v)} />
                <Tooltip formatter={(v: number) => pct(v, 1)} />
                <Line dataKey="share" name="First proposer's share (backward induction)" stroke={SERIES[0]} dot={false} strokeWidth={2} />
                {rub.valid && <ReferenceLine y={rub.proposer} stroke={SERIES[1]} strokeDasharray="4 3" label={{ value: 'Rubinstein limit', fontSize: 10, position: 'insideTopRight' }} />}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="muted text-[12.5px]">The Nash bargaining solution is a cooperative benchmark (axioms about fair division of the surplus). The Rubinstein result is the subgame-perfect outcome of a specific alternating-offer game; with equal patience the two coincide as the time between offers shrinks.</p>
        </div>
      </div>
    </ConceptCard>
  );
}

function UltimatumLab() {
  const [thr, setThr] = useState(0.3);
  const data = Array.from({ length: 11 }, (_, i) => {
    const s = i / 10;
    const pa = behaviouralAcceptProb(s, thr);
    return { offer: `${i * 10}%`, accept: pa, expected: pa * (1 - s) };
  });
  const best = data.reduce((a, b) => (b.expected > a.expected ? b : a));
  return (
    <ConceptCard title="The ultimatum game: theory versus behaviour" text={SC_CONCEPTS.ultimatum}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Responder's fairness threshold" value={thr} min={0} max={0.5} step={0.01} onChange={setThr} help="The share below which a fairness-minded responder usually rejects." />
          <Callout tone="info">Subgame-perfect prediction: offer the smallest amount; the responder accepts anything positive. Best offer against this responder: <b>{best.offer}</b>.</Callout>
        </div>
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={data}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="offer" fontSize={11} />
              <YAxis fontSize={11} width={40} domain={[0, 1]} tickFormatter={(v) => pct(v)} />
              <Tooltip formatter={(v: number) => pct(v, 1)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="accept" name="P(accept)" fill={SERIES[3]} />
              <Bar dataKey="expected" name="Proposer's expected share" fill={SERIES[0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </ConceptCard>
  );
}

function MoralLab() {
  const [pen, setPen] = useState(100);
  const [bonus, setBonus] = useState(0);
  const [cost, setCost] = useState(15);
  const d0 = 0.09;
  const rows = (['high', 'low'] as const).map((e) => {
    const d = e === 'high' ? d0 * 0.6 : d0;
    const exPen = d * pen;
    const exBonus = Math.exp(-d * 25) * bonus;
    return { e, d, exPen, exBonus, net: exBonus - exPen - (e === 'high' ? cost : 0) };
  });
  const ic = rows[0].net >= rows[1].net;
  return (
    <ConceptCard title="Moral hazard and incentive contracts" text={SC_CONCEPTS.moral}>
      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <NumberSlider label="Penalty per defective unit (₹)" value={pen} min={0} max={400} step={10} onChange={setPen} />
          <NumberSlider label="Zero-defect bonus (₹/unit)" value={bonus} min={0} max={40} step={1} onChange={setBonus} />
          <NumberSlider label="Supplier's effort cost (₹/unit)" value={cost} min={0} max={40} step={1} onChange={setCost} />
        </div>
        <div>
          <table className="tbl">
            <thead><tr><th>Effort</th><th>Defect rate</th><th>Expected penalty</th><th>Expected bonus</th><th>Net per unit</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.e}><td>{r.e}</td><td>{pct(r.d, 1)}</td><td>−₹{r.exPen.toFixed(1)}</td><td>+₹{r.exBonus.toFixed(1)}</td><td className="font-semibold">₹{r.net.toFixed(1)}</td></tr>)}</tbody>
          </table>
          <Callout tone={ic ? 'good' : 'warn'} title={ic ? 'Incentive-compatible: high effort pays' : 'Not incentive-compatible: the supplier shirks'}>The supplier compares net payoffs — your contract decides which effort level is in its own interest. Penalties work only if they are enforceable (credible).</Callout>
        </div>
      </div>
    </ConceptCard>
  );
}

function MatchingLab() {
  const [seed, setSeed] = useState(4);
  const [side, setSide] = useState<'A' | 'B'>('A');
  const n = 4;
  const prefs = useMemo(() => {
    const r = new RNG(seed);
    return { A: Array.from({ length: n }, () => r.shuffle([0, 1, 2, 3])), B: Array.from({ length: n }, () => r.shuffle([0, 1, 2, 3])) };
  }, [seed]);
  const A = ['Startup 1', 'Startup 2', 'Startup 3', 'Startup 4'];
  const B = ['Investor 1', 'Investor 2', 'Investor 3', 'Investor 4'];
  const res = side === 'A' ? galeShapley(prefs.A, prefs.B) : galeShapley(prefs.B, prefs.A);
  const matchA = side === 'A' ? res.proposerMatch : res.receiverMatch;
  const [step, setStep] = useState(999);
  const shown = res.events.slice(0, step);
  const bp = blockingPairs(prefs.A, prefs.B, matchA);
  const rA = matchRanks(prefs.A, matchA);
  const rB = matchRanks(prefs.B, B.map((_, j) => matchA.indexOf(j) >= 0 ? matchA.indexOf(j) : null));
  return (
    <ConceptCard title="Two-sided matching and the Gale–Shapley algorithm" text={SC_CONCEPTS.matching}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented value={side} onChange={(v) => { setSide(v); setStep(999); }} options={[{ id: 'A', label: 'Startups propose' }, { id: 'B', label: 'Investors propose' }]} />
        <button className="btn-ghost" onClick={() => { setSeed(seed + 1); setStep(999); }}>New preferences</button>
        <button className="btn-ghost" onClick={() => setStep(step >= res.events.length ? 1 : step + 1)}><StepForward size={15} />Step through ({Math.min(step, res.events.length)}/{res.events.length})</button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <table className="tbl"><thead><tr><th>Startup</th><th>Prefers</th></tr></thead><tbody>{A.map((a, i) => <tr key={a}><td>{a}</td><td>{prefs.A[i].map((j) => j + 1).join(' › ')}</td></tr>)}</tbody></table>
          <table className="tbl"><thead><tr><th>Investor</th><th>Prefers</th></tr></thead><tbody>{B.map((b, j) => <tr key={b}><td>{b}</td><td>{prefs.B[j].map((i) => i + 1).join(' › ')}</td></tr>)}</tbody></table>
        </div>
        <div>
          <MatchingNetwork left={A} right={B} match={step >= res.events.length ? matchA : A.map(() => null)} proposals={shown.map((e) => (side === 'A' ? { from: e.proposer, to: e.receiver, ok: e.result !== 'rejected' } : { from: e.receiver, to: e.proposer, ok: e.result !== 'rejected' }))} />
          <ol className="mt-1 max-h-32 overflow-y-auto text-[12.5px]">{shown.map((e, i) => <li key={i}>{side === 'A' ? A[e.proposer] : B[e.proposer]} proposes to {side === 'A' ? B[e.receiver] : A[e.receiver]}: {e.result}{e.displaced !== undefined ? ` (replacing ${side === 'A' ? A[e.displaced] : B[e.displaced]})` : ''}</li>)}</ol>
          <Callout tone={bp.length ? 'bad' : 'good'}>{bp.length ? 'Blocking pairs exist.' : 'Stable: no blocking pairs.'} Average rank — startups {(rA.reduce((a: number, b) => a + (b ?? 3), 0) / n + 1).toFixed(2)}, investors {(rB.reduce((a: number, b) => a + (b ?? 3), 0) / n + 1).toFixed(2)} (1 = first choice). The proposing side does at least as well as in any other stable matching.</Callout>
        </div>
      </div>
    </ConceptCard>
  );
}
