import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import { ChevronRight, Shuffle, Users, Eye, RotateCcw, FlaskConical, Bot } from 'lucide-react';
import { useCC } from '../../store/gameStores';
import { useApp } from '../../store/appStore';
import { randomSeed } from '../../engines/rng';
import { checkCore, coalitionName, fullMask, leastCore, members, orderings, popcount, shapley, shapleyShubik, shapleyWithin, subgame, bestPartition } from '../../engines/cooperative';
import { DIFFICULTIES, type Difficulty } from '../../types/common';
import { Accordion, Badge, Callout, Confirm, KV, Panel, Stat, Term } from '../../components/common/ui';
import { TernaryCore } from '../../components/charts/TernaryCore';
import { FeedbackAndAchievements, ReportActions, ReviewList, ScoreBreakdown, ScoreDial, Timeline } from '../../components/game-ui/Report';
import { GRID, SERIES } from '../../components/charts/theme';
import { cr, fmt, pct } from '../../utils/format';
import { downloadCSV, downloadJSON } from '../../utils/download';
import { SCENARIOS } from '../../scenarios/coalition';
import { allocationFor, applyCCDecision, ccStageOf, createCCGame, credibleClaim, outsideOption, P, visible, type AllocMethod, type CCDecision, type CCState } from './engine';
import { buildCCReport, ccCounterfactuals } from './report';

export function CCPlay() {
  const game = useCC((s) => s.game);
  if (!game) return <CCSetup />;
  if (game.finished) return <CCReport game={game} />;
  return <CCStage game={game} />;
}

function CCSetup() {
  const setGame = useCC((s) => s.setGame);
  const last = useCC((s) => s.lastConfig);
  const setConfig = useCC((s) => s.setConfig);
  const [scenarioId, setScenario] = useState(last?.scenarioId ?? 'expressway');
  const [playerIndex, setPlayer] = useState(last?.playerIndex ?? 0);
  const [difficulty, setDifficulty] = useState<Difficulty>(last?.difficulty ?? 'intermediate');
  const [seed, setSeed] = useState(last?.seed ?? 2026);
  const sc = SCENARIOS.find((s) => s.id === scenarioId)!;
  const start = (sd: number) => {
    const cfg = { scenarioId, playerIndex: Math.min(playerIndex, sc.companies.length - 1), difficulty, seed: sd };
    setConfig(cfg);
    setGame(createCCGame(cfg));
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Panel title="Choose a deal" sub="Each scenario is a hand-built cooperative game with verified mathematical properties.">
        <div className="grid gap-2 md:grid-cols-2">
          {SCENARIOS.map((s) => (
            <button key={s.id} className="choice" aria-pressed={scenarioId === s.id} onClick={() => { setScenario(s.id); setPlayer(0); }}>
              <div className="text-[15px] font-bold">{s.title}</div>
              <p className="muted mt-0.5 text-[12.5px]">{s.tagline}</p>
              <p className="mt-1 text-[12px]">{s.companies.length} companies</p>
            </button>
          ))}
        </div>
        <div className="label mb-2 mt-4">Which company do you represent?</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {sc.companies.map((c, i) => (
            <button key={c.key} className="choice" aria-pressed={playerIndex === i} onClick={() => setPlayer(i)}>
              <div className="text-[14px] font-bold">{c.name}</div>
              <div className="muted text-[12.5px]">{c.sector} — {c.capability}</div>
              <div className="mt-1 text-[12px]">Board weight {c.votingWeight}</div>
            </button>
          ))}
        </div>
      </Panel>
      <Panel title="Settings">
        <div className="space-y-2">
          {DIFFICULTIES.map((d) => (
            <button key={d.id} className="choice w-full" aria-pressed={difficulty === d.id} onClick={() => setDifficulty(d.id)}>
              <div className="text-[14px] font-bold">{d.label}</div>
              <div className="muted text-[12.5px]">{d.id === 'beginner' ? 'Full information, no opportunists, live stability checks.' : d.id === 'intermediate' ? 'Full information, mixed personalities.' : d.id === 'advanced' ? 'Values of coalitions without you are hidden unless you pay for due diligence.' : 'Hidden values and several learning partners who adapt to how generous you are.'}</div>
            </button>
          ))}
        </div>
        <label className="label mt-3 block">Scenario seed
          <input className="field mt-1" type="number" value={seed} onChange={(e) => setSeed(Math.max(1, Math.round(Number(e.target.value) || 1)))} />
        </label>
        <div className="mt-4 flex flex-col gap-2">
          <button className="btn-primary" onClick={() => start(seed)}>Start negotiating<ChevronRight size={16} /></button>
          <button className="btn-ghost" onClick={() => { const s = randomSeed(); setSeed(s); start(s); }}><Shuffle size={15} />Random seed</button>
        </div>
      </Panel>
    </div>
  );
}

function CFTable({ game }: { game: CCState }) {
  const g = game.game;
  const me = P(game);
  const masks = [...Array((1 << g.n) - 1).keys()].map((x) => x + 1).sort((a, b) => popcount(a) - popcount(b) || a - b);
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr><th>Coalition S</th><th>Value v(S)</th><th>Surplus over standalone</th></tr></thead>
        <tbody>
          {masks.map((m) => {
            const vis = visible(game, m);
            const stand = members(m, g.n).reduce((a, i) => a + g.v[1 << i], 0);
            return (
              <tr key={m} className={m & (1 << me) ? '' : 'muted'}>
                <td>{coalitionName(m, g)}{m === fullMask(g.n) && <Badge tone="accent">grand</Badge>}</td>
                <td className="font-semibold">{vis ? cr(g.v[m], 1) : 'hidden'}</td>
                <td>{vis && popcount(m) > 1 ? cr(g.v[m] - stand, 1) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CCStage({ game }: { game: CCState }) {
  const setGame = useCC((s) => s.setGame);
  const hintsOn = useApp((s) => s.hints);
  const setHints = useApp((s) => s.setHints);
  const st = ccStageOf(game.stage);
  const g = game.game;
  const me = P(game);
  const [d, setD] = useState<CCDecision>({});
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const submit = (dec0: CCDecision = d) => {
    // the formation screen pre-selects everyone; submit what is shown
    const dec = game.stage === 2 && dec0.invite === undefined ? { ...dec0, invite: fullMask(g.n) } : dec0;
    setError(null);
    try {
      setGame(applyCCDecision(game, dec));
      setD({});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const live = game.config.difficulty === 'beginner' || game.config.difficulty === 'intermediate';
  const myNow = game.allocation?.[me];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="You represent" value={g.players[me].split(' ')[0]} sub={game.scenario.companies[me].sector} />
        <Stat label="Your coalition" value={popcount(game.coalition) === 1 ? 'Alone' : `${popcount(game.coalition)} firms`} sub={popcount(game.coalition) > 1 ? coalitionName(game.coalition, g, true) : undefined} />
        <Stat label="Coalition value" value={cr(g.v[game.coalition])} />
        <Stat label="Your agreed share" value={myNow !== undefined ? cr(myNow, 0) : '—'} />
        <Stat label="Standalone value" value={cr(g.v[1 << me])} />
        <Stat label="Stage" value={`${game.stage} of 8`} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <Panel title={<span className="wide text-[19px]">{st.title}</span>} sub={st.summary} actions={<div className="flex flex-wrap gap-1">{st.concepts.slice(0, 3).map((c) => <Badge key={c} tone="accent">{c}</Badge>)}</div>}>
            <div className="space-y-5">
              {game.stage === 1 && (
                <div className="space-y-3">
                  <p className="text-[14px]">{game.scenario.description} The table is the <Term tip="v(S) = the total profit coalition S can guarantee itself without the others. It defines a cooperative (transferable-utility) game.">characteristic function</Term>: what each group of companies could earn on its own (₹ crore).</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {game.scenario.companies.map((c, i) => (
                      <div key={c.key} className={`subpanel p-2.5 ${i === me ? 'accent-border border-2' : ''}`}>
                        <div className="flex items-baseline justify-between"><b className="text-[14px]">{c.name}</b>{i === me && <Badge tone="accent">you</Badge>}</div>
                        <div className="muted text-[12.5px]">{c.sector}: {c.capability}</div>
                        <div className="mt-1 text-[12px] tabular-nums">Standalone {cr(g.v[1 << i])} · board weight {c.votingWeight} · prefers specification {c.prefersOption}</div>
                      </div>
                    ))}
                  </div>
                  <CFTable game={game} />
                  {!game.revealed && (
                    <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" className="mt-1" checked={!!d.research} onChange={(e) => setD({ ...d, research: e.target.checked })} /><span>Commission due diligence for {cr(Math.round(0.01 * g.v[fullMask(g.n)]))} to reveal the value of coalitions that exclude you.<span className="muted block text-[12px]">Knowing rivals' alternatives tells you how much partners can credibly demand.</span></span></label>
                  )}
                </div>
              )}
              {game.stage === 2 && <Formation game={game} d={d} setD={setD} live={live} />}
              {game.stage === 3 && <Sharing game={game} d={d} setD={setD} submit={submit} live={live} />}
              {game.stage === 4 && <CoreStage game={game} d={d} setD={setD} />}
              {game.stage === 5 && <FairnessStage game={game} d={d} setD={setD} />}
              {game.stage === 6 && <VoteStage game={game} d={d} setD={setD} />}
              {game.stage === 7 && <ShockStage game={game} d={d} setD={setD} />}
              {game.stage === 8 && <FinalStage game={game} />}
              {hintsOn && <CCHint stage={game.stage} />}
              {error && <Callout tone="bad">{error}</Callout>}
              {game.stage !== 3 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={hintsOn} onChange={(e) => setHints(e.target.checked)} />Show strategic hints</label>
                  <button className="btn-primary px-5 py-2.5 text-[15px]" onClick={() => (game.stage === 8 || game.stage === 7 ? setConfirm(true) : submit())}>{game.stage === 2 ? 'Send invitations' : game.stage === 4 ? 'Run the stability test' : game.stage === 8 ? 'Sign the final settlement' : 'Continue'}<ChevronRight size={16} /></button>
                </div>
              )}
            </div>
          </Panel>
        </div>
        <aside className="space-y-4">
          <Panel title="Negotiation log">
            <ul className="space-y-2 text-[13px]">
              {game.log.slice(-10).reverse().map((l, i) => <li key={i} className="flex gap-2"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${l.kind === 'good' ? 'bg-good' : l.kind === 'bad' ? 'bg-bad' : l.kind === 'event' ? 'bg-warn' : 'bg-ink/30'}`} /><span><b className="tabular-nums">S{l.stage}</b> {l.text}</span></li>)}
            </ul>
          </Panel>
          <Panel title="Your partners' alternatives" sub="What each company could credibly secure without you, given the expected split.">
            {members(fullMask(g.n), g.n).filter((j) => j !== me).map((j) => {
              const o = outsideOption(game, j);
              const vis = visible(game, o.mask);
              return <KV key={j} k={g.players[j]} v={vis ? cr(o.value, 0) : 'hidden'} />;
            })}
          </Panel>
          <Accordion title="How partners decide" icon={<Bot size={15} />}>
            <ul className="space-y-1 text-[13px]">
              <li><b>Rational</b> — accepts any share at least equal to its credible claim (what it could get by leading a deviation without you).</li>
              <li><b>Cooperative</b> — accepts slightly less than its claim for the sake of the deal.</li>
              <li><b>Opportunist</b> — wants a margin above its claim and holds out for its fair share.</li>
              <li><b>Behavioural</b> — rejects splits far below its marginal contribution when you take more than yours.</li>
              <li><b>Adaptive</b> <Badge tone="accent">learning</Badge> — updates its belief that you are "fair" from each offer (Bayes' rule) and gets tougher with greedy proposers.</li>
            </ul>
            <p className="muted mt-2 text-[12.5px]">Personalities are revealed in the final report.</p>
          </Accordion>
        </aside>
      </div>
      <Confirm open={confirm} title={game.stage === 8 ? 'Sign the final settlement?' : 'Respond to the shock?'} body={game.stage === 8 ? 'This ends the game and produces your performance report.' : 'Your response determines whether the threatened partner stays.'} confirmLabel="Confirm" onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); submit(); }} />
    </div>
  );
}

type SP = { game: CCState; d: CCDecision; setD: (d: CCDecision) => void };

function Formation({ game, d, setD, live }: SP & { live: boolean }) {
  const g = game.game;
  const me = P(game);
  const mask = (d.invite ?? fullMask(g.n)) | (1 << me);
  const toggle = (j: number) => setD({ ...d, invite: mask ^ (1 << j) });
  const vis = visible(game, mask);
  const phi = shapleyWithin(g, mask);
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Choose which companies to invite. Each compares what it expects in your coalition with what it could <Term tip="The most a company can secure by forming a group without you while paying its other members at least what they would otherwise get.">credibly secure elsewhere</Term>. You have up to three attempts (used: {game.formationAttempts.length}).</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {members(fullMask(g.n), g.n).filter((j) => j !== me).map((j) => (
          <label key={j} className="choice flex-row cursor-pointer items-start gap-2" aria-pressed={!!(mask & (1 << j))}>
            <input type="checkbox" className="mt-1" checked={!!(mask & (1 << j))} onChange={() => toggle(j)} />
            <span><b className="text-[14px]">{g.players[j]}</b><span className="muted block text-[12.5px]">{game.scenario.companies[j].sector}</span></span>
          </label>
        ))}
      </div>
      <div className="subpanel p-3 text-[13.5px]">
        <KV k="Proposed coalition" v={coalitionName(mask, g)} />
        <KV k="Its value" v={vis ? cr(g.v[mask]) : 'hidden'} />
        {live && popcount(mask) > 1 && <KV k="Your Shapley share in it" v={cr(phi[me], 1)} />}
        <KV k="Your standalone value" v={cr(g.v[1 << me])} />
      </div>
      {game.formationAttempts.length > 0 && (
        <div className="text-[13px]">
          <div className="mb-1 font-semibold">Previous attempts</div>
          {game.formationAttempts.map((a, i) => <div key={i}>{coalitionName(a.mask, g)} — {a.accepted ? 'accepted' : `refused: ${a.refusals.map((r) => `${g.players[r.player]} (${r.reason})`).join('; ')}`}</div>)}
        </div>
      )}
    </div>
  );
}

function Sharing({ game, d, setD, submit, live }: SP & { submit: (d?: CCDecision) => void; live: boolean }) {
  const g = game.game;
  const me = P(game);
  const ms = members(game.coalition, g.n);
  const V = g.v[game.coalition] * (1 - game.config.delayCost * game.negotiationRound);
  const last = game.proposals[game.proposals.length - 1];
  const counter = last && last.by !== 'you' ? last.allocation : null;
  const base = d.proposal ?? (() => {
    const a = allocationFor(game, 'shapley');
    const t = ms.reduce((s, i) => s + a[i], 0);
    return a.map((v, i) => (ms.includes(i) && t > 0 ? (v * V) / t : 0));
  })();
  const total = ms.reduce((s, i) => s + base[i], 0);
  const setVal = (i: number, v: number) => {
    const x = base.slice();
    x[i] = Math.max(0, v);
    setD({ ...d, proposal: x });
  };
  const preset = (m: AllocMethod) => {
    const a = allocationFor(game, m);
    const t = ms.reduce((s, i) => s + a[i], 0);
    setD({ ...d, proposal: a.map((v, i) => (ms.includes(i) && t > 0 ? (v * V) / t : 0)) });
  };
  const balance = () => {
    const x = base.slice();
    x[me] += V - total;
    setD({ ...d, proposal: x });
  };
  const full = currentFullPreview(game, base);
  const chk = live ? checkCore(g, full) : null;
  if (ms.length === 1) return <div className="space-y-3"><Callout tone="info">You are operating alone, so there is nothing to split. Your value is {cr(g.v[1 << me])}.</Callout><button className="btn-primary" onClick={() => submit({})}>Continue<ChevronRight size={16} /></button></div>;
  return (
    <div className="space-y-3">
      <p className="text-[14px]">Divide {cr(V, 1)} among the members{game.negotiationRound > 0 ? ` (value already reduced by delay: −${pct(game.config.delayCost * game.negotiationRound)})` : ''}. An allocation must be <Term tip="Efficiency: the shares add up exactly to the coalition's value — nothing wasted, nothing promised that does not exist.">efficient</Term>, give everyone at least their standalone value (<Term tip="Individual rationality: x(i) ≥ v({i}). Nobody accepts less than they can get alone.">individual rationality</Term>) and give every sub-group at least what it could earn alone (<Term tip="Coalition rationality: for every group S, the sum of its members' shares ≥ v(S). Otherwise S would leave together.">coalition rationality</Term>).</p>
      <div className="flex flex-wrap gap-2">
        {(['equal', 'proportional', 'shapley', 'leastcore', 'bargaining'] as AllocMethod[]).map((m) => <button key={m} className="btn-ghost px-2.5 py-1.5 text-[13px]" onClick={() => preset(m)}>{{ equal: 'Equal split', proportional: 'By standalone value', shapley: 'Shapley value', leastcore: 'Least core (most stable)', bargaining: 'Outside option + equal surplus', custom: '' }[m]}</button>)}
      </div>
      <div className="space-y-2">
        {ms.map((i) => (
          <div key={i} className="grid items-center gap-2 sm:grid-cols-[200px_1fr_110px]">
            <div className="text-[13.5px]"><b>{i === me ? 'You' : g.players[i]}</b><span className="muted block text-[12px]">standalone {cr(g.v[1 << i])}{i !== me && live ? ` · claim ${cr(credibleClaim(game, i, full).value, 0)}` : ''}</span></div>
            <input type="range" min={0} max={V} step={1} value={base[i]} onChange={(e) => setVal(i, Number(e.target.value))} aria-label={`Share for ${g.players[i]}`} />
            <input className="field px-2 py-1 text-right" type="number" value={Math.round(base[i] * 10) / 10} onChange={(e) => setVal(i, Number(e.target.value))} aria-label={`Share for ${g.players[i]} in crore`} />
          </div>
        ))}
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 text-[13.5px] font-semibold ${Math.abs(total - V) < 0.5 ? 'text-good' : 'text-bad'}`}>
        <span>Total {cr(total, 1)} of {cr(V, 1)} {Math.abs(total - V) < 0.5 ? '(efficient)' : `— ${total > V ? 'over' : 'under'} by ${cr(Math.abs(total - V), 1)}`}</span>
        {Math.abs(total - V) >= 0.5 && <button className="btn-quiet" onClick={balance}>Adjust my share to balance</button>}
      </div>
      {chk && (
        <Callout tone={chk.blocking.length ? 'warn' : 'good'} title={chk.blocking.length ? 'Stability check: blocking coalitions exist' : 'Stability check: no group can do better alone'}>
          {chk.blocking.length ? chk.blocking.slice(0, 4).map((b) => `${coalitionName(b.mask, g)} would gain ${cr(b.excess, 1)}`).join('; ') : 'This allocation is in the Core of the current structure.'}
        </Callout>
      )}
      {last && last.by === 'you' && last.responses.length > 0 && null}
      {counter && (
        <Callout tone="warn" title={`Counter-proposal from ${last!.by}`}>
          <div className="text-[13px]">{ms.map((i) => `${i === me ? 'You' : g.players[i]}: ${cr(counter[i], 1)}`).join(' · ')}</div>
          <div className="mt-1 text-[12.5px]">Rejections: {game.proposals.filter((p) => p.by === 'you').slice(-1)[0]?.responses.filter((r) => !r.accept).map((r) => `${g.players[r.player]} — ${r.reason}`).join(' ')}</div>
          <button className="btn-ghost mt-2" onClick={() => submit({ acceptCounter: true })}>Accept the counter-proposal</button>
        </Callout>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-ink/10 pt-4 dark:border-white/10">
        <button className="btn-quiet" onClick={() => submit({ walkAway: true })}>Walk away</button>
        <button className="btn-primary px-5 py-2.5 text-[15px]" onClick={() => submit({ proposal: base })}>Propose this split<ChevronRight size={16} /></button>
      </div>
      <p className="muted text-[12.5px]">Round {game.negotiationRound + 1} of 4. Each rejected round destroys {pct(game.config.delayCost)} of the coalition's value.</p>
    </div>
  );
}

function currentFullPreview(game: CCState, mine: number[]) {
  const g = game.game;
  const out = new Array(g.n).fill(0);
  for (const T of game.partition) {
    if (T === game.coalition) members(T, g.n).forEach((i) => (out[i] = mine[i]));
    else {
      const phi = shapleyWithin(g, T);
      members(T, g.n).forEach((i) => (out[i] = phi[i]));
    }
  }
  return out;
}

function CoreStage({ game, d, setD }: SP) {
  const g = game.game;
  const x = game.allocation!;
  const chk = checkCore(g, x);
  const lc = leastCore(g);
  const phi = shapley(g);
  const isGrand3 = g.n === 3 && game.coalition === 7;
  const slack = chk.slacks.slice().sort((a, b) => a.slack - b.slack).slice(0, 12).map((s) => ({ name: coalitionName(s.mask, g, true), slack: s.slack }));
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Does the Core exist?</div><p>{lc.coreNonEmpty ? 'Yes — at least one allocation satisfies every coalition.' : `No — the Core is empty (least-core ε = ${cr(lc.epsilon, 1)}).`}</p><p className="muted text-[11.5px]">Checked by linear programming over all {(1 << g.n) - 2} coalitions.</p></div>
        <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Is your deal in it?</div><p className={chk.inCore ? 'text-good' : 'text-bad'}>{chk.inCore ? 'Yes.' : popcount(game.coalition) < g.n ? 'Not a grand-coalition deal; blocking groups shown below.' : 'No.'}</p></div>
        <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Blocking coalitions</div><p>{chk.blocking.length ? chk.blocking.slice(0, 3).map((b) => `${coalitionName(b.mask, g, true)} (+${fmt(b.excess, 1)})`).join(', ') : 'None'}</p></div>
      </div>
      <Callout tone="info">An unstable deal is not the same as an empty Core. The Core can exist even when your particular split is outside it.</Callout>
      {isGrand3 ? (
        <TernaryCore game={g} points={[{ label: 'Your deal', x, color: SERIES[0] }, { label: 'Shapley', x: phi, color: SERIES[1] }, ...(lc.coreNonEmpty ? [] : [{ label: 'Least core', x: lc.allocation, color: SERIES[2] }])]} />
      ) : (
        <div>
          <div className="mb-1 text-[13px] font-semibold">Coalition slack: x(S) − v(S) for the tightest coalitions (negative = blocking)</div>
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={slack} layout="vertical" margin={{ left: 30, right: 10 }}>
                <CartesianGrid stroke={GRID} horizontal={false} />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={11} width={60} />
                <Tooltip formatter={(v: number) => cr(v, 1)} />
                <Bar dataKey="slack" name="Slack">{slack.map((s, i) => <Cell key={i} fill={s.slack < -1e-6 ? '#B42318' : '#13795B'} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      {chk.blocking.some((b) => (b.mask & game.coalition) && !(b.mask & (1 << P(game)))) && (
        <label className="flex items-start gap-2 text-[13.5px]"><input type="checkbox" className="mt-1" checked={!!d.concession} onChange={(e) => setD({ ...d, concession: e.target.checked })} /><span>Pay concessions from your share to remove blocking incentives among your partners<span className="muted block text-[12px]">The engine computes the smallest payments that eliminate each partner-only blocking coalition.</span></span></label>
      )}
    </div>
  );
}

function FairnessStage({ game, d, setD }: SP) {
  const g = game.game;
  const me = P(game);
  const ms = members(game.coalition, g.n);
  const phiS = shapleyWithin(g, game.coalition);
  const cur = game.allocation!;
  const lcA = allocationFor(game, 'leastcore');
  const eq = allocationFor(game, 'equal');
  const pr = allocationFor(game, 'proportional');
  const sub = subgame(g, game.coalition);
  const ords = sub.game.n <= 4 ? orderings(sub.game) : [];
  const data = ms.map((i) => ({ name: i === me ? 'You' : g.players[i].split(' ')[0], Current: cur[i], Shapley: phiS[i], Equal: eq[i], Proportional: pr[i], 'Least core': lcA[i] }));
  const inCoreShap = checkCore(sub.game, sub.index.map((i) => phiS[i])).inCore;
  if (ms.length === 1) return <Callout tone="info">You operate alone, so fairness within a coalition does not apply. Continue to the next stage.</Callout>;
  return (
    <div className="space-y-3">
      <p className="text-[14px]">The <Term tip="Each player's average marginal contribution over all orders in which the coalition could be assembled. The unique rule satisfying efficiency, symmetry, dummy player and additivity.">Shapley value</Term> rewards marginal contribution. In this coalition it {inCoreShap ? 'is' : 'is NOT'} stable (inside the Core).</p>
      <div className="h-60">
        <ResponsiveContainer>
          <BarChart data={data}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="name" fontSize={11} />
            <YAxis fontSize={11} width={44} />
            <Tooltip formatter={(v: number) => cr(v, 1)} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {['Current', 'Shapley', 'Equal', 'Proportional', 'Least core'].map((k, i) => <Bar key={k} dataKey={k} fill={SERIES[i]} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {ords.length > 0 && (
        <Accordion title={`Marginal contributions in all ${ords.length} arrival orders`}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Order of arrival</th>{sub.game.players.map((p) => <th key={p}>{p.split(' ')[0]}</th>)}</tr></thead>
              <tbody>
                {ords.map((o, k) => <tr key={k}><td>{o.order.map((t) => sub.game.players[t].split(' ')[0]).join(' → ')}</td>{o.marginals.map((m, t) => <td key={t}>{fmt(m, 1)}</td>)}</tr>)}
                <tr className="font-bold"><td>Average = Shapley value</td>{sub.game.players.map((_, t) => <td key={t}>{fmt(ords.reduce((a, o) => a + o.marginals[t], 0) / ords.length, 1)}</td>)}</tr>
              </tbody>
            </table>
          </div>
        </Accordion>
      )}
      <div className="grid gap-2 sm:grid-cols-4">
        {([['keep', 'Keep the current deal'], ['shapley', 'Move to Shapley'], ['leastcore', 'Move to least core'], ['custom', 'Keep (custom later)']] as const).slice(0, 3).map(([id, l]) => <button key={id} className="choice" aria-pressed={(d.fairnessChoice ?? 'keep') === id} onClick={() => setD({ ...d, fairnessChoice: id })}><b className="text-[13.5px]">{l}</b></button>)}
      </div>
      <p className="muted text-[12.5px]">Any change needs every partner's consent: partners who lose usually veto.</p>
    </div>
  );
}

function VoteStage({ game, d, setD }: SP) {
  const g = game.game;
  const me = P(game);
  const ms = members(game.coalition, g.n);
  const w = g.players.map((_, i) => (game.coalition & (1 << i) ? game.scenario.companies[i].votingWeight : 0));
  const tot = w.reduce((a, b) => a + b, 0);
  const quota = (game.config.quota ?? game.scenario.quota) * tot;
  const ss = ms.length > 1 ? shapleyShubik({ players: g.players, weights: w, quota }).index : [];
  const pref = game.scenario.companies.map((c) => c.prefersOption);
  const forW = ms.filter((i) => pref[i] === pref[me]).reduce((a, i) => a + w[i], 0);
  const stake = 0.03 * g.v[game.coalition];
  if (ms.length === 1) return <Callout tone="info">You control your own project, so no board vote is needed.</Callout>;
  const data = ms.map((i) => ({ name: i === me ? 'You' : g.players[i].split(' ')[0], Weight: w[i] / tot, Power: ss[i] }));
  return (
    <div className="space-y-3">
      <p className="text-[14px]">The consortium board must choose a technical specification. You want specification <b>{pref[me]}</b>. It passes with {pct(quota / tot)} of the board weight. The winning side gains about {cr(stake)} at the losers' expense. <Term tip="The share of all possible orders of joining in which a member's vote turns a losing group into a winning one.">Shapley–Shubik power</Term> measures real influence.</p>
      <div className="h-56">
        <ResponsiveContainer>
          <BarChart data={data}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="name" fontSize={11} />
            <YAxis fontSize={11} width={40} tickFormatter={(v) => pct(v)} />
            <Tooltip formatter={(v: number) => pct(v, 1)} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="Weight" name="Board weight" fill="#94A3B8" />
            <Bar dataKey="Power" name="Shapley–Shubik power" fill={SERIES[2]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="tbl"><thead><tr><th>Member</th><th>Prefers</th><th>Weight</th><th>Power</th></tr></thead><tbody>{ms.map((i) => <tr key={i}><td>{i === me ? 'You' : g.players[i]}</td><td>{pref[i]}</td><td>{pct(w[i] / tot)}</td><td>{pct(ss[i])}</td></tr>)}</tbody></table>
      <Callout tone={forW >= quota ? 'good' : 'warn'}>Members who share your preference hold {pct(forW / tot)} of the weight — {forW >= quota ? 'enough to pass.' : 'not enough. You could pay a member to switch its vote (it needs at least half of the stake).'}</Callout>
      {forW < quota && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="label">Pay
            <select className="field mt-1 w-56" value={d.voteSidePayment?.to ?? ''} onChange={(e) => setD({ ...d, voteSidePayment: e.target.value === '' ? null : { to: Number(e.target.value), amount: d.voteSidePayment?.amount ?? Math.round(stake * 0.5 * 10) / 10 } })}>
              <option value="">Nobody</option>
              {ms.filter((i) => pref[i] !== pref[me]).map((i) => <option key={i} value={i}>{g.players[i]}</option>)}
            </select>
          </label>
          <label className="label">Amount (₹ cr)
            <input className="field mt-1 w-28" type="number" value={d.voteSidePayment?.amount ?? Math.round(stake * 0.5 * 10) / 10} onChange={(e) => d.voteSidePayment && setD({ ...d, voteSidePayment: { ...d.voteSidePayment, amount: Math.max(0, Number(e.target.value)) } })} />
          </label>
        </div>
      )}
    </div>
  );
}

function ShockStage({ game, d, setD }: SP) {
  const preview = useMemo(() => applyCCDecision(game, { shockChoice: 'nbs' }).shock!, [game]);
  const g = game.game;
  const me = P(game);
  const t = preview.threatened;
  const newGame = applyCCDecision(game, { shockChoice: 'hold' }).game;
  const choice = d.shockChoice ?? (t !== null ? 'nbs' : 'hold');
  return (
    <div className="space-y-3">
      <Callout tone="warn" title="Circumstances have changed">{preview.text}</Callout>
      <p className="text-[14px]">Contracts are <Term tip="No contract can anticipate every contingency. When circumstances change, parties renegotiate, using their outside options (BATNAs) as leverage.">incomplete</Term>. The coalition's value is now {cr(newGame.v[game.coalition], 1)} (was {cr(g.v[game.coalition], 1)}).</p>
      {t !== null ? (
        <>
          <Callout tone="bad" title={`${g.players[t]} is now better off outside`}>Its outside option exceeds its current share. It will leave unless you renegotiate.</Callout>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">Nash bargaining with {g.players[t].split(' ')[0]}</div><KV k="You" v={cr(preview.nbs?.[me], 1)} /><KV k={g.players[t].split(' ')[0]} v={cr(preview.nbs?.[t], 1)} /><p className="muted text-[11.5px]">Each side gets its disagreement payoff plus half the remaining surplus.</p></div>
            <div className="subpanel p-2.5 text-[13px]"><div className="font-semibold">New Shapley value</div>{members(game.coalition, g.n).map((i) => <KV key={i} k={i === me ? 'You' : g.players[i].split(' ')[0]} v={cr(preview.shapleyAfter[i], 1)} />)}</div>
          </div>
          <p className="muted text-[12.5px]">The two benchmarks rarely coincide: Nash bargaining reflects outside options; Shapley reflects marginal contributions.</p>
        </>
      ) : (
        <Callout tone="good">No partner is pushed below its outside option, so the existing deal survives (shares adjust pro rata).</Callout>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {([['nbs', 'Renegotiate via Nash bargaining'], ['shapley', 'Re-split by the new Shapley value'], ['hold', 'Hold firm (no renegotiation)'], ['release', 'Let the partner go and restructure']] as const).map(([id, l]) => <button key={id} className="choice" aria-pressed={choice === id} onClick={() => setD({ ...d, shockChoice: id })}><b className="text-[13.5px]">{l}</b></button>)}
      </div>
    </div>
  );
}

function FinalStage({ game }: { game: CCState }) {
  const g = game.game;
  const x = game.allocation ?? [];
  return (
    <div className="space-y-2">
      <p className="text-[14px]">Final coalition structure: {game.partition.map((T) => coalitionName(T, g)).join(' | ')}.</p>
      <table className="tbl"><thead><tr><th>Company</th><th>Final payoff</th><th>Standalone</th></tr></thead><tbody>{g.players.map((p, i) => <tr key={p} className={i === P(game) ? 'font-bold' : ''}><td>{p}</td><td>{cr(x[i], 1)}</td><td>{cr(g.v[1 << i])}</td></tr>)}</tbody></table>
      {game.dueDiligenceCost > 0 && <p className="muted text-[12.5px]">Your due-diligence cost of {cr(game.dueDiligenceCost)} will be deducted.</p>}
    </div>
  );
}

function CCHint({ stage }: { stage: number }) {
  const h: Record<number, string> = {
    1: 'Compare each coalition\'s value with the sum of its members\' standalone values. Where is the synergy? Is the grand coalition the most valuable structure?',
    2: 'A partner refuses if it could credibly earn more elsewhere. Substitutes compete with each other, which weakens their claims.',
    3: 'Start from the Shapley value, then check the stability box. A proposal that leaves a sub-group better off alone will be rejected.',
    4: 'If a group of your partners could earn more on their own, they may leave. Small concessions now can be cheaper than a breakup.',
    5: 'Shapley is fair by marginal contribution, but may not be stable. The least core is the most stable split when the Core is empty or Shapley is outside it.',
    6: 'Count winning coalitions: a small member can be pivotal. Pay only the member whose vote actually changes the outcome.',
    7: 'When a partner\'s outside option jumps, holding firm usually loses it. Nash bargaining splits the remaining surplus relative to both sides\' alternatives.',
    8: 'Review the final structure before signing.',
  };
  return <Callout tone="hint" title="Strategic hint">{h[stage]}</Callout>;
}

function CCReport({ game }: { game: CCState }) {
  const setGame = useCC((s) => s.setGame);
  const setConfig = useCC((s) => s.setConfig);
  const rep = useMemo(() => buildCCReport(game), [game]);
  const [cf, setCf] = useState<ReturnType<typeof ccCounterfactuals> | null>(null);
  const g = game.game;
  const me = P(game);
  const x = game.finalPayoffs ?? [];
  const phi = shapley(game.game);
  const replay = (seed: number) => {
    const cfg = { ...game.config, seed };
    setConfig(cfg);
    setGame(createCCGame(cfg));
  };
  const bp = bestPartition(g);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Panel>
          <ScoreDial score={rep.score.total} label={rep.classification} />
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><div className="muted text-[12px]">Your payoff</div><div className="wide text-[17px] font-bold">{cr(rep.score.payoff)}</div></div>
            <div><div className="muted text-[12px]">Your Shapley value</div><div className="wide text-[17px] font-bold">{cr(rep.score.shapleyFull)}</div></div>
            <div><div className="muted text-[12px]">Value efficiency</div><div className="wide text-[17px] font-bold">{pct(rep.score.efficiency)}</div></div>
            <div><div className="muted text-[12px]">In the Core?</div><div className="wide text-[17px] font-bold">{rep.score.coreEmpty ? 'Core empty' : rep.score.inCore ? 'Yes' : 'No'}</div></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => replay(game.config.seed)}><RotateCcw size={15} />Replay this deal</button>
            <button className="btn-ghost" onClick={() => setGame(null)}><Users size={15} />Choose another scenario</button>
            <button className="btn-quiet" onClick={() => replay(randomSeed())}><Shuffle size={15} />New seed</button>
          </div>
        </Panel>
        <Panel title="How your score was calculated"><ScoreBreakdown components={rep.score.components} /></Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Final settlement vs benchmarks" sub={`Value-maximising structure: ${bp.parts.map((m) => coalitionName(m, g, true)).join(' | ')} (${cr(bp.value)}).`}>
          <table className="tbl">
            <thead><tr><th>Company</th><th>Final payoff</th><th>Shapley (final game)</th><th>Personality (revealed)</th></tr></thead>
            <tbody>{g.players.map((p, i) => <tr key={p} className={i === me ? 'font-bold' : ''}><td>{p}</td><td>{cr(x[i], 1)}</td><td>{cr(phi[i], 1)}</td><td>{i === me ? 'you' : game.personalities[i]}{game.adaptiveBelief[i] !== undefined ? ` (P(you are fair) = ${pct(game.adaptiveBelief[i])})` : ''}</td></tr>)}</tbody>
          </table>
        </Panel>
        {g.n === 3 ? (
          <Panel title="Where your deal sits"><TernaryCore game={g} points={[{ label: 'Final', x: x.map((v, i) => (i === me ? v + game.dueDiligenceCost : v)), color: SERIES[0] }, { label: 'Shapley', x: shapley(g), color: SERIES[1] }]} /></Panel>
        ) : (
          <Panel title="Theory recap"><p className="text-[13.5px]">{game.scenario.teaching}</p></Panel>
        )}
      </div>
      {g.n === 3 && <Callout tone="info">{game.scenario.teaching}</Callout>}
      <Panel title="Decision-by-decision review"><ReviewList reviews={rep.reviews} /></Panel>
      <Panel title="Counterfactual explorer" sub="Replays use the same scenario and seed: partners respond strategically to the changed decision.">
        {!cf ? <button className="btn-primary" onClick={() => setCf(ccCounterfactuals(game))}><FlaskConical size={15} />Run counterfactuals</button> : (
          <table className="tbl">
            <thead><tr><th>Scenario</th><th>Type</th><th>Your payoff</th><th>Final allocation in Core</th><th>vs. actual</th></tr></thead>
            <tbody>{cf.map((r, i) => <tr key={i} className={i === 0 ? 'font-bold' : ''}><td>{r.label}</td><td><Badge tone={r.kind === 'policy' ? 'neutral' : 'accent'}>{r.kind === 'actual' ? 'actual' : r.kind === 'policy' ? 'full strategy' : 'partners respond'}</Badge></td><td>{cr(r.payoff, 1)}</td><td>{r.stable ? 'Yes' : 'No'}</td><td className={r.payoff - cf[0].payoff >= 0 ? 'text-good' : 'text-bad'}>{i === 0 ? '—' : cr(r.payoff - cf[0].payoff, 1)}</td></tr>)}</tbody>
          </table>
        )}
      </Panel>
      <FeedbackAndAchievements feedback={rep.feedback} achievements={rep.achievements} />
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Negotiation timeline"><Timeline items={game.log.map((l) => ({ t: `S${l.stage}`, label: l.text, tone: l.kind }))} /></Panel>
        <Panel title="Download your results">
          <ReportActions
            onHistory={() => downloadCSV('strategos-coalition-history.csv', game.decisions.map((dd) => ({ stage: dd.stage, title: dd.title, summary: dd.summary })))}
            onMetrics={() => downloadCSV('strategos-coalition-metrics.csv', [{ score: rep.score.total, classification: rep.classification, ...Object.fromEntries(rep.score.components.map((c) => [c.label, c.score])), payoff: rep.score.payoff, shapley: rep.score.shapleyFull, efficiency: rep.score.efficiency, in_core: rep.score.inCore, core_empty: rep.score.coreEmpty }])}
            onParams={() => downloadJSON('strategos-coalition-scenario.json', { config: game.config, scenario: game.scenario.id, characteristic_function: game.originalGame.v, players: game.originalGame.players })}
            extra={<button className="btn-quiet" onClick={() => downloadCSV('strategos-coalition-allocations.csv', g.players.map((p, i) => ({ company: p, final_payoff: x[i], shapley_full_game: phi[i], standalone: g.v[1 << i] })))}><Eye size={15} />Allocations (CSV)</button>}
          />
        </Panel>
      </div>
    </div>
  );
}
