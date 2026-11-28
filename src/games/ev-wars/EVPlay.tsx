import { useMemo, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from 'recharts';
import { Factory, Rocket, Gem, Coins, Shuffle, Repeat, ChevronRight, Eye, Lightbulb, Bot } from 'lucide-react';
import { useEV } from '../../store/gameStores';
import { useApp } from '../../store/appStore';
import { randomSeed } from '../../engines/rng';
import { shapley, checkCore } from '../../engines/cooperative';
import { PERSONALITY_INFO, DIFFICULTIES, type Difficulty } from '../../types/common';
import { Accordion, Badge, Callout, Confirm, KV, Panel, ProbBar, Stat, Term } from '../../components/common/ui';
import { GameTree } from '../../components/charts/GameTree';
import { PayoffMatrix } from '../../components/charts/PayoffMatrix';
import { GRID, SERIES } from '../../components/charts/theme';
import { cr, fmt, pct } from '../../utils/format';
import {
  applyDecision,
  bayesEvidence,
  createEVGame,
  DISRUPTION_INFO,
  effectiveMc,
  entryAnalysis,
  forecastQuarter,
  partnershipGame,
  playerSoftReference,
  previewState,
  maxOutputOf,
  PROFILES,
  rdMatrix,
  reportAccuracy,
  researchReport,
  stageOf,
  validateDecision,
  expectedA,
  type CapacityChoice,
  type DisruptionResponse,
  type EVDecision,
  type EVState,
  type ProfileId,
} from './engine';
import { EVReport } from './EVReport';

const PROFILE_ICON: Record<ProfileId, typeof Factory> = { established: Factory, startup: Rocket, premium: Gem, lowcost: Coins };
const cars = (q: number) => `${fmt(q * 100)} cars`;

export function EVPlay() {
  const game = useEV((s) => s.game);
  if (!game) return <EVSetup />;
  if (game.finished) return <EVReport game={game} />;
  return <EVQuarter game={game} />;
}

function EVSetup() {
  const setGame = useEV((s) => s.setGame);
  const last = useEV((s) => s.lastConfig);
  const setConfig = useEV((s) => s.setConfig);
  const [name, setName] = useState(last?.companyName ?? 'Your Motors');
  const [profile, setProfile] = useState<ProfileId>(last?.profile ?? 'established');
  const [difficulty, setDifficulty] = useState<Difficulty>(last?.difficulty ?? 'intermediate');
  const [nRivals, setNRivals] = useState<2 | 3>(last?.nRivals ?? 3);
  const [seed, setSeed] = useState<number>(last?.seed ?? 2026);
  const start = (sd: number) => {
    const cfg = { companyName: name.trim().slice(0, 28) || 'Your Motors', profile, difficulty, nRivals, seed: sd };
    setConfig(cfg);
    setGame(createEVGame(cfg));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Panel title="Set up your company" sub="You are the CEO of a carmaker entering India's electric vehicle market. Ten quarters, three rivals, one goal: build lasting company value.">
        <label className="label block">
          Company name
          <input className="field mt-1 max-w-sm" value={name} maxLength={28} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="label mt-4 mb-2">Company profile</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {PROFILES.map((p) => {
            const I = PROFILE_ICON[p.id];
            return (
              <button key={p.id} className="choice" aria-pressed={profile === p.id} onClick={() => setProfile(p.id)}>
                <div className="flex items-center gap-2 text-[15px] font-bold"><I size={18} className="accent-text" />{p.label}</div>
                <p className="muted mt-1 text-[13px]">{p.blurb}</p>
                <p className="mt-1.5 text-[12.5px]"><span className="font-semibold text-good">Strengths:</span> {p.strengths}</p>
                <p className="text-[12.5px]"><span className="font-semibold text-bad">Weaknesses:</span> {p.weaknesses}</p>
                <div className="muted mt-1.5 grid grid-cols-2 gap-x-3 text-[12px] tabular-nums">
                  <span>Cash {cr(p.cash)}</span>
                  <span>Unit cost ₹{p.mc} lakh</span>
                  <span>Plant {cars(p.baseCapacity)}/qtr</span>
                  <span>Quality {p.quality.toFixed(2)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </Panel>
      <div className="space-y-4">
        <Panel title="Difficulty">
          <div className="space-y-2">
            {DIFFICULTIES.map((d) => (
              <button key={d.id} className="choice w-full" aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}>
                <div className="text-[14px] font-bold">{d.label}</div>
                <div className="muted text-[12.5px]">{d.blurb}</div>
              </button>
            ))}
          </div>
          <label className="label mt-3 block">
            Number of rivals
            <select className="field mt-1" value={nRivals} onChange={(e) => setNRivals(Number(e.target.value) as 2 | 3)}>
              <option value={3}>Three rivals</option>
              <option value={2}>Two rivals</option>
            </select>
          </label>
          <label className="label mt-3 block">
            Scenario seed <span className="muted font-normal">(same seed = same market, rivals and events)</span>
            <input className="field mt-1" type="number" value={seed} onChange={(e) => setSeed(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
          </label>
          <div className="mt-4 flex flex-col gap-2">
            <button className="btn-primary" onClick={() => start(seed)}>Start with seed {seed}<ChevronRight size={16} /></button>
            <button className="btn-ghost" onClick={() => { const s = randomSeed(); setSeed(s); start(s); }}><Shuffle size={15} />Start a random scenario</button>
          </div>
        </Panel>
        <Callout tone="info">All companies, prices and market data are fictional and synthetic. They illustrate the strategic logic, not real firms.</Callout>
      </div>
    </div>
  );
}

function useHintsOn() {
  return useApp((s) => s.hints);
}

function EVQuarter({ game }: { game: EVState }) {
  const setGame = useEV((s) => s.setGame);
  const hintsOn = useHintsOn();
  const setHints = useApp((s) => s.setHints);
  const q = game.quarter;
  const st = stageOf(q);
  const [draft, setDraft] = useState<EVDecision>({});
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = game.firms[0];
  const prev = useMemo(() => previewState(game, draft), [game, draft]);
  const pMe = prev.firms[0];
  const maxQ = maxOutputOf(pMe);
  const ref = st.phase === 'bertrand' && pMe.entered ? playerSoftReference(prev) : null;
  const d: EVDecision = { ...draft, quantity: st.phase === 'cournot' ? Math.min(draft.quantity ?? Math.round(maxQ * 0.8), maxQ) : undefined, price: st.phase === 'bertrand' ? draft.price ?? (ref ? Math.round(ref.nash * 10) / 10 : 15) : undefined };
  const fc = useMemo(() => forecastQuarter(game, d), [game, JSON.stringify(d)]); // eslint-disable-line react-hooks/exhaustive-deps
  const irreversible = q === 1 || q === 2 || q === 4 || q === 8 || (q === 9 && d.disruption === 'downsize');
  const submit = () => {
    const err = validateDecision(game, d);
    if (err) return setError(err);
    setError(null);
    try {
      setGame(applyDecision(game, d));
      setDraft({});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const lastRec = game.history[game.history.length - 1];
  const myLast = lastRec?.firms.find((f) => f.id === 'you');
  const cum = game.history.reduce((a, r) => a + (r.firms.find((f) => f.id === 'you')?.profit ?? 0), 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        <Stat label="Cash" value={cr(me.cash)} tone={me.cash < 0 ? 'bad' : undefined} hint="Cash after all costs. Negative cash is a credit line costing 3% per quarter." />
        <Stat label="Cumulative profit" value={cr(cum)} tone={cum < 0 ? 'bad' : cum > 0 ? 'good' : undefined} />
        <Stat label="Capacity" value={cars(me.capacity)} sub={me.outsourceCap > 0 ? `+${cars(me.outsourceCap)} outsourced` : undefined} />
        <Stat label="Unit cost" value={`₹${effectiveMc(me).toFixed(2)} L`} sub="per car" />
        <Stat label="Last market share" value={myLast ? pct(myLast.share, 1) : '—'} />
        <Stat label="Last utilisation" value={myLast && myLast.capacity > 0 ? pct(myLast.sales / myLast.capacity) : '—'} />
        <Stat label="Quarter" value={`${q} of 10`} sub={st.phase === 'cournot' ? 'Output competition' : 'Price competition'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          {lastRec && <LastQuarter game={game} />}
          <Panel
            title={<span className="wide text-[19px]">Q{q}: {st.title}</span>}
            sub={st.summary}
            actions={<div className="flex flex-wrap gap-1">{st.concepts.slice(0, 3).map((c) => <Badge key={c} tone="accent">{c}</Badge>)}</div>}
          >
            <div className="space-y-5">
              {q === 1 && <EntryDecision game={game} draft={draft} setDraft={setDraft} />}
              {q === 2 && <CapacityDecision game={game} draft={draft} setDraft={setDraft} />}
              {q === 4 && <RDDecision game={game} draft={draft} setDraft={setDraft} />}
              {q === 5 && <IntelDecision game={game} draft={draft} setDraft={setDraft} />}
              {q === 8 && <AllianceDecision game={game} draft={draft} setDraft={setDraft} />}
              {q === 9 && <DisruptionDecision game={game} draft={draft} setDraft={setDraft} />}
              {q === 10 && <Callout tone="warn" title="This is the last quarter">There is no future quarter in which rivals could reward or punish you. Backward induction predicts cooperation unravels in a known final round. Will your rivals reason that way?</Callout>}
              {st.phase === 'cournot' ? (
                pMe.entered ? (
                  <QuantityDecision game={game} prev={prev} value={d.quantity ?? 0} max={maxQ} onChange={(v) => setDraft({ ...draft, quantity: v })} fc={fc} />
                ) : (
                  <Callout tone="info">You are not selling cars this quarter (delayed entry). You will still observe the market and its prices.</Callout>
                )
              ) : (
                ref && <PriceDecision game={game} prev={prev} value={d.price ?? ref.nash} onChange={(v) => setDraft({ ...draft, price: v })} fc={fc} refs={ref} />
              )}
              {hintsOn && <Hint game={game} />}
              {error && <Callout tone="bad">{error}</Callout>}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
                <label className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={hintsOn} onChange={(e) => setHints(e.target.checked)} />
                  Show strategic hints
                </label>
                <button className="btn-primary px-5 py-2.5 text-[15px]" onClick={() => (irreversible && !validateDecision(game, d) ? setConfirm(true) : submit())}>
                  Submit Q{q} decisions<ChevronRight size={16} />
                </button>
              </div>
            </div>
          </Panel>
          <Charts game={game} />
        </div>
        <aside className="space-y-4">
          <Rivals game={game} />
          <EventLog game={game} />
          <AIExplainer game={game} />
        </aside>
      </div>
      <Confirm open={confirm} title="Confirm an irreversible decision" body={<>This decision commits money or capacity that cannot be recovered later. Your choices: <b>{summary(d, q)}</b>.</>} confirmLabel="Commit and submit" onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); submit(); }} />
    </div>
  );
}

function summary(d: EVDecision, q: number) {
  const parts: string[] = [];
  if (q === 1) parts.push(`entry: ${d.entry ?? '—'}`);
  if (q === 2) parts.push(`capacity: ${d.capacity ?? '—'}`);
  if (q === 4) parts.push(`R&D: ${d.rd ?? '—'}`);
  if (q === 8) parts.push(`alliance: ${d.partnership?.mode ?? '—'}`);
  if (q === 9) parts.push(`response: ${d.disruption ?? '—'}`);
  if (d.quantity !== undefined) parts.push(`output ${cars(d.quantity)}`);
  if (d.price !== undefined) parts.push(`price ₹${d.price.toFixed(2)} lakh`);
  return parts.join(', ');
}

type DP = { game: EVState; draft: EVDecision; setDraft: (d: EVDecision) => void };

function EntryDecision({ game, draft, setDraft }: DP) {
  const prof = PROFILES.find((p) => p.id === game.config.profile)!;
  const [assume, setAssume] = useState<0 | 70>(0);
  const an = useMemo(() => entryAnalysis(game, assume), [game, assume]);
  const opts = [
    { id: 'large' as const, title: 'Large-scale entry', text: `Build ${cars(prof.baseCapacity + 20)}/quarter of capacity now. Costs ${cr(40 + 20 * game.config.capexPerUnit)} (half recoverable as plant value).`, note: 'A big, visible commitment.' },
    { id: 'pilot' as const, title: 'Pilot entry', text: `Start small with ${cars(Math.round(prof.baseCapacity * 0.6))}/quarter. Costs ${cr(30)}.`, note: 'Cheap and flexible, but easy to push around.' },
    { id: 'delay' as const, title: 'Delay entry', text: `Sit out this quarter and enter next quarter with ${cars(Math.round(prof.baseCapacity * 0.8))} and cheaper next-gen tech (unit cost −₹0.4 lakh). Costs ${cr(30)} next quarter.`, note: 'Watch first — but rivals get a head start.' },
  ];
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Vahan Motors, the incumbent, has said it will flood the market if you enter. Is that threat believable? <Term tip="A threat is credible only if carrying it out would be in the threatener's own interest at the moment it has to act.">Credible threats</Term> are the key idea here.</p>
      <div className="grid gap-2 md:grid-cols-3">
        {opts.map((o) => (
          <button key={o.id} className="choice" aria-pressed={draft.entry === o.id} onClick={() => setDraft({ ...draft, entry: o.id })}>
            <div className="text-[14.5px] font-bold">{o.title}</div>
            <p className="mt-1 text-[12.5px] leading-snug">{o.text}</p>
            <p className="muted mt-1 text-[12px]">{o.note}</p>
          </button>
        ))}
      </div>
      <Accordion title="Think it through with a game tree (hypothetical payoffs)" icon={<Eye size={15} />}>
        <p className="mb-2 text-[13px]">Payoffs (₹ crore, quarters 1–2) are computed from the market model using forecast demand. Vahan's true motives are hidden. Explore both assumptions:</p>
        <div className="mb-2 flex gap-2">
          <button className="btn-ghost" aria-pressed={assume === 0} onClick={() => setAssume(0)}>Vahan cares only about profit</button>
          <button className="btn-ghost" aria-pressed={assume === 70} onClick={() => setAssume(70)}>Vahan values a tough reputation (+₹70 cr if it fights)</button>
        </div>
        <GameTree root={an.tree} playerNames={['You', 'Vahan']} />
        <p className="muted mt-2 text-[12.5px]">Solved by backward induction: first find Vahan's best reply at each of its decision points, then pick your best option given those replies.</p>
      </Accordion>
    </div>
  );
}

function CapacityDecision({ game, draft, setDraft }: DP) {
  const k = game.config.capexPerUnit;
  const opts: { id: CapacityChoice; title: string; text: string }[] = [
    { id: 'aggressive', title: 'Aggressive expansion', text: `+${cars(25)} capacity for ${cr(25 * k)}. Lowers unit cost through scale; pre-empts rivals.` },
    { id: 'moderate', title: 'Moderate expansion', text: `+${cars(12)} for ${cr(12 * k)}.` },
    { id: 'flexible', title: 'Flexible outsourcing', text: `No plant. Contract up to ${cars(20)}/quarter from a partner at +₹2 lakh per car, ${cr(8)} fee per quarter.` },
    { id: 'limited', title: 'Limited expansion', text: `+${cars(5)} for ${cr(5 * k)}.` },
    { id: 'none', title: 'No expansion', text: 'Keep cash. Spot outsourcing beyond capacity costs +₹4 lakh per car (max 500 cars).' },
  ];
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Capacity is a <Term tip="An irreversible action that changes what you will want to do later — and therefore what rivals expect you to do.">strategic commitment</Term>. Every 100 cars of capacity also costs ₹0.8 crore per quarter to maintain, whether you use it or not.</p>
      {game.entry?.choice === 'delay' && <Callout tone="info">You delayed entry, so you enter now with your base plant ({cars(Math.round(PROFILES.find((p) => p.id === game.config.profile)!.baseCapacity * 0.8))}), plus whatever you add below.</Callout>}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {opts.map((o) => (
          <button key={o.id} className="choice" aria-pressed={draft.capacity === o.id} onClick={() => setDraft({ ...draft, capacity: o.id })}>
            <div className="text-[14px] font-bold">{o.title}</div>
            <p className="mt-1 text-[12.5px] leading-snug">{o.text}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function RDDecision({ game, draft, setDraft }: DP) {
  const m = useMemo(() => rdMatrix(game), [game]);
  const showAnalysis = game.config.difficulty === 'beginner';
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Next-generation battery R&D costs {cr(90)} and succeeds 75% of the time (quality +0.25, unit cost −₹0.35 lakh from Q6). {m.colPlayer} faces the same choice at the same time. The matrix shows expected net gains (₹ crore, Q6–Q10) from the market model.</p>
      <PayoffMatrix game={m} showAnalysis={showAnalysis} />
      {!showAnalysis && <p className="muted text-[12.5px]">Look for a dominant strategy: is one row better for you whatever the column player does? The full analysis appears after you decide.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <button className="choice" aria-pressed={draft.rd === 'invest'} onClick={() => setDraft({ ...draft, rd: 'invest' })}><b>Invest {cr(90)}</b><p className="muted text-[12.5px]">Higher quality and lower cost if it works.</p></button>
        <button className="choice" aria-pressed={draft.rd === 'hold'} onClick={() => setDraft({ ...draft, rd: 'hold' })}><b>Hold</b><p className="muted text-[12.5px]">Keep the cash; risk falling behind.</p></button>
      </div>
    </div>
  );
}

function IntelDecision({ game, draft, setDraft }: DP) {
  const bought = !!draft.buyResearch;
  const ev = bayesEvidence(game, bought);
  const beginner = game.config.difficulty === 'beginner';
  const est = draft.beliefLowCost ?? 0.5;
  return (
    <div className="space-y-3">
      <p className="text-[14px]">VoltRide is either a <b>low-cost</b> or a <b>high-cost</b> producer (prior: 50/50). Its type affects how low it can price. Use the evidence and <Term tip="Posterior = Likelihood × Prior ÷ Evidence. Evidence that is much more likely under one type shifts beliefs towards that type.">Bayes' rule</Term> to update your belief.</p>
      <table className="tbl">
        <thead><tr><th>Evidence</th><th>If low-cost, expected</th><th>If high-cost, expected</th><th>Observed</th><th>Likelihood ratio (low : high)</th></tr></thead>
        <tbody>
          {ev.steps.map((s, i) => (
            <tr key={i}>
              <td>{s.label}</td>
              <td>{s.expLow !== undefined ? cars(s.expLow) : `${(s.likLow * 100).toFixed(0)}%`}</td>
              <td>{s.expHigh !== undefined ? cars(s.expHigh) : `${(s.likHigh * 100).toFixed(0)}%`}</td>
              <td>{s.observed !== undefined ? cars(s.observed) : '—'}</td>
              <td className="font-semibold">{s.likHigh > 0 ? `${(s.likLow / s.likHigh).toFixed(2)} : 1` : '∞'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted text-[12.5px]">Output evidence uses the model: each type would best-respond differently to the same market; actual output adds random execution noise (±6%), so the likelihood is a normal density.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-ghost" disabled={bought} onClick={() => setDraft({ ...draft, buyResearch: true })}>{bought ? 'Market research purchased' : `Buy market research (${cr(15)})`}</button>
        <span className="muted text-[12.5px]">Report accuracy: {(reportAccuracy(game.config.difficulty) * 100).toFixed(0)}% (it is right that often, whichever type VoltRide is).</span>
      </div>
      {bought && <Callout tone="info">Report: VoltRide looks <b>{researchReport(game) === 'low' ? 'LOW' : 'HIGH'}-cost</b>.</Callout>}
      <div>
        <label className="label">Your belief that VoltRide is low-cost: {(est * 100).toFixed(0)}%</label>
        <input type="range" min={0} max={1} step={0.01} value={est} onChange={(e) => setDraft({ ...draft, beliefLowCost: Number(e.target.value) })} className="w-full" />
        <ProbBar p={est} labelA="Low-cost" labelB="High-cost" />
      </div>
      {beginner && <Callout tone="hint">Beginner aid — the Bayesian posterior given this evidence is <b>{(ev.posterior * 100).toFixed(1)}%</b> low-cost.</Callout>}
    </div>
  );
}

function AllianceDecision({ game, draft, setDraft }: DP) {
  const { game: g } = useMemo(() => partnershipGame(game), [game]);
  const phi = useMemo(() => shapley(g), [g]);
  const mode = draft.partnership?.mode ?? 'grand';
  const maskOf = { grand: 7, pairA: 3, pairB: 5, alone: 1 }[mode];
  const myShare = draft.partnership?.myShare ?? (mode === 'grand' ? Math.round(phi[0]) : Math.round((g.v[maskOf] + g.v[1] - (mode === 'pairA' ? g.v[2] : g.v[4])) / 2));
  const set = (m: typeof mode, share?: number) => setDraft({ ...draft, partnership: { mode: m, myShare: share ?? myShare } });
  const live = game.config.difficulty === 'beginner' || game.config.difficulty === 'intermediate';
  // stability preview for the grand alliance (public information)
  const proposal = mode === 'grand' ? (() => {
    const rem = g.v[7] - myShare;
    const w1 = Math.max(0.01, phi[1]);
    const w2 = Math.max(0.01, phi[2]);
    return [myShare, (rem * w1) / (w1 + w2), (rem * w2) / (w1 + w2)];
  })() : null;
  const chk = proposal ? checkCore(g, proposal) : null;
  const rows: [string, number][] = [['You alone', g.v[1]], [g.players[1], g.v[2]], [g.players[2], g.v[4]], [`You + ${g.players[1]}`, g.v[3]], [`You + ${g.players[2]}`, g.v[5]], [`${g.players[1]} + ${g.players[2]}`, g.v[6]], ['All three', g.v[7]]];
  return (
    <div className="space-y-3">
      <p className="text-[14px]">A shared fast-charging network creates more value together. The table is the <Term tip="The value v(S) each group S can create on its own. It defines a cooperative game.">characteristic function</Term> (₹ crore, present value). Members also gain a brand halo for the rest of the game.</p>
      <div className="grid gap-4 md:grid-cols-2">
        <table className="tbl">
          <thead><tr><th>Coalition</th><th>Value</th></tr></thead>
          <tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td className="font-semibold">{cr(v)}</td></tr>)}</tbody>
        </table>
        <div className="subpanel p-3 text-[13px]">
          <div className="mb-1 font-semibold">Shapley value (average marginal contribution)</div>
          {g.players.map((p, i) => <KV key={p} k={p} v={cr(phi[i], 1)} />)}
          <p className="muted mt-2 text-[12px]">Partners compare your proposal with what they could earn without you.</p>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        {(['grand', 'pairA', 'pairB', 'alone'] as const).map((m) => (
          <button key={m} className="choice" aria-pressed={mode === m} onClick={() => set(m, m === 'alone' ? g.v[1] : undefined)}>
            <b className="text-[13.5px]">{m === 'grand' ? 'Grand alliance' : m === 'pairA' ? `Pair with ${g.players[1]}` : m === 'pairB' ? `Pair with ${g.players[2]}` : 'Build alone'}</b>
          </button>
        ))}
      </div>
      {mode !== 'alone' && (
        <div>
          <label className="label">Your requested share: {cr(myShare, 1)} of {cr(g.v[maskOf])}</label>
          <input type="range" min={0} max={g.v[maskOf]} step={1} value={myShare} onChange={(e) => set(mode, Number(e.target.value))} className="w-full" />
          {mode === 'grand' && <p className="muted text-[12.5px]">The remainder is split between partners in proportion to their Shapley values.</p>}
        </div>
      )}
      {live && chk && (
        <Callout tone={chk.inCore ? 'good' : 'warn'} title={chk.inCore ? 'Stable: this split is in the Core' : 'Unstable: some group could do better on its own'}>
          {chk.inCore ? 'No coalition can earn more by breaking away.' : chk.blocking.map((b) => `${[0, 1, 2].filter((i) => b.mask & (1 << i)).map((i) => (i === 0 ? 'You' : g.players[i])).join(' + ')} would gain ${cr(b.excess, 1)}`).join('; ')}
        </Callout>
      )}
    </div>
  );
}

function DisruptionDecision({ game, draft, setDraft }: DP) {
  const kind = game.disruption?.kind ?? game.scenario.event;
  const info = DISRUPTION_INFO[kind];
  const opts: { id: DisruptionResponse; title: string; text: string }[] = [
    { id: 'none', title: 'Stay the course', text: 'No extra spending.' },
    { id: 'mitigate', title: 'Mitigate (₹30 cr)', text: info.mitigation },
    { id: 'downsize', title: 'Downsize capacity', text: 'Sell 25% of your plant at 40% of its cost; cuts fixed costs.' },
    { id: 'marketing', title: 'Brand campaign (₹25 cr)', text: 'Brand strength +0.15 for the remaining quarters.' },
  ];
  return (
    <div className="space-y-3">
      <Callout tone="warn" title={info.title}>{info.text}</Callout>
      <div className="grid gap-2 sm:grid-cols-2">
        {opts.map((o) => (
          <button key={o.id} className="choice" aria-pressed={draft.disruption === o.id} onClick={() => setDraft({ ...draft, disruption: o.id })}>
            <b className="text-[14px]">{o.title}</b>
            <p className="mt-1 text-[12.5px]">{o.text}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function QuantityDecision({ game, prev, value, max, onChange, fc }: { game: EVState; prev: EVState; value: number; max: number; onChange: (v: number) => void; fc: ReturnType<typeof forecastQuarter> }) {
  const me = prev.firms[0];
  const a = expectedA(game, game.quarter);
  const b = game.config.b;
  const c = effectiveMc(me);
  const rivalsQ = fc ? fc.rivalActions.reduce((s, r) => s + r.value, 0) : 0;
  const curve = Array.from({ length: 41 }, (_, i) => {
    const Qm = (i / 40) * Math.max(250, rivalsQ * 1.6);
    const br = Math.min(max, Math.max(0, (a - c - b * Qm) / (2 * b)));
    return { Qm: Math.round(Qm), br };
  });
  return (
    <div className="space-y-3">
      <div>
        <label className="label">Production this quarter: <span className="accent-text">{cars(value)}</span> <span className="muted font-normal">(max {cars(max)}{me.outsourceCap > 0 ? ' incl. outsourcing' : ''})</span></label>
        <input type="range" min={0} max={max} step={0.5} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" />
        <p className="muted text-[12.5px]">Market price is set by <b>total</b> output: P = {a.toFixed(1)} − {b} × Q (₹ lakh, Q in hundreds of cars). Rivals choose at the same time.</p>
      </div>
      {fc && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="subpanel p-3">
            <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-warn"><Eye size={14} />Forecast (not the result)</div>
            <KV k="Expected market price" v={`₹${fc.marketPrice.toFixed(2)} lakh`} />
            <KV k="Expected operating profit" v={cr(fc.profit, 1)} />
            <KV k="Best response to forecast" v={cars(fc.bestResponse)} />
            <p className="muted mt-1 text-[11.5px] leading-snug">{fc.assumption}</p>
          </div>
          <div className="h-48">
            <ResponsiveContainer>
              <LineChart data={curve} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="Qm" type="number" fontSize={11} label={{ value: 'Rivals\' total output (×100)', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis fontSize={11} width={34} />
                <Tooltip formatter={(v: number) => cars(v)} labelFormatter={(v) => `Rivals: ${cars(Number(v))}`} />
                <Line dataKey="br" name="Your best response" stroke={SERIES[0]} dot={false} strokeWidth={2} />
                <ReferenceDot x={Math.round(rivalsQ)} y={value} r={5} fill={SERIES[1]} stroke="white" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

function PriceDecision({ game, prev, value, onChange, fc, refs }: { game: EVState; prev: EVState; value: number; onChange: (v: number) => void; fc: ReturnType<typeof forecastQuarter>; refs: { nash: number; soft: number; markup: number } }) {
  const me = prev.firms[0];
  const c = effectiveMc(me);
  const lo = Math.round(c * 10) / 10;
  const hi = Math.round((c + 10) * 10) / 10;
  const curve = useMemo(() => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const p = lo + ((hi - lo) * i) / 24;
      const f = forecastQuarter(game, { price: p, ...(game.quarter === 8 ? { partnership: { mode: 'alone' as const, myShare: 0 } } : {}), ...(game.quarter === 9 ? { disruption: 'none' as const } : {}) });
      pts.push({ p: Math.round(p * 100) / 100, profit: f?.profit ?? 0 });
    }
    return pts;
  }, [game, lo, hi]);
  return (
    <div className="space-y-3">
      <div>
        <label className="label">Your price: <span className="accent-text">₹{value.toFixed(2)} lakh</span> per car <span className="muted font-normal">(unit cost ₹{c.toFixed(2)} lakh)</span></label>
        <input type="range" min={lo} max={hi} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" />
        <div className="mt-1 flex flex-wrap gap-2 text-[12.5px]">
          <button className="btn-quiet px-2 py-1" onClick={() => onChange(Math.round(refs.nash * 100) / 100)}>Static equilibrium price ₹{refs.nash.toFixed(2)}</button>
          <button className="btn-quiet px-2 py-1" onClick={() => onChange(Math.round(refs.soft * 100) / 100)}>Price-discipline reference ₹{refs.soft.toFixed(2)}</button>
        </div>
        <p className="muted text-[12.5px]">Pricing below ₹{(refs.soft - 0.15 * refs.markup).toFixed(2)} counts as undercutting. Rivals see your price and react next quarter. No communication or agreement takes place — explicit price-fixing is illegal under India's Competition Act, 2002.</p>
      </div>
      {fc && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="subpanel p-3">
            <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-warn"><Eye size={14} />Forecast (not the result)</div>
            <KV k="Expected sales" v={cars(fc.sales)} />
            <KV k="Expected operating profit" v={cr(fc.profit, 1)} />
            <KV k="Best response to forecast" v={`₹${fc.bestResponse.toFixed(2)} lakh`} />
            <p className="muted mt-1 text-[11.5px] leading-snug">{fc.assumption}</p>
          </div>
          <div className="h-48">
            <ResponsiveContainer>
              <LineChart data={curve} margin={{ left: 0, right: 10, top: 5, bottom: 18 }}>
                <CartesianGrid stroke={GRID} />
                <XAxis dataKey="p" type="number" domain={[lo, hi]} fontSize={11} label={{ value: 'Your price (₹ lakh)', position: 'insideBottom', offset: -8, fontSize: 11 }} />
                <YAxis fontSize={11} width={40} />
                <Tooltip formatter={(v: number) => cr(v, 1)} labelFormatter={(v) => `Price ₹${Number(v).toFixed(2)}`} />
                <Line dataKey="profit" name="Forecast profit" stroke={SERIES[0]} dot={false} strokeWidth={2} />
                <ReferenceLine x={value} stroke={SERIES[1]} />
                <ReferenceLine x={refs.soft - 0.15 * refs.markup} stroke="#B42318" strokeDasharray="4 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

function Hint({ game }: { game: EVState }) {
  const q = game.quarter;
  const d = game.config.difficulty;
  const detail = d === 'beginner' || d === 'intermediate';
  const hints: Record<number, string> = {
    1: detail ? 'Ask what Vahan would actually do after you enter. Flooding the market hurts Vahan too. Does a large plant make fighting more or less painful for Vahan?' : 'Would carrying out the threat be in Vahan\'s interest once you are in?',
    2: detail ? 'Capacity you cannot sell still costs money every quarter. Compare expected demand with what rivals are building.' : 'Commitment versus flexibility.',
    3: detail ? 'Your best output falls as rivals produce more. The chart shows your best response curve — producing far above it lowers the price for everyone, including you.' : 'Best-respond to what rivals are likely to produce.',
    4: detail ? 'Check each column: is "Invest" better for you whatever your rival does? If so, it is a dominant strategy.' : 'Look for dominance.',
    5: detail ? 'Output that is far more likely under one cost type is strong evidence. A report that is right 80% of the time multiplies the odds by 4.' : 'Use likelihood ratios.',
    6: detail ? 'Rivals that reciprocate keep prices up if you do. Undercutting gains this quarter but may trigger a price war.' : 'Weigh today\'s gain against future retaliation.',
    7: detail ? 'Watch how rivals responded to your last price — are they reciprocating?' : 'Reputation compounds.',
    8: detail ? 'Partners will not accept less than they could earn together without you. Start from the Shapley value and check stability.' : 'Fair share vs stable share.',
    9: detail ? 'Your options depend on earlier commitments. Mitigation is worth it only if it saves more than it costs over two quarters.' : 'Respond within your commitments.',
    10: detail ? 'In the final round there is no future to protect — for you or your rivals.' : 'Think backwards from the end.',
  };
  return <Callout tone="hint" title="Strategic hint">{hints[q]}</Callout>;
}

function LastQuarter({ game }: { game: EVState }) {
  const [reveal, setReveal] = useState(false);
  const r = game.history[game.history.length - 1];
  const me = r.firms.find((f) => f.id === 'you')!;
  const names = Object.fromEntries(game.firms.map((f) => [f.id, f.name]));
  const regret = r.playerBRProfit - me.profit;
  return (
    <Panel title={`Q${r.q} results`} sub={r.phase === 'cournot' ? `Demand turned out ${r.demandParam >= r.expectedDemandParam ? 'stronger' : 'weaker'} than forecast (a = ${r.demandParam.toFixed(1)} vs ${r.expectedDemandParam.toFixed(1)}).` : `Market size ${fmt(r.demandParam * 100)} potential buyers (forecast ${fmt(r.expectedDemandParam * 100)}).`}
      actions={<button className="btn-ghost" onClick={() => setReveal((v) => !v)}><Eye size={15} />{reveal ? 'Hide' : 'Reveal'} equilibrium</button>}>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Company</th><th>{r.phase === 'cournot' ? 'Output' : 'Price'}</th><th>Sales</th><th>Share</th><th>Profit</th><th>Cash</th></tr></thead>
          <tbody>
            {r.firms.filter((f) => f.sales > 0 || f.id === 'you').map((f) => (
              <tr key={f.id} className={f.id === 'you' ? 'font-semibold' : ''}>
                <td>{names[f.id] ?? f.id}</td>
                <td>{r.phase === 'cournot' ? cars(f.quantity) : `₹${f.price.toFixed(2)} L`}</td>
                <td>{cars(f.sales)}</td>
                <td>{pct(f.share, 1)}</td>
                <td className={f.profit < 0 ? 'text-bad' : ''}>{cr(f.profit, 1)}</td>
                <td>{cr(f.cash)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r.phase === 'cournot' && <p className="muted mt-1 text-[12.5px]">Market price: ₹{r.marketPrice.toFixed(2)} lakh per car.</p>}
      {reveal && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="subpanel p-3 text-[13px]">
            <div className="mb-1 font-semibold">Theoretical benchmarks</div>
            <KV k={`Static Nash ${r.phase === 'cournot' ? 'output' : 'price'}`} v={r.phase === 'cournot' ? cars(r.playerNashAction) : `₹${r.playerNashAction.toFixed(2)}`} />
            <KV k="Profit if everyone played Nash" v={cr(r.playerNashProfit, 1)} />
            <KV k="Best response to rivals' ACTUAL moves" v={r.phase === 'cournot' ? cars(r.playerBRAction) : `₹${r.playerBRAction.toFixed(2)}`} />
            <KV k="Best-response profit" v={cr(r.playerBRProfit, 1)} />
            <KV k="Your regret (holding rivals fixed)" v={cr(regret, 1)} />
          </div>
          <div className="text-[13px] leading-relaxed">
            <p>The <b>Nash</b> benchmark assumes every firm best-responds to every other at expected demand. The <b>best response</b> uses what rivals actually did — information you did not have when deciding — so regret measures hindsight, not a mistake.</p>
            {r.phase === 'bertrand' && <p className="mt-1">You {r.playerCooperated ? 'kept' : 'broke'} price discipline (reference ₹{r.playerSoftRef?.toFixed(2)}).</p>}
          </div>
        </div>
      )}
      {r.q === 1 && game.entry && reveal && game.entry.choice !== 'delay' && (
        <div className="mt-3">
          <div className="mb-1 text-[13px] font-semibold">Entry game with Vahan's actual (hidden) reputation value</div>
          <GameTree root={entryAnalysis({ ...game, history: [], quarter: 1, firms: game.firms }, game.firms.find((f) => f.id === 'vahan')!.reputationValue).tree} playerNames={['You', 'Vahan']} />
          <p className="muted text-[12.5px]">Vahan chose to {game.entry.response}{game.entry.rational ? ', its subgame-perfect reply.' : ' — not its profit-maximising reply (a behavioural reaction).'}</p>
        </div>
      )}
      {r.q === 4 && game.rdGame && reveal && (
        <div className="mt-3">
          <PayoffMatrix game={game.rdGame.matrix} highlight={[game.rdGame.player === 'invest' ? 0 : 1, game.rdGame.rival === 'invest' ? 0 : 1]} />
        </div>
      )}
    </Panel>
  );
}

function Rivals({ game }: { game: EVState }) {
  const last = game.history[game.history.length - 1];
  return (
    <Panel title="Competitor intelligence" sub="What you can observe. Rival costs and strategies are hidden until the end.">
      <div className="space-y-2.5">
        {game.firms.filter((f) => !f.isHuman).map((f) => {
          const r = last?.firms.find((x) => x.id === f.id);
          return (
            <div key={f.id} className="subpanel p-2.5">
              <div className="flex items-baseline justify-between">
                <span className="text-[14px] font-bold">{f.name}</span>
                <span className="muted text-[12px]">{f.profile === 'incumbent' ? 'Incumbent' : f.profile === 'entrant' ? 'New entrant' : 'Challenger'}</span>
              </div>
              <div className="muted mt-0.5 grid grid-cols-2 gap-x-2 text-[12px] tabular-nums">
                <span>Capacity {cars(f.capacity)}</span>
                <span>Quality {f.quality.toFixed(2)}</span>
                {r && <span>Last {last.phase === 'cournot' ? `output ${cars(r.quantity)}` : `price ₹${r.price.toFixed(2)}`}</span>}
                {r && <span>Share {pct(r.share)}</span>}
                <span>R&D: {f.rd === 'none' ? 'none' : f.rd === 'pending' ? 'in progress' : f.rd}</span>
                {f.partner && <span className="text-good">In alliance</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function EventLog({ game }: { game: EVState }) {
  const items = game.log.slice(-8).reverse();
  return (
    <Panel title="Recent events">
      <ul className="space-y-2 text-[13px]">
        {items.map((l, i) => (
          <li key={i} className="flex gap-2">
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${l.kind === 'good' ? 'bg-good' : l.kind === 'bad' ? 'bg-bad' : l.kind === 'event' ? 'bg-warn' : 'bg-ink/30'}`} />
            <span><b className="tabular-nums">Q{l.q}</b> {l.text}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AIExplainer({ game }: { game: EVState }) {
  const adaptive = game.firms.filter((f) => !f.isHuman && f.personality === 'adaptive');
  return (
    <Accordion title="How the computer opponents think" icon={<Bot size={15} />}>
      <div className="space-y-2 text-[13px]">
        <p>Each rival has a hidden strategy drawn from this list (set by difficulty). Only the <b>Adaptive AI Strategist</b> genuinely learns; the others follow fixed rules.</p>
        <ul className="space-y-1">
          {Object.entries(PERSONALITY_INFO).filter(([k]) => k !== 'behavioural' || true).map(([k, v]) => (
            <li key={k}><b>{v.label}</b>{v.learning ? <Badge tone="accent">learning</Badge> : null} — <span className="muted">{v.description}</span></li>
          ))}
        </ul>
        <p>Opponents never see your current move: they decide from past observations, public market data and their own private costs.</p>
        {adaptive.length > 0 && game.history.length > 0 && (
          <div className="subpanel p-2.5">
            <div className="mb-1 font-semibold">A learning rival is in this market</div>
            {adaptive.map((f) => {
              const preds = f.learner.predictions.filter((p) => p.actual !== '?');
              const acc = preds.length ? preds.filter((p) => p.correct).length / preds.length : null;
              return <p key={f.id} className="muted text-[12.5px]">It has made {preds.length} predictions of your behaviour{acc !== null ? `, ${(acc * 100).toFixed(0)}% accurate so far` : ''}. Its identity and beliefs are revealed in the final report.</p>;
            })}
          </div>
        )}
      </div>
    </Accordion>
  );
}

function Charts({ game }: { game: EVState }) {
  if (game.history.length < 1) return null;
  const ids = game.firms.map((f) => f.id);
  const names = Object.fromEntries(game.firms.map((f) => [f.id, f.short === 'YOU' ? 'You' : f.name.split(' ')[0]]));
  const data = game.history.map((r) => ({
    q: `Q${r.q}`,
    ...Object.fromEntries(r.firms.map((f) => [`${f.id}_profit`, f.profit])),
    ...Object.fromEntries(r.firms.map((f) => [`${f.id}_share`, f.share])),
    ...Object.fromEntries(r.firms.map((f) => [`${f.id}_price`, f.sales > 0 ? f.price : null])),
  }));
  const util = game.history.map((r) => {
    const m = r.firms.find((f) => f.id === 'you')!;
    return { q: `Q${r.q}`, capacity: m.capacity, sales: m.sales };
  });
  return (
    <Accordion title="Market charts" defaultOpen={game.history.length >= 2} icon={<Repeat size={15} />}>
      <div className="grid gap-4 md:grid-cols-2">
        {[{ key: 'profit', title: 'Operating profit (₹ cr)', fmt: (v: number) => cr(v, 1) }, { key: 'share', title: 'Market share', fmt: (v: number) => pct(v, 1) }, { key: 'price', title: 'Prices (₹ lakh)', fmt: (v: number) => `₹${v.toFixed(2)}` }].map((c) => (
          <div key={c.key}>
            <div className="mb-1 text-[13px] font-semibold">{c.title}</div>
            <div className="h-48">
              <ResponsiveContainer>
                <LineChart data={data} margin={{ left: 0, right: 8, top: 5, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} />
                  <XAxis dataKey="q" fontSize={11} />
                  <YAxis fontSize={11} width={44} tickFormatter={(v) => (c.key === 'share' ? pct(v) : fmt(v, 0))} domain={c.key === 'price' ? ['auto', 'auto'] : undefined} />
                  <Tooltip formatter={(v: number) => c.fmt(v)} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {ids.map((id, k) => <Line key={id} dataKey={`${id}_${c.key}`} name={names[id]} stroke={SERIES[k % SERIES.length]} strokeWidth={id === 'you' ? 3 : 1.6} dot={false} connectNulls />)}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}
        <div>
          <div className="mb-1 text-[13px] font-semibold">Your capacity and sales (hundreds of cars)</div>
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={util} margin={{ left: 0, right: 8, top: 5, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="q" fontSize={11} />
                <YAxis fontSize={11} width={36} />
                <Tooltip formatter={(v: number) => cars(v)} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="capacity" name="Capacity" fill="#94A3B8" />
                <Bar dataKey="sales" name="Sales" fill={SERIES[0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
      <div className="mt-4">
        <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold"><Lightbulb size={14} />Decision history</div>
        <table className="tbl">
          <thead><tr><th>Quarter</th><th>Stage</th><th>Your decisions</th></tr></thead>
          <tbody>{game.decisions.map((d) => <tr key={d.q}><td>Q{d.q}</td><td>{d.stage}</td><td>{d.summary}</td></tr>)}</tbody>
        </table>
      </div>
    </Accordion>
  );
}
