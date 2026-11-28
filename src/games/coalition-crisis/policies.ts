/**
 * Automated coalition strategies for Simulation Mode, counterfactuals and benchmarks.
 */
import { checkCore, fullMask, members, shapleyWithin, shapleyShubik } from '../../engines/cooperative';
import { allocationFor, applyCCDecision, createCCGame, evaluateInvitation, P, type CCConfig, type CCDecision, type CCState } from './engine';

export type CCPolicyId = 'equal' | 'shapley' | 'proportional' | 'leastcore' | 'bargaining' | 'selfish' | 'adaptive';
export const CC_POLICIES: { id: CCPolicyId; label: string; description: string }[] = [
  { id: 'equal', label: 'Equal allocation', description: 'Invite everyone; propose an equal split; accept counter-offers.' },
  { id: 'shapley', label: 'Shapley allocation', description: 'Invite everyone; propose the Shapley value; move to Shapley after shocks.' },
  { id: 'proportional', label: 'Standalone-proportional', description: 'Split in proportion to standalone values.' },
  { id: 'leastcore', label: 'Core-feasible (least core)', description: 'Propose the least-core allocation (a Core allocation whenever the Core is non-empty); pay concessions to remove blocking.' },
  { id: 'bargaining', label: 'Bargaining-based', description: 'Everyone gets their outside option plus an equal share of the surplus; Nash bargaining after shocks.' },
  { id: 'selfish', label: 'Self-interested hard-liner', description: 'Demands 130% of its Shapley share, refuses to renegotiate.' },
  { id: 'adaptive', label: 'Adaptive coalition builder', description: 'Buys information, forms the coalition that maximises its fair share, uses Shapley when it is in the Core and the least core otherwise, buys pivotal votes when cheap, Nash-bargains after shocks.' },
];

export function ccPolicyDecision(s: CCState, id: CCPolicyId): CCDecision {
  const g = s.game;
  const me = P(s);
  const N = fullMask(g.n);
  switch (s.stage) {
    case 1:
      return { research: id === 'adaptive' && !s.revealed };
    case 2: {
      if (id === 'adaptive') {
        let best = 1 << me;
        for (let T = 1; T <= N; T++) if (T & (1 << me) && evaluateInvitation(s, T).accepted && shapleyWithin(g, T)[me] > shapleyWithin(g, best)[me] + 1e-9) best = T;
        return { invite: best };
      }
      // try the grand coalition first, then the largest accepted coalition
      if (!s.formationAttempts.length) return { invite: N };
      let best = 1 << me;
      for (let T = 1; T <= N; T++) if (T & (1 << me) && evaluateInvitation(s, T).accepted && g.v[T] > g.v[best]) best = T;
      return { invite: best };
    }
    case 3: {
      const last = s.proposals[s.proposals.length - 1];
      if (last && last.by !== 'you') {
        if (id === 'selfish' && s.negotiationRound < 2) {
          const x = allocationFor(s, 'shapley');
          x[me] *= 1.15;
          return { proposal: renorm(s, x) };
        }
        return { acceptCounter: true };
      }
      let method: 'equal' | 'proportional' | 'shapley' | 'leastcore' | 'bargaining' = 'shapley';
      if (id === 'equal' || id === 'proportional' || id === 'leastcore' || id === 'bargaining') method = id;
      if (id === 'adaptive') {
        const sh = allocationFor(s, 'shapley');
        method = checkCore(subgameCore(s), members(s.coalition, g.n).map((i) => sh[i])).inCore ? 'shapley' : 'leastcore';
      }
      const x = allocationFor(s, method);
      if (id === 'selfish') x[me] *= 1.3;
      return { proposal: renorm(s, x) };
    }
    case 4:
      return { concession: id === 'leastcore' || id === 'adaptive' };
    case 5:
      if (id === 'shapley') return { fairnessChoice: 'shapley' };
      if (id === 'adaptive' || id === 'leastcore') return { fairnessChoice: 'leastcore' };
      return { fairnessChoice: 'keep' };
    case 6: {
      if (id !== 'adaptive') return { voteSidePayment: null };
      // pay the cheapest pivotal opponent if my side lacks the quota
      const ms = members(s.coalition, g.n);
      const w = g.players.map((_, i) => (s.coalition & (1 << i) ? s.scenario.companies[i].votingWeight : 0));
      const total = w.reduce((a, b) => a + b, 0);
      const pref = s.scenario.companies.map((c) => c.prefersOption);
      const q = s.config.quota ?? s.scenario.quota;
      const mine = ms.filter((i) => pref[i] === pref[me]).reduce((a, i) => a + w[i], 0);
      if (mine >= q * total || ms.length < 2) return { voteSidePayment: null };
      const ss = shapleyShubik({ players: g.players, weights: w, quota: q * total }).index;
      const cand = ms.filter((i) => pref[i] !== pref[me] && mine + w[i] >= q * total).sort((a, b) => ss[b] - ss[a])[0];
      return { voteSidePayment: cand !== undefined ? { to: cand, amount: 0.5 * 0.03 * g.v[s.coalition] } : null };
    }
    case 7:
      return { shockChoice: id === 'selfish' ? 'hold' : id === 'shapley' ? 'shapley' : 'nbs' };
    default:
      return {};
  }
}
function renorm(s: CCState, x: number[]) {
  const g = s.game;
  const ms = members(s.coalition, g.n);
  const V = g.v[s.coalition] * (1 - s.config.delayCost * s.negotiationRound);
  const tot = ms.reduce((a, i) => a + x[i], 0);
  return x.map((v, i) => (ms.includes(i) ? (tot > 0 ? (v * V) / tot : V / ms.length) : 0));
}
function subgameCore(s: CCState) {
  const g = s.game;
  const ms = members(s.coalition, g.n);
  const v = new Array(1 << ms.length).fill(0);
  for (let m = 1; m < 1 << ms.length; m++) {
    let big = 0;
    ms.forEach((i, t) => m & (1 << t) && (big |= 1 << i));
    v[m] = g.v[big];
  }
  return { n: ms.length, players: ms.map((i) => g.players[i]), v };
}

export function ccPolicyStep(s: CCState, id: CCPolicyId): CCState {
  return applyCCDecision(s, ccPolicyDecision(s, id));
}
export function runCCPolicy(cfg: Partial<CCConfig>, id: CCPolicyId): CCState {
  let s = createCCGame(cfg);
  let guard = 0;
  while (!s.finished && guard++ < 40) s = ccPolicyStep(s, id);
  return s;
}
