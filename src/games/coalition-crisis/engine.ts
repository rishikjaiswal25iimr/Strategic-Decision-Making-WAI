/**
 * COALITION CRISIS – headless cooperative-game engine (₹ crore, fictional companies).
 */
import { RNG, deriveSeed } from '../../engines/rng';
import { bayesUpdate } from '../../engines/bayesian';
import { nashBargainingSplit } from '../../engines/bargaining';
import {
  bestPartition,
  checkCore,
  fullMask,
  leastCore,
  members,
  popcount,
  shapley,
  shapleyShubik,
  shapleyWithin,
  subgame,
  type TUGame,
} from '../../engines/cooperative';
import { clamp } from '../../engines/stats';
import { SCENARIOS, scenarioGame, type CoalitionScenario } from '../../scenarios/coalition';
import type { Difficulty } from '../../types/common';

export type Personality = 'rational' | 'cooperative' | 'opportunist' | 'behavioural' | 'adaptive';
export type AllocMethod = 'equal' | 'proportional' | 'shapley' | 'leastcore' | 'custom' | 'bargaining';

export interface CCConfig {
  seed: number;
  difficulty: Difficulty;
  scenarioId: string;
  playerIndex: number;
  delayCost: number; // fraction of value lost per extra negotiation round
  customValues?: number[]; // optional override of v (length 2^n) from Simulation/instructor mode
  quota?: number; // override governance approval threshold (share of weight)
  synergyScale?: number; // scales coalition surplus above standalone values (instructor/simulation)
  shockProb?: number; // probability that the stage-7 shock occurs (default 1)
  randomize?: boolean; // Monte Carlo: random shock size and AI personalities from the seed
}
export const DEFAULT_CC_CONFIG: CCConfig = { seed: 2026, difficulty: 'intermediate', scenarioId: 'expressway', playerIndex: 0, delayCost: 0.02 };

export interface Proposal {
  round: number;
  by: 'you' | string;
  allocation: number[];
  responses: { player: number; accept: boolean; reason: string }[];
}
export interface CCState {
  version: number;
  config: CCConfig;
  stage: number; // 1..8; 9 = finished
  game: TUGame; // current characteristic function
  originalGame: TUGame;
  scenario: CoalitionScenario;
  personalities: Personality[];
  revealed: boolean; // whether coalitions without the player are visible
  dueDiligenceCost: number;
  coalition: number; // player's coalition mask (formed)
  partition: number[]; // realised coalition structure
  formationAttempts: { mask: number; accepted: boolean; refusals: { player: number; reason: string }[] }[];
  proposals: Proposal[];
  allocation: number[] | null; // agreed allocation (full player indexing; non-members get their coalition's split)
  negotiationRound: number;
  valueLost: number; // from delays
  breakdowns: number;
  stress?: { blockingBefore: { mask: number; excess: number }[]; concession: number; defected: number | null; text: string };
  fairness?: { choice: string; accepted: boolean; text: string };
  vote?: { weights: number[]; quota: number; index: number[]; votesFor: number[]; passed: boolean; sidePayment: number; paidTo: number | null; text: string };
  shock?: { text: string; before: TUGame; threatened: number | null; nbs: number[] | null; shapleyAfter: number[]; choice: string; text2: string };
  adaptiveBelief: Record<number, number>; // P(player is "fair") per adaptive AI
  log: { stage: number; text: string; kind: 'info' | 'good' | 'bad' | 'event' }[];
  decisions: { stage: number; title: string; summary: string; raw?: CCDecision }[];
  finalPayoffs: number[] | null;
  finished: boolean;
}

export const CC_VERSION = 2;
export interface CCStageDef {
  s: number;
  id: string;
  title: string;
  summary: string;
  concepts: string[];
  sessions: string;
}
export const CC_STAGES: CCStageDef[] = [
  { s: 1, id: 'players', title: 'Understand the Players', summary: 'Study the companies and the value each coalition could create (the characteristic function).', concepts: ['Characteristic function', 'Cooperative vs non-cooperative games', 'Superadditivity'], sessions: 'Sessions 2, 15' },
  { s: 2, id: 'formation', title: 'Coalition Formation', summary: 'Invite partners. Each company compares your offer with what it could get elsewhere.', concepts: ['Coalition formation', 'Outside options', 'Coalition structures'], sessions: 'Sessions 15, 17' },
  { s: 3, id: 'sharing', title: 'Profit-Sharing Negotiation', summary: 'Propose how to split the coalition\'s value. Partners can accept, reject or counter.', concepts: ['Imputations', 'Individual rationality', 'Efficiency', 'Bargaining'], sessions: 'Sessions 15, 19' },
  { s: 4, id: 'core', title: 'Core Stability Test', summary: 'Is your deal stable? Find blocking coalitions before they find you.', concepts: ['The Core', 'Blocking coalitions', 'Empty Core', 'Least core (extension)'], sessions: 'Sessions 15–17' },
  { s: 5, id: 'fairness', title: 'Fairness vs Stability', summary: 'Compare your deal with the Shapley value. A fair deal is not always a stable deal.', concepts: ['Shapley value', 'Marginal contribution', 'Axioms', 'Fairness vs stability'], sessions: 'Session 16' },
  { s: 6, id: 'vote', title: 'Boardroom Vote', summary: 'Consortium governance: board seats are not the same as voting power.', concepts: ['Shapley–Shubik index', 'Pivotal players', 'Voting power'], sessions: 'Session 16' },
  { s: 7, id: 'shock', title: 'Shock & Renegotiation', summary: 'Circumstances change. Renegotiate using BATNAs and Nash bargaining.', concepts: ['Incomplete contracts', 'Renegotiation', 'Nash bargaining', 'BATNA'], sessions: 'Sessions 17, 19' },
  { s: 8, id: 'final', title: 'Final Settlement', summary: 'Lock in the final deal and review your performance.', concepts: ['Efficiency', 'Stability', 'Fairness', 'Opportunity cost'], sessions: 'Session 20' },
];
export const ccStageOf = (st: number) => CC_STAGES[Math.min(CC_STAGES.length, Math.max(1, st)) - 1];

export function createCCGame(cfgIn: Partial<CCConfig> = {}): CCState {
  const config: CCConfig = { ...DEFAULT_CC_CONFIG, ...cfgIn };
  const scenario = SCENARIOS.find((s) => s.id === config.scenarioId) ?? SCENARIOS[0];
  let game = scenarioGame(scenario);
  if (config.customValues && config.customValues.length === game.v.length) game = { ...game, v: config.customValues.slice() };
  if (config.synergyScale !== undefined && config.synergyScale !== 1) {
    const k = Math.max(0, config.synergyScale);
    game = { ...game, v: game.v.map((v, m) => {
      if (popcount(m) <= 1) return v;
      const stand = members(m, game.n).reduce((a, i) => a + game.v[1 << i], 0);
      return Math.round((stand + k * (v - stand)) * 10) / 10;
    }) };
  }
  game.v[0] = 0;
  const pIdx = clamp(Math.round(config.playerIndex), 0, game.n - 1);
  const rng = new RNG(deriveSeed(config.seed, 'cc'));
  const personalities = scenario.companies.map((c) => c.personality);
  if (config.randomize) {
    const pool: Personality[] = ['rational', 'cooperative', 'opportunist', 'behavioural', 'adaptive'];
    personalities.forEach((_, i) => i !== pIdx && (personalities[i] = rng.pick(pool)));
  }
  if (config.difficulty === 'expert') personalities.forEach((_, i) => i !== pIdx && rng.bernoulli(0.5) && (personalities[i] = 'adaptive'));
  if (config.difficulty === 'beginner') personalities.forEach((p, i) => (personalities[i] = p === 'opportunist' ? 'rational' : p));
  const adaptiveBelief: Record<number, number> = {};
  personalities.forEach((p, i) => p === 'adaptive' && (adaptiveBelief[i] = 0.5));
  return {
    version: CC_VERSION,
    config: { ...config, playerIndex: pIdx },
    stage: 1,
    game,
    originalGame: JSON.parse(JSON.stringify(game)),
    scenario,
    personalities,
    revealed: config.difficulty === 'beginner' || config.difficulty === 'intermediate',
    dueDiligenceCost: 0,
    coalition: 1 << pIdx,
    partition: [...Array(game.n).keys()].map((i) => 1 << i),
    formationAttempts: [],
    proposals: [],
    allocation: null,
    negotiationRound: 0,
    valueLost: 0,
    breakdowns: 0,
    adaptiveBelief,
    log: [{ stage: 1, text: `${scenario.title}: you represent ${game.players[pIdx]}. ${scenario.description}`, kind: 'info' }],
    decisions: [],
    finalPayoffs: null,
    finished: false,
  };
}

export const ccClone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
function addLog(s: CCState, text: string, kind: 'info' | 'good' | 'bad' | 'event' = 'info') {
  s.log.push({ stage: s.stage, text, kind });
}
export const P = (s: CCState) => s.config.playerIndex;

/** Is a coalition's value visible to the player? */
export function visible(s: CCState, mask: number): boolean {
  return s.revealed || (mask & (1 << P(s))) !== 0 || popcount(mask) === 1;
}

/** Instability tolerance: when the full game's Core is empty, some excess (≤ least-core ε) is unavoidable. */
export function tolerance(s: CCState): number {
  const g = s.game;
  const lc = leastCore(g);
  const base = 0.005 * Math.max(1, g.v[fullMask(g.n)]);
  return lc.coreNonEmpty ? base : Math.max(base, lc.epsilon + 1e-6);
}

/**
 * Credible claim of company j given an allocation y (full indexing): the most j can secure by leading a
 * deviation WITHOUT the player — max over T ∋ j, T ∌ player of v(T) − Σ_{i∈T, i≠j} y_i — and at least v({j}).
 * Others in T must be paid at least what they currently get, so substitutes competing for the same partner
 * have low claims (unlike "Shapley within some other coalition").
 */
export function credibleClaim(s: CCState, j: number, y: number[]): { value: number; mask: number } {
  const g = s.game;
  let best = { value: g.v[1 << j], mask: 1 << j };
  for (let T = 1; T < 1 << g.n; T++) {
    if (!(T & (1 << j)) || T & (1 << P(s))) continue;
    let others = 0;
    for (const i of members(T, g.n)) if (i !== j) others += y[i];
    const c = g.v[T] - others;
    if (c > best.value + 1e-9) best = { value: c, mask: T };
  }
  return best;
}

/** Expected split of a prospective coalition S: Shapley if it is stable within S, otherwise the least core of S. */
export function expectedSplit(s: CCState, mask: number): { y: number[]; method: 'shapley' | 'leastcore' } {
  const g = s.game;
  const phi = shapleyWithin(g, mask);
  const { game, index } = subgame(g, mask);
  const inCore = checkCore(game, index.map((i) => phi[i])).inCore;
  if (inCore) return { y: phi, method: 'shapley' };
  const lc = leastCore(game);
  const y = new Array(g.n).fill(0);
  index.forEach((i, t) => (y[i] = lc.allocation[t]));
  return { y, method: 'leastcore' };
}

/** Payoffs of companies outside `mask` if they regroup optimally (Shapley within their own coalitions). */
function outsiderPayoffs(s: CCState, mask: number): number[] {
  const g = s.game;
  const y = new Array(g.n).fill(0);
  const rest = fullMask(g.n) & ~mask;
  if (rest) for (const T of bestPartition(g, rest).parts) {
    const phi = shapleyWithin(g, T);
    members(T, g.n).forEach((i) => (y[i] = phi[i]));
  }
  return y;
}

/** Back-compat helper used by the UI: credible claim given the expected split of the player's coalition. */
export function outsideOption(s: CCState, j: number): { value: number; mask: number } {
  const ys = expectedSplit(s, s.coalition | (1 << j)).y;
  const out = outsiderPayoffs(s, s.coalition | (1 << j));
  const y = ys.map((v, i) => (s.coalition & (1 << i) || i === j ? v : out[i]));
  return credibleClaim(s, j, y);
}

export function margin(p: Personality): number {
  return { rational: 0, cooperative: -0.01, opportunist: 0.03, behavioural: 0.01, adaptive: 0.01 }[p];
}

/* ---------------------- Stage 2: formation ---------------------- */
export function evaluateInvitation(s: CCState, mask: number): { accepted: boolean; refusals: { player: number; reason: string }[]; expected: number[] } {
  const g = s.game;
  const { y: ys } = expectedSplit(s, mask);
  const out = outsiderPayoffs(s, mask);
  const y = ys.map((v, i) => (mask & (1 << i) ? v : out[i]));
  const tol = tolerance(s);
  const refusals: { player: number; reason: string }[] = [];
  for (const j of members(mask, g.n)) {
    if (j === P(s)) continue;
    const c = credibleClaim(s, j, y);
    // formation is judged on credible claims only; personality margins show up later, in the sharing negotiation
    const need = c.value;
    if (y[j] < need - tol) refusals.push({ player: j, reason: `Expects about ₹${y[j].toFixed(0)} cr here but could credibly secure ≈₹${c.value.toFixed(0)} cr ${popcount(c.mask) === 1 ? 'alone' : `with ${members(c.mask, g.n).filter((k) => k !== j).map((k) => g.players[k]).join(' + ')}`}.` });
  }
  return { accepted: refusals.length === 0, refusals, expected: y };
}

/** Partition of the companies outside the player's coalition: they form their value-maximising structure. */
function outsidersPartition(s: CCState, mask: number): number[] {
  const rest = fullMask(s.game.n) & ~mask;
  if (!rest) return [];
  return bestPartition(s.game, rest).parts;
}

/* ---------------------- Stage 3: sharing ---------------------- */
export function allocationFor(s: CCState, method: AllocMethod, mask = s.coalition): number[] {
  const g = s.game;
  const ms = members(mask, g.n);
  const V = g.v[mask];
  const out = new Array(g.n).fill(0);
  if (method === 'equal') ms.forEach((i) => (out[i] = V / ms.length));
  else if (method === 'proportional') {
    const tot = ms.reduce((a, i) => a + Math.max(0, g.v[1 << i]), 0);
    ms.forEach((i) => (out[i] = tot > 0 ? (V * Math.max(0, g.v[1 << i])) / tot : V / ms.length));
  } else if (method === 'shapley') return shapleyWithin(g, mask);
  else if (method === 'leastcore') {
    const { game, index } = subgame(g, mask);
    const lc = leastCore(game);
    index.forEach((i, t) => (out[i] = lc.allocation[t]));
  } else if (method === 'bargaining') {
    // generalised NBS with disagreement = outside options: everyone gets d_i + equal share of the surplus
    const d = ms.map((i) => (i === P(s) ? g.v[1 << i] : outsideOption(s, i).value));
    const sur = V - d.reduce((a, b) => a + b, 0);
    ms.forEach((i, k) => (out[i] = d[k] + sur / ms.length));
  }
  return out;
}

export interface Response {
  player: number;
  accept: boolean;
  reason: string;
}
/** AI members' responses to an allocation of v(coalition). */
export function respond(s: CCState, x: number[]): Response[] {
  const g = s.game;
  const mask = s.coalition;
  const phiS = shapleyWithin(g, mask);
  const out = outsiderPayoffs(s, mask);
  const y = x.map((v, i) => (mask & (1 << i) ? v : out[i]));
  const tol = tolerance(s);
  const res: Response[] = [];
  for (const j of members(mask, g.n)) {
    if (j === P(s)) continue;
    const pers = s.personalities[j];
    const c = credibleClaim(s, j, y);
    let slack = margin(pers) * g.v[mask];
    if (pers === 'adaptive') {
      const pf = s.adaptiveBelief[j] ?? 0.5;
      slack = (0.04 * (1 - pf) - 0.01 * pf) * g.v[mask];
    }
    const need = c.value + slack;
    let accept = x[j] >= need - tol;
    let reason = accept ? 'Covers everything it could credibly get elsewhere.' : popcount(c.mask) === 1 ? `Below its standalone value (₹${c.value.toFixed(0)} cr).` : `${members(c.mask, g.n).map((k) => g.players[k]).join(' + ')} could do better on their own: it could credibly claim ≈₹${c.value.toFixed(0)} cr (blocking coalition).`;
    if (accept && pers === 'behavioural' && x[j] < 0.8 * phiS[j] && x[P(s)] > phiS[P(s)] + 1e-6) {
      accept = false;
      reason = 'Rejects on fairness grounds: its share is far below its marginal contribution while you take more than yours.';
    }
    if (accept && pers === 'opportunist' && x[j] < Math.min(phiS[j], need + 0.05 * g.v[mask]) * 0.95 && x[P(s)] > phiS[P(s)] + 1e-6) {
      accept = false;
      reason = 'Holds out for a larger share (opportunistic bargaining).';
    }
    res.push({ player: j, accept, reason });
  }
  return res;
}

/** AI counter-proposal: raise each objector to what it demands, funded by the player. */
export function counterProposal(s: CCState, x: number[], responses: Response[]): number[] {
  const g = s.game;
  const phiS = shapleyWithin(g, s.coalition);
  const out = outsiderPayoffs(s, s.coalition);
  const y = x.slice();
  for (const r of responses) {
    if (r.accept) continue;
    const full = y.map((v, i) => (s.coalition & (1 << i) ? v : out[i]));
    const c = credibleClaim(s, r.player, full).value + Math.max(0, margin(s.personalities[r.player])) * g.v[s.coalition];
    const fairFloor = s.personalities[r.player] === 'behavioural' || s.personalities[r.player] === 'opportunist' ? Math.min(phiS[r.player], c + 0.05 * g.v[s.coalition]) * 0.95 : 0;
    const need = Math.max(c, fairFloor);
    const delta = Math.max(0, need - y[r.player]);
    y[r.player] += delta;
    y[P(s)] -= delta;
  }
  return y;
}

/* ---------------------- Decisions ---------------------- */
export interface CCDecision {
  research?: boolean; // stage 1 due diligence
  invite?: number; // stage 2 coalition mask (must include player)
  proposal?: number[]; // stage 3 allocation
  acceptCounter?: boolean;
  walkAway?: boolean;
  concession?: boolean; // stage 4: pay concessions to remove blocking
  fairnessChoice?: 'keep' | 'shapley' | 'leastcore' | 'custom';
  fairnessCustom?: number[];
  voteSidePayment?: { to: number; amount: number } | null;
  shockChoice?: 'nbs' | 'shapley' | 'hold' | 'release';
}

export function applyCCDecision(prev: CCState, d: CCDecision): CCState {
  const s = ccClone(prev);
  const g = s.game;
  const me = P(s);
  const st = s.stage;
  const title = ccStageOf(st).title;
  let summary = '';
  let advance = true;
  if (s.finished) throw new Error('The game is over.');
  if (st === 1) {
    if (d.research && !s.revealed) {
      s.revealed = true;
      s.dueDiligenceCost = Math.round(0.01 * g.v[fullMask(g.n)]);
      addLog(s, `Due diligence completed for ₹${s.dueDiligenceCost} crore: you can now see the value of every coalition.`, 'info');
    }
    summary = d.research ? 'Commissioned due diligence' : 'Proceeded with available information';
  } else if (st === 2) {
    const mask = (d.invite ?? 1 << me) | (1 << me);
    const ev = evaluateInvitation(s, mask);
    s.formationAttempts.push({ mask, accepted: ev.accepted, refusals: ev.refusals });
    if (ev.accepted) {
      s.coalition = mask;
      s.partition = [mask, ...outsidersPartition(s, mask)];
      summary = `Formed ${members(mask, g.n).map((i) => g.players[i]).join(' + ')} (value ₹${g.v[mask].toFixed(0)} cr)`;
      addLog(s, summary + '.', 'good');
    } else {
      advance = s.formationAttempts.length >= 3;
      summary = `Invitation to ${members(mask, g.n).filter((i) => i !== me).map((i) => g.players[i]).join(', ')} refused`;
      addLog(s, `${summary}: ${ev.refusals.map((r) => `${g.players[r.player]} — ${r.reason}`).join(' ')}`, 'bad');
      if (advance) {
        // after three refusals the player is left with the best coalition that will accept, or alone
        let best = 1 << me;
        for (let T = 1; T < 1 << g.n; T++) if (T & (1 << me) && evaluateInvitation(s, T).accepted && shapleyWithin(g, T)[me] > shapleyWithin(g, best)[me] + 1e-9) best = T;
        s.coalition = best;
        s.partition = [best, ...outsidersPartition(s, best)];
        addLog(s, `Deadline: the market settles with you in ${members(best, g.n).map((i) => g.players[i]).join(' + ')}.`, 'event');
      }
    }
  } else if (st === 3) {
    const mask = s.coalition;
    if (popcount(mask) === 1) {
      s.allocation = currentFullAllocation(s, allocationFor(s, 'equal', mask));
      summary = 'Operating alone — nothing to split';
    } else if (d.walkAway) {
      s.breakdowns++;
      s.coalition = 1 << me;
      s.partition = [1 << me, ...outsidersPartition(s, 1 << me)];
      s.allocation = currentFullAllocation(s, allocationFor(s, 'equal', 1 << me));
      summary = 'Walked away from the negotiation';
      addLog(s, 'You walked away. Your former partners regroup without you.', 'bad');
    } else if (d.acceptCounter) {
      const last = s.proposals[s.proposals.length - 1];
      const counter = last && last.by !== 'you' ? last.allocation : null;
      if (!counter) throw new Error('There is no counter-proposal to accept.');
      s.allocation = currentFullAllocation(s, counter);
      summary = `Accepted the counter-proposal (your share ₹${counter[me].toFixed(0)} cr)`;
      addLog(s, summary + '.', 'good');
    } else {
      const x = (d.proposal ?? allocationFor(s, 'shapley')).slice();
      const V = g.v[mask] * (1 - s.config.delayCost * s.negotiationRound);
      const tot = members(mask, g.n).reduce((a, i) => a + x[i], 0);
      if (Math.abs(tot - V) > 0.5 && Math.abs(tot - g.v[mask]) > 0.5) throw new Error(`Allocations must add up to the coalition value (₹${V.toFixed(1)} cr). Currently ₹${tot.toFixed(1)} cr.`);
      if (members(mask, g.n).some((i) => x[i] < -1e-9)) throw new Error('Allocations cannot be negative.');
      // scale to current (delay-reduced) value
      const scale = tot > 0 ? V / tot : 1;
      members(mask, g.n).forEach((i) => (x[i] *= scale));
      const res = respond(s, x);
      // adaptive learners update P(player is fair) from the generosity of the offer
      const phiS = shapleyWithin(g, mask);
      for (const j of Object.keys(s.adaptiveBelief).map(Number)) {
        if (!(mask & (1 << j))) continue;
        const generous = x[j] >= phiS[j] * 0.97;
        s.adaptiveBelief[j] = bayesUpdate([s.adaptiveBelief[j], 1 - s.adaptiveBelief[j]], generous ? [0.8, 0.3] : [0.2, 0.7]).posterior[0];
      }
      s.proposals.push({ round: s.negotiationRound + 1, by: 'you', allocation: x, responses: res });
      if (res.every((r) => r.accept)) {
        s.allocation = currentFullAllocation(s, x);
        summary = `Proposal accepted in round ${s.negotiationRound + 1} (your share ₹${x[me].toFixed(0)} cr)`;
        addLog(s, summary + '.', 'good');
      } else {
        s.negotiationRound++;
        const counter = counterProposal(s, x, res);
        const V2 = g.v[mask] * (1 - s.config.delayCost * s.negotiationRound);
        const t2 = members(mask, g.n).reduce((a, i) => a + counter[i], 0);
        members(mask, g.n).forEach((i) => (counter[i] *= t2 > 0 ? V2 / t2 : 1));
        s.valueLost = g.v[mask] - V2;
        const objectors = res.filter((r) => !r.accept).map((r) => r.player);
        s.proposals.push({ round: s.negotiationRound, by: g.players[objectors[0]], allocation: counter, responses: [] });
        addLog(s, `Rejected by ${objectors.map((i) => g.players[i]).join(', ')}. Counter-proposal: your share ₹${counter[me].toFixed(0)} cr. Delay has cost ₹${s.valueLost.toFixed(0)} cr so far.`, 'bad');
        summary = `Proposal rejected (round ${s.negotiationRound})`;
        advance = false;
        if (s.negotiationRound >= 4 || counter[me] < g.v[1 << me]) {
          // deadline: negotiation collapses
          s.breakdowns++;
          s.coalition = 1 << me;
          s.partition = [1 << me, ...outsidersPartition(s, 1 << me)];
          s.allocation = currentFullAllocation(s, allocationFor(s, 'equal', 1 << me));
          addLog(s, 'Negotiation deadline passed — the consortium collapses and your partners regroup without you.', 'bad');
          summary = 'Negotiation collapsed at the deadline';
          advance = true;
        }
      }
    }
  } else if (st === 4) {
    const x = s.allocation!;
    const chk = checkCore(g, x);
    const blocking = chk.blocking.filter((b) => (b.mask & s.coalition) !== 0 && !(b.mask & (1 << me)));
    let concession = 0;
    let defected: number | null = null;
    let text = '';
    if (d.concession && blocking.length) {
      // pay the minimum needed so no blocking coalition of partners remains (greedy on largest excess)
      const y = x.slice();
      for (let it = 0; it < 20; it++) {
        const c = checkCore(g, y).blocking.filter((b) => (b.mask & s.coalition) !== 0 && !(b.mask & (1 << me)));
        if (!c.length) break;
        const b = c[0];
        const ms = members(b.mask & s.coalition, g.n);
        const each = b.excess / Math.max(1, ms.length) + 1e-6;
        ms.forEach((i) => (y[i] += each));
        y[me] -= each * ms.length;
        concession += each * ms.length;
      }
      if (y[me] >= g.v[1 << me]) {
        s.allocation = y;
        text = `You paid ₹${concession.toFixed(1)} cr in concessions to remove every blocking coalition among your partners.`;
      } else {
        concession = 0;
        text = 'Removing every blocking coalition would leave you below your standalone value — concessions were not affordable.';
      }
    }
    const after = checkCore(g, s.allocation!).blocking.filter((b) => (b.mask & s.coalition) !== 0 && !(b.mask & (1 << me)));
    if (after.length) {
      const b = after[0];
      const ms = members(b.mask, g.n);
      const threshold = Math.max(0.01 * g.v[fullMask(g.n)], tolerance(s));
      const rational = ms.every((i) => s.personalities[i] !== 'cooperative');
      if (b.excess > threshold && rational) {
        defected = b.mask;
        s.breakdowns++;
        const newMine = s.coalition & ~b.mask;
        s.coalition = newMine;
        // the blocking coalition forms; the rest regroup optimally
        const rest = fullMask(g.n) & ~b.mask & ~newMine;
        s.partition = [newMine, b.mask, ...(rest ? bestPartition(g, rest).parts : [])].filter((m) => m);
        const y = currentFullAllocation(s, allocationFor(s, popcount(newMine) > 1 ? 'shapley' : 'equal', newMine));
        s.allocation = y;
        text += ` ${ms.map((i) => g.players[i]).join(' + ')} broke away to earn ₹${g.v[b.mask].toFixed(0)} cr on their own (excess ₹${b.excess.toFixed(0)} cr). Your consortium shrank.`;
      } else text += ` A blocking coalition exists (${ms.map((i) => g.players[i]).join(' + ')}, excess ₹${b.excess.toFixed(1)} cr) but did not act on it this time.`;
    } else text += text ? '' : ' Stress test passed: no group of partners can do better on its own.';
    s.stress = { blockingBefore: blocking, concession, defected, text: text.trim() };
    addLog(s, s.stress.text, defected !== null ? 'bad' : 'good');
    summary = defected !== null ? 'Blocking coalition defected' : d.concession ? `Paid concessions ₹${concession.toFixed(0)} cr` : 'Kept allocation';
  } else if (st === 5) {
    const choice = d.fairnessChoice ?? 'keep';
    const mask = s.coalition;
    const cur = s.allocation!;
    let target = cur;
    if (choice === 'shapley') target = currentFullAllocation(s, shapleyWithin(g, mask));
    if (choice === 'leastcore') target = currentFullAllocation(s, allocationFor(s, 'leastcore', mask));
    if (choice === 'custom' && d.fairnessCustom) target = currentFullAllocation(s, d.fairnessCustom);
    let accepted = true;
    let text = 'You kept the current allocation.';
    if (choice !== 'keep' && popcount(mask) > 1) {
      // unanimity: losers accept only if the new split is "justified" (fair & no worse than their outside option)
      const losers = members(mask, g.n).filter((i) => i !== me && target[i] < cur[i] - 1e-6);
      const vetoes = losers.filter((i) => {
        const out = outsideOption(s, i).value;
        if (target[i] < out - 1e-6) return true;
        return s.personalities[i] === 'opportunist' || s.personalities[i] === 'rational';
      });
      const tot = members(mask, g.n).reduce((a, i) => a + target[i], 0);
      if (Math.abs(tot - members(mask, g.n).reduce((a, i) => a + cur[i], 0)) > 0.5) {
        accepted = false;
        text = 'The proposed allocation does not add up to the coalition value.';
      } else if (vetoes.length) {
        accepted = false;
        text = `${vetoes.map((i) => g.players[i]).join(', ')} vetoed the change: they would lose relative to the current deal.`;
      } else {
        s.allocation = target;
        text = `All partners agreed to move to the ${choice === 'leastcore' ? 'least-core (most stable)' : choice} allocation.`;
      }
    }
    s.fairness = { choice, accepted, text };
    addLog(s, text, accepted ? 'good' : 'bad');
    summary = `Fairness review: ${choice} (${accepted ? 'agreed' : 'vetoed'})`;
  } else if (st === 6) {
    const mask = s.coalition;
    const ms = members(mask, g.n);
    const weights = g.players.map((_, i) => (mask & (1 << i) ? s.scenario.companies[i].votingWeight : 0));
    const total = weights.reduce((a, b) => a + b, 0);
    const quotaShare = s.config.quota ?? s.scenario.quota;
    const quota = quotaShare * total;
    const ss = ms.length > 1 ? shapleyShubik({ players: g.players, weights, quota }).index : g.players.map((_, i) => (i === me ? 1 : 0));
    const pref = s.scenario.companies.map((c) => c.prefersOption);
    const myPref = pref[me];
    const stake = 0.03 * g.v[mask];
    let paidTo: number | null = null;
    let side = 0;
    const votesFor = ms.filter((i) => {
      if (i === me) return true;
      if (pref[i] === myPref) return true;
      if (d.voteSidePayment && d.voteSidePayment.to === i && d.voteSidePayment.amount >= 0.5 * stake - 1e-9) {
        paidTo = i;
        side = d.voteSidePayment.amount;
        return true;
      }
      return false;
    });
    const wFor = votesFor.reduce((a, i) => a + weights[i], 0);
    const passed = ms.length === 1 || wFor >= quota - 1e-9;
    const x = s.allocation!.slice();
    if (paidTo !== null) {
      x[paidTo] += side;
      x[me] -= side;
    }
    // project specification affects value split: winners of the vote gain, others lose (transfer, zero-sum)
    const delta = stake;
    const losersIdx = ms.filter((i) => pref[i] !== (passed ? myPref : pref.find((p) => p !== myPref) ?? myPref));
    const winnersIdx = ms.filter((i) => !losersIdx.includes(i));
    if (ms.length > 1 && losersIdx.length && winnersIdx.length) {
      winnersIdx.forEach((i) => (x[i] += delta / winnersIdx.length));
      losersIdx.forEach((i) => (x[i] -= delta / losersIdx.length));
    }
    s.allocation = x;
    const text = ms.length === 1 ? 'You control your own project — no vote needed.' : `Your preferred specification ${passed ? 'PASSED' : 'FAILED'} with ${(100 * wFor / total).toFixed(0)}% of board weight (quota ${(quotaShare * 100).toFixed(0)}%).${paidTo !== null ? ` You paid ${g.players[paidTo]} ₹${side.toFixed(1)} cr for its vote.` : ''}`;
    s.vote = { weights, quota, index: ss, votesFor, passed, sidePayment: side, paidTo, text };
    addLog(s, text, passed ? 'good' : 'bad');
    summary = text;
  } else if (st === 7) {
    const before = ccClone(g);
    const shRng = new RNG(deriveSeed(s.config.seed, 'cc-shock'));
    const occurs = shRng.next() < (s.config.shockProb ?? 1);
    const scale = s.config.randomize ? shRng.uniform(0.7, 1.3) : 1;
    const sh = occurs ? { ...s.scenario.shock, magnitude: s.scenario.shock.kind === 'outsideOffer' ? s.scenario.shock.magnitude * scale : s.scenario.shock.magnitude * scale } : { ...s.scenario.shock, kind: 'none' as const, text: 'No shock this time: project conditions stayed as planned.', magnitude: 0 };
    const tIdx = s.scenario.companies.findIndex((c) => c.key === sh.target);
    // update characteristic function consistently
    for (let T = 1; T < 1 << g.n; T++) {
      if (!(T & (1 << tIdx))) continue;
      if (sh.kind === 'costOverrun') g.v[T] = Math.round(g.v[T] * (1 - sh.magnitude) * 10) / 10;
      if (sh.kind === 'newPartner') g.v[T] += sh.magnitude;
    }
    if (sh.kind === 'outsideOffer') g.v[1 << tIdx] = Math.max(g.v[1 << tIdx], sh.magnitude);
    const mask = s.coalition;
    const ms = members(mask, g.n);
    const Vnew = g.v[mask];
    // re-scale current allocation to the new value (pro-rata change) as the starting point
    const cur = s.allocation!.slice();
    const oldV = ms.reduce((a, i) => a + cur[i], 0);
    const scaled = cur.slice();
    ms.forEach((i) => (scaled[i] = oldV > 0 ? (cur[i] * Vnew) / oldV : Vnew / ms.length));
    // who is now below its outside option?
    const threatened = ms.filter((i) => i !== me && scaled[i] < outsideOption(s, i).value - 1e-6).sort((a, b) => outsideOption(s, b).value - scaled[b] - (outsideOption(s, a).value - scaled[a]))[0] ?? null;
    const shapleyAfter = shapleyWithin(g, mask);
    let nbs: number[] | null = null;
    let text2 = '';
    const choice = d.shockChoice ?? 'hold';
    let final = scaled;
    if (threatened !== null) {
      const out = outsideOption(s, threatened).value;
      const othersPay = ms.filter((i) => i !== me && i !== threatened).reduce((a, i) => a + scaled[i], 0);
      const pie = Vnew - othersPay;
      const without = mask & ~(1 << threatened);
      const myDisagree = popcount(without) > 1 ? shapleyWithin(g, without)[me] : g.v[1 << me];
      const nb = nashBargainingSplit(pie, myDisagree, out, 0.5);
      nbs = scaled.slice();
      nbs[me] = nb.x1;
      nbs[threatened] = nb.x2;
      if (choice === 'nbs' && nb.feasible) {
        final = nbs;
        text2 = `You renegotiated with ${g.players[threatened]} using Nash bargaining: it receives ₹${nb.x2.toFixed(0)} cr (outside option ₹${out.toFixed(0)} cr + half the surplus).`;
      } else if (choice === 'shapley') {
        final = currentFullAllocation(s, shapleyAfter);
        if (final[threatened] < out - 1e-6) {
          text2 = `Shapley share (₹${final[threatened].toFixed(0)} cr) is below ${g.players[threatened]}'s outside option (₹${out.toFixed(0)} cr) — it leaves.`;
          final = releasePartner(s, threatened);
        } else text2 = `Everyone moved to the new Shapley allocation; ${g.players[threatened]} stays.`;
      } else if (choice === 'release' || choice === 'hold' || !nb.feasible) {
        text2 = choice === 'hold' ? `You refused to renegotiate. ${g.players[threatened]} takes its outside offer and leaves.` : `You let ${g.players[threatened]} go and restructured the consortium.`;
        final = releasePartner(s, threatened);
      } else final = nbs;
    } else {
      text2 = 'No partner is below its outside option after the shock: the existing contract survives (adjusted pro rata).';
      if (choice === 'shapley') final = currentFullAllocation(s, shapleyAfter);
    }
    s.allocation = final;
    s.shock = { text: sh.text, before, threatened, nbs, shapleyAfter, choice, text2 };
    addLog(s, `SHOCK — ${sh.text}`, 'event');
    addLog(s, text2, threatened !== null && s.coalition & (1 << threatened) ? 'good' : 'info');
    summary = `Shock response: ${choice}`;
  } else if (st === 8) {
    s.finalPayoffs = finalPayoffs(s);
    s.finished = true;
    summary = 'Final settlement signed';
    addLog(s, `Final settlement: your payoff ₹${s.finalPayoffs[me].toFixed(0)} crore.`, 'info');
  }
  s.decisions.push({ stage: st, title, summary, raw: d });
  if (advance && !s.finished) s.stage = st + 1;
  return s;
}

function releasePartner(s: CCState, j: number): number[] {
  const g = s.game;
  const newMine = s.coalition & ~(1 << j);
  s.coalition = newMine;
  const rest = fullMask(g.n) & ~newMine;
  s.partition = [newMine, ...(rest ? bestPartition(g, rest).parts : [])];
  s.breakdowns++;
  return currentFullAllocation(s, allocationFor(s, popcount(newMine) > 1 ? 'shapley' : 'equal', newMine));
}

/** Combine the player's coalition split with outsiders' (Shapley within their coalitions). */
export function currentFullAllocation(s: CCState, mine: number[]): number[] {
  const g = s.game;
  const out = new Array(g.n).fill(0);
  for (const T of s.partition) {
    if (T === s.coalition) members(T, g.n).forEach((i) => (out[i] = mine[i]));
    else {
      const phi = shapleyWithin(g, T);
      members(T, g.n).forEach((i) => (out[i] = phi[i]));
    }
  }
  return out;
}

export function finalPayoffs(s: CCState): number[] {
  const x = (s.allocation ?? currentFullAllocation(s, allocationFor(s, 'equal'))).slice();
  x[P(s)] -= s.dueDiligenceCost;
  return x;
}

/* ---------------------- Scoring ---------------------- */
export function scoreCC(s: CCState) {
  const g = s.game;
  const me = P(s);
  const x = s.finalPayoffs ?? finalPayoffs(s);
  // benchmark: Shapley value of the game as it finally stands (after any shock), so exogenous shocks are not scored as mistakes
  const phiFull = shapley(s.game);
  const bp = bestPartition(g);
  const realised = s.partition.reduce((a, T) => a + g.v[T], 0);
  const eff = bp.value > 0 ? realised / bp.value : 1;
  const lc = leastCore(g);
  const chk = checkCore(g, x.map((v, i) => (i === me ? v + s.dueDiligenceCost : v)));
  const N = fullMask(g.n);
  const isGrand = s.coalition === N;
  let stab: number;
  let stabDetail: string;
  if (isGrand) {
    if (lc.coreNonEmpty) {
      stab = chk.inCore ? 100 : clamp(100 - (300 * Math.max(0, chk.maxExcess)) / g.v[N], 0, 100);
      stabDetail = chk.inCore ? 'Your final allocation is in the Core: no coalition can block it.' : `Outside the Core: the largest blocking excess is ₹${chk.maxExcess.toFixed(1)} cr.`;
    } else {
      stab = clamp(100 - (300 * Math.max(0, chk.maxExcess - lc.epsilon)) / g.v[N], 0, 100);
      stabDetail = `The Core is empty (least-core ε = ₹${lc.epsilon.toFixed(1)} cr), so you are scored against the least-core benchmark, not an impossible target. Your max excess: ₹${chk.maxExcess.toFixed(1)} cr.`;
    }
  } else {
    // smaller coalition: stability within the realised structure (no blocking coalition involving your members)
    const blk = chk.blocking.filter((b) => b.mask & s.coalition);
    const worst = blk.length ? blk[0].excess : 0;
    stab = clamp(100 - (300 * Math.max(0, worst - Math.max(0, lc.epsilon))) / Math.max(1, g.v[N]), 0, 100);
    stabDetail = blk.length ? `Coalitions involving your consortium could still gain ₹${worst.toFixed(1)} cr by re-forming.` : 'No coalition involving your consortium can profitably re-form.';
  }
  const phiS = shapleyWithin(g, s.coalition);
  const vS = g.v[s.coalition];
  const dist = members(s.coalition, g.n).reduce((a, i) => a + Math.abs((i === me ? x[i] + s.dueDiligenceCost : x[i]) - phiS[i]), 0);
  const fair = popcount(s.coalition) > 1 ? clamp(100 - (200 * dist) / Math.max(1, vS), 0, 100) : 60;
  const payScore = clamp(60 + 100 * (x[me] / Math.max(1, phiFull[me]) - 1), 0, 100);
  const negScore = clamp(100 - 15 * s.breakdowns - 10 * Math.max(0, s.negotiationRound - 1) - (100 * s.valueLost) / Math.max(1, g.v[N]), 0, 100);
  const govScore = s.vote ? (s.vote.passed ? 100 : 40) : 60;
  const components = [
    { id: 'payoff', label: 'Your individual payoff', weight: 0.35, score: payScore, detail: `Final payoff ₹${x[me].toFixed(0)} cr vs. your Shapley value in the full game after the shock ₹${phiFull[me].toFixed(0)} cr. Score = 60 + 100 × (payoff ÷ Shapley − 1).` },
    { id: 'efficiency', label: 'Joint value created', weight: 0.2, score: clamp(eff * 100, 0, 100), detail: `Realised coalition structure creates ₹${realised.toFixed(0)} cr vs. the value-maximising structure ₹${bp.value.toFixed(0)} cr (${(eff * 100).toFixed(0)}%).` },
    { id: 'stability', label: 'Coalition stability', weight: 0.2, score: stab, detail: stabDetail },
    { id: 'fairness', label: 'Allocation fairness', weight: 0.1, score: fair, detail: popcount(s.coalition) > 1 ? `Total distance from the Shapley split of your coalition: ₹${dist.toFixed(0)} cr. Score = 100 − 200 × distance ÷ coalition value.` : 'You operated alone; neutral fairness score.' },
    { id: 'negotiation', label: 'Negotiation effectiveness', weight: 0.1, score: negScore, detail: `${s.breakdowns} breakdown(s), ${s.negotiationRound} rejected round(s), ₹${s.valueLost.toFixed(0)} cr lost to delay.` },
    { id: 'governance', label: 'Governance influence', weight: 0.05, score: govScore, detail: s.vote ? s.vote.text : 'No vote held.' },
  ];
  return { total: components.reduce((a, c) => a + c.weight * c.score, 0), components, payoff: x[me], shapleyFull: phiFull[me], efficiency: eff, inCore: chk.inCore, coreEmpty: !lc.coreNonEmpty, leastCoreEps: lc.epsilon, bestPartition: bp };
}

export { SCENARIOS };
