import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { ChevronRight, Shuffle, Eye, Handshake, Bot, Gavel } from 'lucide-react';
import { useSC } from '../../store/gameStores';
import { useApp } from '../../store/appStore';
import { randomSeed } from '../../engines/rng';
import { checkCore } from '../../engines/cooperative';
import { expectedSecondLowest } from '../../engines/auction';
import { DIFFICULTIES, type Difficulty } from '../../types/common';
import { Accordion, Badge, Callout, Confirm, KV, Panel, ProbBar, Stat, Term, InfoTip } from '../../components/common/ui';
import { MatchingNetwork } from '../../components/charts/MatchingNetwork';
import { GRID, SERIES } from '../../components/charts/theme';
import { fmt, lk, pct, rs } from '../../utils/format';
import {
  applySCDecision,
  availableCapacity,
  buyerBatna,
  createSCGame,
  defaultAllocation,
  demandAt,
  effortAnalysis,
  evaluateMatching,
  negotiationAccept,
  negotiationOffer,
  negotiationWalk,
  quotedPrice,
  scMetrics,
  scStageOf,
  SC_DISRUPTION_INFO,
  SCREEN_INFO,
  startNegotiation,
  totalCost,
  validateSC,
  type RelationAction,
  type SCDecision,
  type SCState,
  type ScreenAction,
  type Supplier,
} from './engine';
import { SCReport } from './SCReport';

const k = (q: number) => `${fmt(q * 1000)} units`;

export function SCPlay() {
  const game = useSC((s) => s.game);
  if (!game) return <SCSetup />;
  if (game.finished) return <SCReport game={game} />;
  return <SCMonth game={game} />;
}

function SCSetup() {
  const setGame = useSC((s) => s.setGame);
  const last = useSC((s) => s.lastConfig);
  const setConfig = useSC((s) => s.setConfig);
  const [difficulty, setDifficulty] = useState<Difficulty>(last?.difficulty ?? 'intermediate');
  const [n, setN] = useState(last?.nSuppliers ?? 6);
  const [seed, setSeed] = useState(last?.seed ?? 2026);
  const start = (sd: number) => {
    const cfg = { difficulty, nSuppliers: n, seed: sd };
    setConfig(cfg);
    setGame(createSCGame(cfg));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Panel title="Your new job: Head of Procurement" sub="Bharat Precision Components makes EV motor housings. It needs 10,000 aluminium die-castings every month.">
        <div className="prose-s max-w-[72ch] text-[14.5px]">
          <p>Your legacy supplier charges <b>₹1,050 per casting</b>. The board wants a cheaper supply base without sacrificing quality or delivery. Over 12 months you will discover suppliers, run an auction, verify claims, negotiate, write contracts, allocate orders and manage relationships through a disruption.</p>
          <p>The cheapest supplier is not always the best. Some suppliers exaggerate their quality. Late or defective castings stop your production line, which costs <b>₹2,500 per missing unit</b> in lost contribution, and a defect that reaches customers costs ₹3,000 in warranty claims.</p>
          <p>You win by minimising <Term tip="Purchase cost + verification + negotiation delays + inspection handling + quality failures + production disruption + inventory holding + bonuses + supplier development − penalties recovered. Each component is counted once.">total procurement cost</Term> while keeping production running.</p>
        </div>
      </Panel>
      <Panel title="Scenario">
        <div className="space-y-2">
          {DIFFICULTIES.map((d) => (
            <button key={d.id} className="choice w-full" aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}>
              <div className="text-[14px] font-bold">{d.label}</div>
              <div className="muted text-[12.5px]">{d.id === 'beginner' ? 'Cooperative suppliers, weak link between low price and low quality.' : d.id === 'intermediate' ? 'Mixed personalities; some adverse selection.' : d.id === 'advanced' ? 'Opportunists and a learning supplier; cheap suppliers are often lemons.' : 'Several learning suppliers, opportunism, strong adverse selection, short negotiation deadline.'}</div>
            </button>
          ))}
        </div>
        <label className="label mt-3 block">Number of suppliers
          <select className="field mt-1" value={n} onChange={(e) => setN(Number(e.target.value))}>{[5, 6, 7, 8].map((x) => <option key={x} value={x}>{x}</option>)}</select>
        </label>
        <label className="label mt-3 block">Scenario seed
          <input className="field mt-1" type="number" value={seed} onChange={(e) => setSeed(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
        </label>
        <div className="mt-4 flex flex-col gap-2">
          <button className="btn-primary" onClick={() => start(seed)}>Start with seed {seed}<ChevronRight size={16} /></button>
          <button className="btn-ghost" onClick={() => { const s = randomSeed(); setSeed(s); start(s); }}><Shuffle size={15} />Random scenario</button>
        </div>
      </Panel>
    </div>
  );
}

function SCMonth({ game }: { game: SCState }) {
  const setGame = useSC((s) => s.setGame);
  const hintsOn = useApp((s) => s.hints);
  const setHints = useApp((s) => s.setHints);
  const m = game.month;
  const st = scStageOf(m);
  const [draft, setDraft] = useState<SCDecision>({});
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const usesAlloc = m >= 5 && m !== 11;
  const alloc = draft.allocation ?? (usesAlloc && game.contracts.length + game.shortlist.length ? defaultAllocation(game) : {});
  // Defaults shown as selected in the UI are also the defaults that get submitted
  const d: SCDecision = {
    ...draft,
    ...(usesAlloc ? { allocation: alloc } : {}),
    ...(m === 2 && !draft.auction ? { auction: { format: 'first' as const, reserve: 1000, award: 'lowest' } } : {}),
    ...(m === 5 && !draft.contract ? { contract: { qualityPenalty: 100, latePenaltyPct: 2, bonus: 0, duration: 6, useWarranty: true, primaryId: game.auction?.awardedTo ?? undefined } } : {}),
    ...(m === 11 && !draft.matching ? { matching: { method: 'plants' as const } } : {}),
    ...(m === 12 && !draft.coop && game.coop ? { coop: { myShare: Math.round(game.coop.shapley[0] * 10) / 10 } } : {}),
  };
  const mt = scMetrics(game);
  const submit = () => {
    const err = validateSC(game, d);
    if (err) return setError(err);
    setError(null);
    try {
      setGame(applySCDecision(game, d));
      setDraft({});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const irreversible = m === 2 || m === 5 || m === 12;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Total procurement cost" value={lk(mt.tco, 0)} sub={`Legacy-only would be ${lk(mt.legacyBaseline, 0)}`} />
        <Stat label="Savings vs legacy" value={pct(mt.savingsPct, 1)} tone={mt.savingsPct > 0 ? 'good' : mt.savingsPct < 0 ? 'bad' : undefined} />
        <Stat label="Demand fulfilment" value={pct(mt.fulfilment, 1)} tone={mt.fulfilment < 0.97 ? 'bad' : 'good'} hint="Share of demand available to production (from month 5)." />
        <Stat label="On-time-in-full" value={pct(mt.otif, 1)} hint="OTIF: good units delivered on time ÷ demand." />
        <Stat label="Escaped defects" value={`${fmt(mt.escapedPpm)} ppm`} hint="Defective units per million that passed inspection and reached customers." />
        <Stat label="Safety stock" value={k(game.inventory)} />
        <Stat label="Month" value={`${m} of 12`} sub={`Demand ${k(demandAt(game, m))}`} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          {game.months.length > 0 && game.months[game.months.length - 1].m >= 5 && <LastMonth game={game} />}
          <Panel title={<span className="wide text-[19px]">Month {m}: {st.title}</span>} sub={st.summary} actions={<div className="flex flex-wrap gap-1">{st.concepts.slice(0, 3).map((c) => <Badge key={c} tone="accent">{c}</Badge>)}</div>}>
            <div className="space-y-5">
              {m <= 4 && <Callout tone="info">While you build the new supply base, the legacy supplier delivers this month's castings at ₹1,050 each ({lk((demandAt(game, m) * 1050) / 100, 1)}).</Callout>}
              {m === 1 && <Discovery game={game} draft={draft} setDraft={setDraft} />}
              {m === 2 && <Auction game={game} draft={draft} setDraft={setDraft} />}
              {m === 3 && <Screening game={game} draft={draft} setDraft={setDraft} />}
              {m === 4 && <Negotiation game={game} />}
              {m === 5 && <ContractDesign game={game} draft={draft} setDraft={setDraft} />}
              {m >= 7 && m <= 9 && <Relationship game={game} draft={draft} setDraft={setDraft} />}
              {m === 10 && <Disruption game={game} draft={draft} setDraft={setDraft} />}
              {m === 11 && <Matching game={game} draft={draft} setDraft={setDraft} />}
              {m === 12 && <Coop game={game} draft={draft} setDraft={setDraft} />}
              {usesAlloc && <Allocation game={game} alloc={alloc} draft={draft} setDraft={setDraft} />}
              {hintsOn && <SCHint m={m} difficulty={game.config.difficulty} />}
              {error && <Callout tone="bad">{error}</Callout>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
                <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={hintsOn} onChange={(e) => setHints(e.target.checked)} />Show strategic hints</label>
                <button className="btn-primary px-5 py-2.5 text-[15px]" onClick={() => (irreversible && !validateSC(game, d) ? setConfirm(true) : submit())}>Submit month {m}<ChevronRight size={16} /></button>
              </div>
            </div>
          </Panel>
          <SCCharts game={game} />
        </div>
        <aside className="space-y-4">
          <SupplierBoard game={game} />
          <Panel title="Recent events">
            <ul className="space-y-2 text-[13px]">
              {game.log.slice(-8).reverse().map((l, i) => (
                <li key={i} className="flex gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${l.kind === 'good' ? 'bg-good' : l.kind === 'bad' ? 'bg-bad' : l.kind === 'event' ? 'bg-warn' : 'bg-ink/30'}`} /><span><b className="tabular-nums">M{l.m}</b> {l.text}</span></li>
              ))}
            </ul>
          </Panel>
          <Accordion title="How suppliers behave" icon={<Bot size={15} />}>
            <ul className="space-y-1 text-[13px]">
              <li><b>Cooperative</b> — keeps high effort unless repeatedly squeezed.</li>
              <li><b>Tit-for-Tat</b> — mirrors how you treated it last month.</li>
              <li><b>Grim Trigger</b> — one squeeze and it never exerts high effort again.</li>
              <li><b>Opportunist</b> — demands price rises when you depend on it (hold-up), shades bids more.</li>
              <li><b>Rational</b> — chooses effort purely from your contract's incentives.</li>
              <li><b>Behavioural</b> — rejects "insulting" offers, sulks after penalties, strongly reciprocates rewards.</li>
              <li><b>Adaptive</b> <Badge tone="accent">learning</Badge> — keeps a Beta-Bernoulli belief about how often you squeeze and decides effort from expected relationship value.</li>
            </ul>
            <p className="muted mt-2 text-[12.5px]">Supplier types and personalities are hidden until the final report. Suppliers never see your private walk-away price.</p>
          </Accordion>
        </aside>
      </div>
      <Confirm open={confirm} title="Confirm a binding decision" body="Auction rules, signed contracts and partnership splits cannot be undone." confirmLabel="Confirm and submit" onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); submit(); }} />
    </div>
  );
}

type DP = { game: SCState; draft: SCDecision; setDraft: (d: SCDecision) => void };

function BeliefCell({ sp }: { sp: Supplier }) {
  return (
    <div className="w-32"><ProbBar p={sp.belief} labelA="R" labelB="U" /></div>
  );
}

function Discovery({ game, draft, setDraft }: DP) {
  const sel = draft.shortlist ?? [];
  const toggle = (id: string) => setDraft({ ...draft, shortlist: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id] });
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Every supplier claims excellent quality. Two public facts are informative: whether it holds an ISO certificate and what its references say. The bar shows your current belief that each supplier is <b>reliable (R)</b> rather than <b>unreliable (U)</b>, already updated with these signals by Bayes' rule.</p>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Shortlist</th><th>Supplier</th><th>Capacity / month</th><th>Claimed quality</th><th>Claimed OTIF</th><th>ISO cert</th><th>References</th><th>Years</th><th>Credit</th><th>P(reliable)</th></tr></thead>
          <tbody>
            {game.suppliers.map((sp) => (
              <tr key={sp.id}>
                <td><input type="checkbox" aria-label={`Shortlist ${sp.name}`} checked={sel.includes(sp.id)} onChange={() => toggle(sp.id)} /></td>
                <td><b>{sp.name}</b><div className="muted text-[12px]">{sp.city}</div></td>
                <td>{k(sp.capacity)}</td>
                <td>{sp.claimedQuality.toFixed(1)}%</td>
                <td>{sp.claimedOTIF}%</td>
                <td>{sp.hasCert ? 'Yes' : 'No'}</td>
                <td>{sp.goodReferences ? 'Positive' : 'Mixed'}</td>
                <td>{sp.years}</td>
                <td>{sp.creditDays} days</td>
                <td><BeliefCell sp={sp} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted text-[12.5px]">Selected: {sel.length} (choose 3–5). Total shortlisted capacity: {k(sel.reduce((a, id) => a + game.suppliers.find((s) => s.id === id)!.capacity, 0))} vs demand {k(game.config.demand)}. Claims are cheap talk: unreliable suppliers claim just as much as reliable ones.</p>
    </div>
  );
}

function Auction({ game, draft, setDraft }: DP) {
  const a = draft.auction ?? { format: 'first' as const, reserve: 1000, award: 'lowest' };
  const set = (p: Partial<typeof a>) => setDraft({ ...draft, auction: { ...a, ...p } });
  const n = game.shortlist.length;
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Shortlisted suppliers submit sealed bids to win your primary contract (about 60% of volume). In a <Term tip="The buyer is the single purchaser and sellers compete downward on price. The lowest bid wins — the mirror image of a normal auction where the highest bid wins.">reverse auction</Term> the lowest price wins. The award is provisional until your due diligence in month 5.</p>
      <div className="grid gap-2 md:grid-cols-2">
        <button className="choice" aria-pressed={a.format === 'first'} onClick={() => set({ format: 'first' })}>
          <b className="flex items-center gap-1.5 text-[14px]"><Gavel size={15} />First-price (pay as bid)</b>
          <p className="mt-1 text-[12.5px]">The winner is paid its own bid. Suppliers shade bids above cost: equilibrium bid = cost + (highest possible cost − cost) ÷ number of bidders.</p>
        </button>
        <button className="choice" aria-pressed={a.format === 'second'} onClick={() => set({ format: 'second' })}>
          <b className="flex items-center gap-1.5 text-[14px]"><Gavel size={15} />Second-price (Vickrey)</b>
          <p className="mt-1 text-[12.5px]">The winner is paid the second-lowest bid. Bidding your true cost is a dominant strategy, so bids reveal costs.</p>
        </button>
      </div>
      <div>
        <label className="label">Reserve price (the most you will pay): {rs(a.reserve)} per unit</label>
        <input type="range" min={700} max={1150} step={10} value={a.reserve} onChange={(e) => set({ reserve: Number(e.target.value) })} className="w-full" />
        <p className="muted text-[12.5px]">Suppliers whose cost (plus a 2% minimum margin) exceeds the reserve will not bid. A low reserve can leave you with no bids.</p>
      </div>
      <Callout tone="info" title="Theory check">With {n} bidders and costs spread evenly across roughly ₹680–₹960, revenue equivalence predicts the same expected price in both formats — about {rs(expectedSecondLowest(n, 680, 960) * 1.02)} — but first-price outcomes are less variable. See Learning Mode for the simulation.</Callout>
    </div>
  );
}

function Screening({ game, draft, setDraft }: DP) {
  const acts = draft.screening ?? {};
  const toggle = (id: string, a: ScreenAction) => {
    const cur = acts[id] ?? [];
    setDraft({ ...draft, screening: { ...acts, [id]: cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a] } });
  };
  const cost = Object.values(acts).flat().reduce((s, a) => s + SCREEN_INFO[a].cost(game.config), 0);
  const a = game.auction;
  return (
    <div className="space-y-3">
      {a && (
        <div className="subpanel p-3">
          <div className="mb-1 text-[13.5px] font-semibold">Auction results ({a.format === 'first' ? 'first-price' : 'second-price'}, reserve {rs(a.reserve)})</div>
          <div className="flex flex-wrap gap-2 text-[13px]">
            {a.bids.slice().sort((x, y) => (x.bid ?? 1e9) - (y.bid ?? 1e9)).map((b) => (
              <span key={b.supplierId} className={`rounded-md border px-2 py-1 ${b.supplierId === a.awardedTo ? 'accent-border accent-soft font-bold' : 'border-ink/10 dark:border-white/10'}`}>{game.suppliers.find((s) => s.id === b.supplierId)!.name}: {b.bid === null ? 'no bid' : rs(b.bid)}</span>
            ))}
          </div>
          <p className="muted mt-1 text-[12.5px]">Provisional winner: {a.awardedTo ? `${game.suppliers.find((s) => s.id === a.awardedTo)!.name} at ${rs(a.awardPrice)}` : 'none'}. Is a low bid a bargain — or a lemon?</p>
        </div>
      )}
      <p className="text-[14px]">Choose verification tests. Each test result is more likely for one type than the other; Bayes' rule converts the result into an updated belief. <Term tip="When buyers cannot tell good from bad sellers, prices reflect average quality; good sellers withdraw and the market fills with 'lemons'. Screening breaks this by letting the uninformed side sort sellers.">Market for lemons</Term> logic applies: cheap suppliers may be cheap for a reason.</p>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Supplier</th><th>Bid</th><th>P(reliable)</th>{(Object.keys(SCREEN_INFO) as ScreenAction[]).map((x) => <th key={x}>{SCREEN_INFO[x].label}<div className="font-normal">{SCREEN_INFO[x].cost(game.config) ? lk(SCREEN_INFO[x].cost(game.config), 1) : 'free'} <InfoTip tip={`${SCREEN_INFO[x].what} Pass rate: ${(SCREEN_INFO[x].likR * 100).toFixed(0)}% if ${SCREEN_INFO[x].kind === 'financial' ? 'financially strong' : 'reliable'}, ${(SCREEN_INFO[x].likU * 100).toFixed(0)}% if ${SCREEN_INFO[x].kind === 'financial' ? 'weak' : 'unreliable'}.`} /></div></th>)}</tr></thead>
          <tbody>
            {game.shortlist.map((id) => {
              const sp = game.suppliers.find((s) => s.id === id)!;
              return (
                <tr key={id}>
                  <td className="font-semibold">{sp.name}</td>
                  <td>{a?.bids.find((b) => b.supplierId === id)?.bid ? rs(a.bids.find((b) => b.supplierId === id)!.bid) : '—'}</td>
                  <td><BeliefCell sp={sp} /></td>
                  {(Object.keys(SCREEN_INFO) as ScreenAction[]).map((x) => <td key={x} className="text-center"><input type="checkbox" aria-label={`${SCREEN_INFO[x].label} for ${sp.name}`} disabled={x === 'certVerify' && !sp.hasCert} checked={(acts[id] ?? []).includes(x)} onChange={() => toggle(id, x)} /></td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[13px]">Verification cost this month: <b>{lk(cost, 1)}</b>. Results appear in each supplier's belief history (right-hand panel) after you submit.</p>
    </div>
  );
}

function Negotiation({ game }: { game: SCState }) {
  const setGame = useSC((s) => s.setGame);
  const n = game.negotiation;
  const [target, setTarget] = useState(game.shortlist.find((x) => x !== game.auction?.awardedTo) ?? game.shortlist[0]);
  const [offer, setOffer] = useState(850);
  if (!n) {
    const b = buyerBatna(game, target);
    return (
      <div className="space-y-3">
        <p className="text-[14px]">Negotiate a secondary contract (about 40% of volume) with one supplier. You make offers; it accepts or counters. Each extra round costs you {lk(1.5)} in bridging purchases, and talks end at a deadline.</p>
        <label className="label block">Negotiate with
          <select className="field mt-1 max-w-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
            {game.shortlist.map((id) => <option key={id} value={id}>{game.suppliers.find((s) => s.id === id)!.name}{id === game.auction?.awardedTo ? ' (auction winner)' : ''} — bid {game.auction?.bids.find((x) => x.supplierId === id)?.bid ? rs(game.auction?.bids.find((x) => x.supplierId === id)?.bid) : 'none'}</option>)}
          </select>
        </label>
        <Callout tone="info" title="Your BATNA (best alternative to a negotiated agreement)">{b.label}. So you should never agree to pay more than {rs(b.price)} — that is your walk-away price.</Callout>
        <button className="btn-primary" onClick={() => setGame(startNegotiation(game, target))}><Handshake size={15} />Open negotiation</button>
      </div>
    );
  }
  const sp = game.suppliers.find((s) => s.id === n.supplierId)!;
  const o = game.negotiationOutcome;
  const chart = n.history.map((h, i) => ({ step: i, [h.by === 'buyer' ? 'You' : sp.name]: h.price }));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-[1fr_1fr]">
        <div className="subpanel p-3 text-[13.5px]">
          <KV k="Supplier" v={sp.name} />
          <KV k="Supplier's current ask" v={rs(n.supplierAsk)} />
          <KV k="Your walk-away price (BATNA)" v={rs(n.buyerReservation)} />
          <KV k="Offers used" v={`${n.round} of ${n.maxRounds}`} />
          <KV k="Delay cost so far" v={lk(Math.max(0, n.round - 1) * n.delayCostPerRound)} />
        </div>
        <div className="h-40">
          <ResponsiveContainer>
            <LineChart data={chart} margin={{ left: 0, right: 10, top: 5, bottom: 0 }}>
              <CartesianGrid stroke={GRID} />
              <XAxis dataKey="step" fontSize={11} />
              <YAxis fontSize={11} width={40} domain={['auto', 'auto']} />
              <Tooltip formatter={(v: number) => rs(v)} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line dataKey="You" stroke={SERIES[0]} connectNulls strokeWidth={2} />
              <Line dataKey={sp.name} stroke={SERIES[1]} connectNulls strokeWidth={2} />
              <ReferenceLine y={n.buyerReservation} stroke="#B42318" strokeDasharray="4 3" label={{ value: 'Your BATNA', fontSize: 10, fill: '#B42318', position: 'insideTopRight' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      <ol className="space-y-1 text-[13px]">
        {n.history.map((h, i) => <li key={i}><b className={h.by === 'buyer' ? 'accent-text' : 'text-warn'}>{h.by === 'buyer' ? 'You' : sp.name}</b>: {rs(h.price)} {h.note && <span className="muted">— {h.note}</span>}</li>)}
      </ol>
      {n.status === 'open' ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="label">Your offer (₹ per unit)
            <input className="field mt-1 w-32" type="number" value={offer} onChange={(e) => setOffer(Number(e.target.value))} />
          </label>
          <button className="btn-primary" disabled={!(offer > 0)} onClick={() => setGame(negotiationOffer(game, Math.round(offer)))}>Make offer</button>
          <button className="btn-ghost" onClick={() => setGame(negotiationAccept(game))}>Accept their ask ({rs(n.supplierAsk)}){n.supplierAsk > n.buyerReservation ? ' — above your BATNA' : ''}</button>
          <button className="btn-quiet" onClick={() => setGame(negotiationWalk(game))}>Walk away</button>
        </div>
      ) : (
        o && (
          <Callout tone={o.status === 'agreed' ? 'good' : 'warn'} title={o.status === 'agreed' ? `Agreed at ${rs(o.price)}` : o.status === 'walked' ? 'You walked away' : 'Talks collapsed'}>
            <div className="text-[13px]">Now revealed: the supplier's walk-away price was {rs(o.rs)}. {o.rb >= o.rs ? <>The zone of possible agreement (ZOPA) was {rs(o.rs)}–{rs(o.rb)}. The symmetric Nash bargaining price was {rs(o.nbs)}; the Rubinstein alternating-offer prediction (you offer first) was {rs(o.rubinstein)}.{o.price !== null && <> You captured {pct((o.rb - o.price) / Math.max(1, o.rb - o.rs))} of the surplus.</>}</> : <>There was no ZOPA: the supplier needed more than your walk-away price, so no deal could benefit both sides.{o.price !== null && <> By agreeing anyway you pay {rs(o.price - o.rb)} per unit more than your BATNA.</>}</>} Submit the month to continue.</div>
          </Callout>
        )
      )}
    </div>
  );
}

function ContractDesign({ game, draft, setDraft }: DP) {
  const c = draft.contract ?? { qualityPenalty: 100, latePenaltyPct: 2, bonus: 0, duration: 6, useWarranty: true, primaryId: game.auction?.awardedTo ?? undefined };
  const set = (p: Partial<typeof c>) => setDraft({ ...draft, contract: { ...c, ...p } });
  const a = game.auction;
  const prim = game.suppliers.find((s) => s.id === (c.primaryId ?? a?.awardedTo));
  const price = prim ? (prim.id === a?.awardedTo ? a?.awardPrice ?? 900 : a?.bids.find((b) => b.supplierId === prim.id)?.bid ?? 900) : 900;
  const forType = (t: 'reliable' | 'unreliable') => (prim ? effortAnalysis(game, { ...prim, type: t }, { ...c, price }) : null);
  const eaR = forType('reliable');
  const eaU = forType('unreliable');
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Once signed, a supplier chooses how much care to take — effort you cannot observe directly. This is <Term tip="When one party's actions are hidden after a contract is signed, it may act in its own interest at the other's expense. Incentive contracts align interests.">moral hazard</Term>. Penalties and bonuses change whether high effort pays for the supplier.</p>
      <label className="label block">Primary supplier (confirm or override the provisional auction winner)
        <select className="field mt-1 max-w-md" value={c.primaryId ?? ''} onChange={(e) => set({ primaryId: e.target.value })}>
          {(a?.bids ?? []).filter((b) => b.bid !== null).map((b) => { const sp = game.suppliers.find((s) => s.id === b.supplierId)!; return <option key={b.supplierId} value={b.supplierId}>{sp.name} — {b.supplierId === a?.awardedTo ? `auction price ${rs(a.awardPrice)}` : `own bid ${rs(b.bid)}`} — P(reliable) {pct(sp.belief)}</option>; })}
        </select>
      </label>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="label">Quality penalty per defective unit
          <select className="field mt-1" value={c.qualityPenalty} onChange={(e) => set({ qualityPenalty: Number(e.target.value) })}>{[0, 100, 200, 300].map((x) => <option key={x} value={x}>{rs(x)}</option>)}</select>
        </label>
        <label className="label">Late-delivery penalty (% of late order value)
          <select className="field mt-1" value={c.latePenaltyPct} onChange={(e) => set({ latePenaltyPct: Number(e.target.value) })}>{[0, 2, 5, 10].map((x) => <option key={x} value={x}>{x}%</option>)}</select>
        </label>
        <label className="label">Bonus per unit in a zero-defect month
          <select className="field mt-1" value={c.bonus} onChange={(e) => set({ bonus: Number(e.target.value) })}>{[0, 10, 20, 30].map((x) => <option key={x} value={x}>{rs(x)}</option>)}</select>
        </label>
        <label className="label">Commitment (months, with a minimum volume)
          <select className="field mt-1" value={c.duration} onChange={(e) => set({ duration: Number(e.target.value) })}>{[3, 6, 8].map((x) => <option key={x} value={x}>{x} months</option>)}</select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-[13.5px]"><input type="checkbox" checked={c.useWarranty} onChange={(e) => set({ useWarranty: e.target.checked })} />Include the 2-year warranty (only for suppliers who accepted it during screening)</label>
      {eaR && eaU && (
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Incentive payoff per unit (₹)</th><th colSpan={2}>If {prim?.name} is reliable</th><th colSpan={2}>If unreliable</th></tr><tr><th /><th>High effort</th><th>Low effort</th><th>High effort</th><th>Low effort</th></tr></thead>
            <tbody>
              <tr><td>Expected penalty</td>{[eaR, eaU].flatMap((e) => e.table.map((r) => <td key={`${e === eaR}${r.effort}p`}>−{r.expectedPenalty.toFixed(1)}</td>))}</tr>
              <tr><td>Expected bonus</td>{[eaR, eaU].flatMap((e) => e.table.map((r) => <td key={`${e === eaR}${r.effort}b`}>+{r.expectedBonus.toFixed(1)}</td>))}</tr>
              <tr><td>Effort cost</td>{[eaR, eaU].flatMap((e) => e.table.map((r) => <td key={`${e === eaR}${r.effort}c`}>{r.effort === 'high' ? '−15.0' : '0.0'}</td>))}</tr>
              <tr><td>Relationship value (long contracts, good health)</td>{[eaR, eaU].flatMap((e) => e.table.map((r) => <td key={`${e === eaR}${r.effort}r`}>{r.effort === 'high' ? `+${e.relationshipValue.toFixed(1)}` : '0.0'}</td>))}</tr>
              <tr className="font-bold"><td>Rational choice</td><td colSpan={2} className={eaR.chooseHigh ? 'text-good' : 'text-bad'}>{eaR.chooseHigh ? 'High effort' : 'Low effort'}</td><td colSpan={2} className={eaU.chooseHigh ? 'text-good' : 'text-bad'}>{eaU.chooseHigh ? 'High effort' : 'Low effort'}</td></tr>
            </tbody>
          </table>
          <p className="muted mt-1 text-[12.5px]">The contract is incentive-compatible when high effort pays for the supplier. Penalties that are too harsh can fail the participation constraint: a supplier refuses a contract that would lose it money.</p>
        </div>
      )}
    </div>
  );
}

function Allocation({ game, alloc, draft, setDraft }: { game: SCState; alloc: Record<string, number>; draft: SCDecision; setDraft: (d: SCDecision) => void }) {
  const D = demandAt(game, game.month);
  const pool = Array.from(new Set([...game.contracts.map((c) => c.supplierId), ...game.shortlist]));
  const tot = Object.values(alloc).reduce((a, b) => a + b, 0);
  const set = (id: string, v: number) => setDraft({ ...draft, allocation: { ...alloc, [id]: Math.max(0, Math.min(v, availableCapacity(game, id))) } });
  const ss = draft.safetyStock ?? game.safetyStock;
  const spot = draft.spotCover ?? game.spotCover;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-[15px] font-bold">Order allocation for month {game.month}</h4>
        <span className={`text-[13px] font-semibold ${Math.abs(tot - D) < 0.05 ? 'text-good' : tot < D ? 'text-warn' : 'text-ink-2'}`}>{k(tot)} allocated of {k(D)} demand{tot < D - 0.05 ? ' — the gap will be covered by stock, spot buying or lost production' : ''}</span>
      </div>
      <div className="space-y-2">
        {pool.map((id) => {
          const sp = game.suppliers.find((s) => s.id === id)!;
          const c = game.contracts.find((x) => x.supplierId === id);
          const cap = availableCapacity(game, id);
          return (
            <div key={id} className="grid items-center gap-2 sm:grid-cols-[200px_1fr_90px]">
              <div className="text-[13.5px]"><b>{sp.name}</b> <span className="muted">{c ? `${c.role}, ${rs(quotedPrice(game, id))}` : `spot, ${rs(quotedPrice(game, id))}`}</span><div className="muted text-[12px]">P(reliable) {pct(sp.belief)} · capacity {k(cap)}{cap === 0 ? ' (unavailable)' : ''}</div></div>
              <input type="range" min={0} max={cap} step={0.1} value={alloc[id] ?? 0} onChange={(e) => set(id, Number(e.target.value))} disabled={cap === 0} aria-label={`Allocation to ${sp.name}`} />
              <span className="text-right text-[13px] font-semibold tabular-nums">{k(alloc[id] ?? 0)}</span>
            </div>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Safety-stock target: {k(ss)}</label>
          <input type="range" min={0} max={6} step={0.5} value={ss} onChange={(e) => setDraft({ ...draft, safetyStock: Number(e.target.value), allocation: alloc })} className="w-full" />
          <p className="muted text-[12px]">Bought from contracted suppliers' spare capacity; costs ₹10 per unit per month to hold.</p>
        </div>
        <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" className="mt-1" checked={spot} onChange={(e) => setDraft({ ...draft, spotCover: e.target.checked, allocation: alloc })} /><span>Cover shortfalls on the spot market (up to {k(4)} at {rs(game.config.spotPrice)})<span className="muted block text-[12px]">Cheaper than stopping the line ({rs(game.config.disruptionCostPerUnit)} per unit).</span></span></label>
      </div>
    </div>
  );
}

function Relationship({ game, draft, setDraft }: DP) {
  const prim = game.contracts.find((c) => c.role === 'primary');
  const sp = prim ? game.suppliers.find((s) => s.id === prim.supplierId)! : null;
  if (!sp || !prim) return <Callout tone="warn">You have no primary contract, so there is no long-term relationship to manage. Allocate volume to spot suppliers below.</Callout>;
  const opts: { id: RelationAction; title: string; text: string }[] = [
    { id: 'honour', title: 'Honour the deal', text: 'Pay on time, keep commitments. Health +5.' },
    { id: 'squeeze', title: 'Squeeze for a discount', text: `Demand 4% off now (−${rs(Math.round(prim.price * 0.04))} per unit). Health −15. Reciprocating suppliers remember.` },
    { id: 'reward', title: 'Reward performance', text: `Pay a ${lk(5, 0)} goodwill bonus. Health +10.` },
    { id: 'develop', title: 'Invest in supplier development', text: `Spend ${lk(8, 0)} on process training: defects ×0.6, lateness ×0.7 from next month. Health +8.` },
    { id: 'penalize', title: 'Enforce penalties strictly', text: 'No waivers on any lapse. Health −5; credible but it stings.' },
  ];
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Your relationship with <b>{sp.name}</b> (health {sp.health.toFixed(0)}/100) is a <Term tip="When players meet repeatedly, today's behaviour shapes tomorrow's responses. Cooperation can be sustained by the threat of future punishment.">repeated game</Term>. Short-term savings may cost you effort, quality and goodwill later.</p>
      {sp.holdupPending && (
        <Callout tone="warn" title={`${sp.name} demands a 6% price increase (hold-up)`}>
          You depend on it for most of your volume. Accept to keep goodwill, or reject and risk lower effort.
          <div className="mt-2 flex gap-2">
            <button className="btn-ghost" aria-pressed={draft.holdupResponse === 'accept'} onClick={() => setDraft({ ...draft, holdupResponse: 'accept' })}>Accept the increase</button>
            <button className="btn-ghost" aria-pressed={draft.holdupResponse === 'reject'} onClick={() => setDraft({ ...draft, holdupResponse: 'reject' })}>Reject it</button>
          </div>
        </Callout>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {opts.map((o) => (
          <button key={o.id} className="choice" aria-pressed={draft.relation === o.id} onClick={() => setDraft({ ...draft, relation: o.id })}>
            <b className="text-[14px]">{o.title}</b>
            <p className="mt-1 text-[12.5px]">{o.text}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function Disruption({ game, draft, setDraft }: DP) {
  const kind = game.disruption?.kind ?? game.scenario.event;
  const info = SC_DISRUPTION_INFO[kind];
  const opts: { id: 'backup' | 'expedite' | 'stock' | 'none'; title: string; text: string }[] = [
    { id: 'backup', title: 'Activate backup suppliers', text: 'Re-allocate volume below to suppliers with spare capacity.' },
    { id: 'expedite', title: 'Expedite shipments', text: 'Pay ₹40 per unit so every allocated order arrives on time this month.' },
    { id: 'stock', title: 'Draw down safety stock', text: `Rely on your ${k(game.inventory)} of stock and the spot market.` },
    { id: 'none', title: 'Do nothing special', text: 'Keep the current plan.' },
  ];
  return (
    <div className="space-y-3">
      <Callout tone="warn" title={info.title}>{info.text}</Callout>
      <div className="grid gap-2 sm:grid-cols-2">
        {opts.map((o) => <button key={o.id} className="choice" aria-pressed={draft.disruption === o.id} onClick={() => setDraft({ ...draft, disruption: o.id })}><b className="text-[14px]">{o.title}</b><p className="mt-1 text-[12.5px]">{o.text}</p></button>)}
      </div>
    </div>
  );
}

function Matching({ game, draft, setDraft }: DP) {
  const ms = game.matching!;
  const method = draft.matching?.method ?? 'plants';
  const [manual, setManual] = useState<(number | null)[]>([0, 1, 2, 3]);
  const ev = useMemo(() => evaluateMatching(ms, method, manual), [ms, method, manual]);
  const setM = (mm: typeof method) => setDraft({ ...draft, matching: { method: mm, manual } });
  return (
    <div className="space-y-3">
      <p className="text-[14px]">As group procurement head you must pair the group's four plants with four regional casting suppliers for the rest of the year (one each). Each side ranks the other. A matching is <Term tip="No plant and supplier who are not matched to each other would both prefer each other over their current partners. Such a pair is a 'blocking pair'.">stable</Term> if no plant–supplier pair would rather break away together.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <table className="tbl"><thead><tr><th>Plant</th><th>Ranking of suppliers (best first)</th></tr></thead><tbody>{ms.plants.map((p, i) => <tr key={p}><td className="font-semibold">{p}</td><td>{ms.plantPrefs[i].map((j) => ms.suppliers[j].split(' ')[0]).join(' › ')}</td></tr>)}</tbody></table>
        <table className="tbl"><thead><tr><th>Supplier</th><th>Ranking of plants</th></tr></thead><tbody>{ms.suppliers.map((s, j) => <tr key={s}><td className="font-semibold">{s}</td><td>{ms.supplierPrefs[j].map((i) => ms.plants[i].split(' ')[0]).join(' › ')}</td></tr>)}</tbody></table>
      </div>
      <div className="flex flex-wrap gap-2">
        {([['plants', 'Gale–Shapley: plants propose'], ['suppliers', 'Gale–Shapley: suppliers propose'], ['greedy', 'Greedy: highest total score first'], ['manual', 'Assign manually']] as const).map(([id, l]) => <button key={id} className="btn-ghost" aria-pressed={method === id} onClick={() => setM(id)}>{l}</button>)}
      </div>
      {method === 'manual' && (
        <div className="grid gap-2 sm:grid-cols-2">
          {ms.plants.map((p, i) => (
            <label key={p} className="label">{p}
              <select className="field mt-1" value={manual[i] ?? ''} onChange={(e) => { const v = Number(e.target.value); const nm = manual.map((x, j) => (j === i ? v : x === v ? manual[i] : x)); setManual(nm); setDraft({ ...draft, matching: { method: 'manual', manual: nm } }); }}>
                {ms.suppliers.map((s, j) => <option key={s} value={j}>{s}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      <MatchingNetwork left={ms.plants} right={ms.suppliers} match={ev.match} blocking={ev.blocking} />
      <Callout tone={ev.blocking.length ? 'bad' : 'good'} title={ev.blocking.length ? `${ev.blocking.length} blocking pair(s) — unstable` : 'Stable matching'}>
        {ev.blocking.length ? ev.blocking.map(([i, j]) => `${ms.plants[i]} and ${ms.suppliers[j]} both prefer each other`).join('; ') + '.' : 'No plant–supplier pair would rather deviate.'} Your Pune plant gets its {ev.ranks[0] === null ? 'nobody' : `${['1st', '2nd', '3rd', '4th'][ev.ranks[0]]} choice`}. Better-ranked partners save more logistics cost.
      </Callout>
    </div>
  );
}

function Coop({ game, draft, setDraft }: DP) {
  const cs = game.coop!;
  const g = cs.game;
  const my = draft.coop?.myShare ?? Math.round(cs.shapley[0] * 10) / 10;
  const rem = g.v[7] - my;
  const w1 = Math.max(0.01, cs.shapley[1]);
  const w2 = Math.max(0.01, cs.shapley[2]);
  const prop = [my, (rem * w1) / (w1 + w2), (rem * w2) / (w1 + w2)];
  const chk = checkCore(g, prop);
  const live = game.config.difficulty === 'beginner' || game.config.difficulty === 'intermediate';
  const rows: [string, number][] = [['You alone', g.v[1]], [g.players[1], g.v[2]], [g.players[2], g.v[4]], [`You + ${g.players[1]}`, g.v[3]], [`You + ${g.players[2]}`, g.v[5]], [`${g.players[1]} + ${g.players[2]}`, g.v[6]], ['All three', g.v[7]]];
  return (
    <div className="space-y-3">
      <p className="text-[14px]">A joint process-improvement and shared-logistics programme creates annual savings (₹ lakh). Healthier relationships unlock more synergy. Propose your share; the remainder is split between the suppliers in proportion to their Shapley values.</p>
      <div className="grid gap-3 md:grid-cols-2">
        <table className="tbl"><thead><tr><th>Coalition</th><th>Annual savings</th></tr></thead><tbody>{rows.map(([kk, v]) => <tr key={kk}><td>{kk}</td><td className="font-semibold">{lk(v, 0)}</td></tr>)}</tbody></table>
        <div className="subpanel p-3 text-[13px]"><div className="mb-1 font-semibold">Shapley value</div>{g.players.map((p, i) => <KV key={p} k={p} v={lk(cs.shapley[i], 1)} />)}</div>
      </div>
      <div>
        <label className="label">Your share: {lk(my, 1)} of {lk(g.v[7], 0)}</label>
        <input type="range" min={0} max={g.v[7]} step={0.5} value={my} onChange={(e) => setDraft({ ...draft, coop: { myShare: Number(e.target.value) } })} className="w-full" />
      </div>
      {live && <Callout tone={chk.inCore ? 'good' : 'warn'} title={chk.inCore ? 'In the Core (stable)' : 'Outside the Core'}>{chk.inCore ? 'No group can save more by leaving.' : chk.blocking.map((b) => `${[0, 1, 2].filter((i) => b.mask & (1 << i)).map((i) => (i === 0 ? 'You' : g.players[i])).join(' + ')} would gain ${lk(b.excess, 1)}`).join('; ')}</Callout>}
    </div>
  );
}

function SCHint({ m, difficulty }: { m: number; difficulty: Difficulty }) {
  const det = difficulty === 'beginner' || difficulty === 'intermediate';
  const h: Record<number, string> = {
    1: det ? 'Shortlist enough capacity to cover demand (10,000 units) even if one supplier fails. Public signals like certificates are informative, but not proof.' : 'Capacity and information.',
    2: det ? 'A higher reserve attracts more bidders; a lower one may exclude everyone. In a second-price auction suppliers bid their true costs.' : 'Mechanism choice shapes bids.',
    3: det ? 'Test where it matters: suppliers you might actually use, and whose reliability is uncertain. A warranty request costs nothing and screens by self-selection.' : 'Value of information.',
    4: det ? 'Never offer above your BATNA. The supplier is impatient too: each round costs it as well. Very low offers may be rejected even if they cover costs.' : 'ZOPA and patience.',
    5: det ? 'Check the incentive table: do your penalties and bonuses make high effort pay for an unreliable supplier? Too harsh and it refuses the contract.' : 'Incentive compatibility.',
    6: det ? 'Single sourcing is cheap until something goes wrong. Keep spot cover on unless you have stock.' : 'Diversification vs cost.',
    7: det ? 'A 4% squeeze saves money now. Will your supplier reciprocate next month?' : 'Shadow of the future.',
    8: det ? 'Depending on one supplier for most of your volume invites hold-up.' : 'Avoid dependence.',
    9: det ? 'Supplier development pays off over the remaining months.' : 'Invest or extract?',
    10: det ? 'Whichever response you choose, re-check allocations against this month\'s capacity.' : 'Use your backups.',
    11: det ? 'Gale–Shapley always gives a stable matching, and the proposing side gets its best stable partners.' : 'Who proposes matters.',
    12: det ? 'Start at the Shapley value; your suppliers can also partner without you.' : 'Fair and stable?',
  };
  return <Callout tone="hint" title="Strategic hint">{h[m]}</Callout>;
}

function LastMonth({ game }: { game: SCState }) {
  const r = game.months[game.months.length - 1];
  return (
    <Panel title={`Month ${r.m} results`} sub={`Fulfilment ${pct(r.fulfilment, 1)} · OTIF ${pct(r.otif, 1)} · cost ${lk(totalCost(r.costs), 1)}`}>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Supplier</th><th>Ordered</th><th>On time</th><th>Defects</th><th>Escaped</th><th>Effort</th><th>Price</th><th>Penalty / bonus</th></tr></thead>
          <tbody>
            {r.deliveries.map((d) => (
              <tr key={d.supplierId}>
                <td>{game.suppliers.find((s) => s.id === d.supplierId)!.name}</td>
                <td>{k(d.allocated)}</td>
                <td className={d.late ? 'text-bad' : ''}>{k(d.delivered)}{d.late ? ' (late)' : ''}</td>
                <td>{fmt(d.defects * 1000)}</td>
                <td>{fmt(d.escaped * 1000)}</td>
                <td><Badge tone={d.effort === 'high' ? 'good' : 'bad'}>{d.effort}</Badge></td>
                <td>{rs(d.price)}</td>
                <td>{d.penalty > 0 ? `−${lk(d.penalty)}` : ''}{d.bonus > 0 ? ` +${lk(d.bonus)}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted mt-1 text-[12.5px]">From stock {k(r.fromStock)} · spot {k(r.spot)} · production shortfall {k(r.shortage)}. Supplier effort is shown here for learning; in reality you would only see its consequences.</p>
      {r.notes.length > 0 && <ul className="mt-1 text-[13px]">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
    </Panel>
  );
}

function SupplierBoard({ game }: { game: SCState }) {
  const list = game.shortlist.length ? game.suppliers.filter((s) => game.shortlist.includes(s.id)) : game.suppliers;
  return (
    <Panel title="Supplier intelligence" sub="Belief that each supplier is reliable, updated by Bayes' rule.">
      <div className="space-y-2.5">
        {list.map((sp) => {
          const c = game.contracts.find((x) => x.supplierId === sp.id);
          return (
            <div key={sp.id} className="subpanel p-2.5">
              <div className="flex items-baseline justify-between"><b className="text-[14px]">{sp.name}</b>{c && <Badge tone="accent">{c.role}</Badge>}</div>
              <div className="mt-1"><ProbBar p={sp.belief} labelA="Reliable" labelB="Unreliable" /></div>
              <div className="muted mt-1 grid grid-cols-2 text-[12px] tabular-nums">
                <span>Capacity {k(sp.capacity)}</span>
                <span>Health {sp.health.toFixed(0)}/100</span>
                {c && <span>Price {rs(quotedPrice(game, sp.id))}</span>}
                {game.month > 3 && <span>P(financially strong) {pct(sp.finBelief)}</span>}
              </div>
              {sp.beliefHistory.length > 2 && (
                <Accordion title="Belief history">
                  <table className="tbl"><tbody>{sp.beliefHistory.map((h, i) => <tr key={i}><td>{h.label}</td><td>{pct(h.prior)} → <b>{pct(h.posterior)}</b></td></tr>)}</tbody></table>
                </Accordion>
              )}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function SCCharts({ game }: { game: SCState }) {
  const rows = game.months.map((r) => ({ m: `M${r.m}`, Purchase: r.costs.purchase + r.costs.legacy, Spot: r.costs.spot, Quality: r.costs.qualityFailure + r.costs.handling, Disruption: r.costs.disruption, Other: r.costs.holding + r.costs.bonuses + r.costs.expedite + r.costs.development - r.costs.penaltiesRecovered, fulfilment: r.fulfilment, otif: r.otif }));
  if (!rows.length) return null;
  return (
    <Accordion title="Cost and performance charts" defaultOpen={game.months.length >= 5} icon={<Eye size={15} />}>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <div className="mb-1 text-[13px] font-semibold">Monthly cost by component (₹ lakh)</div>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={rows}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="m" fontSize={11} />
                <YAxis fontSize={11} width={36} />
                <Tooltip formatter={(v: number) => lk(v, 1)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {['Purchase', 'Spot', 'Quality', 'Disruption', 'Other'].map((kk, i) => <Bar key={kk} dataKey={kk} stackId="a" fill={SERIES[i]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div>
          <div className="mb-1 text-[13px] font-semibold">Fulfilment and OTIF</div>
          <div className="h-56">
            <ResponsiveContainer>
              <LineChart data={rows}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="m" fontSize={11} />
                <YAxis fontSize={11} width={40} domain={[0.5, 1]} tickFormatter={(v) => pct(v)} />
                <Tooltip formatter={(v: number) => pct(v, 1)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line dataKey="fulfilment" name="Fulfilment" stroke={SERIES[3]} strokeWidth={2} />
                <Line dataKey="otif" name="OTIF" stroke={SERIES[0]} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <table className="tbl mt-3"><thead><tr><th>Month</th><th>Stage</th><th>Your decisions</th></tr></thead><tbody>{game.decisions.map((d) => <tr key={d.m}><td>M{d.m}</td><td>{d.stage}</td><td>{d.summary}</td></tr>)}</tbody></table>
    </Accordion>
  );
}
