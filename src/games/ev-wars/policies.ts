/**
 * Automated EV Wars strategies (decision rules) used by Simulation Mode,
 * counterfactual replays and the score benchmark. They see exactly what a
 * human player sees: public parameters, history and their own firm's data.
 */
import { backwardInduction } from '../../engines/sequential';
import { dominance, pureNash } from '../../engines/normalForm';
import { shapley } from '../../engines/cooperative';
import {
  applyDecision,
  bayesEvidence,
  createEVGame,
  entryAnalysis,
  forecastQuarter,
  partnershipGame,
  playerSoftReference,
  rdMatrix,
  stageOf,
  type EVConfig,
  type EVDecision,
  type EVState,
} from './engine';

export type EVPolicyId = 'aggressive' | 'moderate' | 'wait' | 'lowcost' | 'differentiation' | 'adaptive';
export const EV_POLICIES: { id: EVPolicyId; label: string; description: string }[] = [
  { id: 'aggressive', label: 'Aggressive expansion', description: 'Large entry, aggressive capacity, produce at capacity, price below equilibrium, invest in R&D, demand an above-Shapley alliance share.' },
  { id: 'moderate', label: 'Moderate investment', description: 'Pilot entry, moderate capacity, Cournot best response, static Nash pricing, invest in R&D, accept the Shapley share.' },
  { id: 'wait', label: 'Wait and observe', description: 'Delay entry, limited capacity, best-respond on output, price slightly above equilibrium, skip R&D.' },
  { id: 'lowcost', label: 'Low-cost competition', description: 'Pilot entry with flexible outsourcing, high output, price below equilibrium, no R&D.' },
  { id: 'differentiation', label: 'Product differentiation', description: 'Pilot entry, moderate capacity, R&D, market research, disciplined (above-equilibrium) pricing, join the alliance.' },
  { id: 'adaptive', label: 'Theory-guided adaptive', description: 'Uses the analytical engine at every stage: backward induction on entry, best responses on output and price, dominance on R&D, Bayesian updating, Shapley-based alliance proposals, mitigation of shocks.' },
];

export function policyDecision(s: EVState, id: EVPolicyId): EVDecision {
  const q = s.quarter;
  const st = stageOf(q);
  const d: EVDecision = {};
  // stage decisions
  if (q === 1) {
    if (id === 'aggressive') d.entry = 'large';
    else if (id === 'wait') d.entry = 'delay';
    else if (id === 'adaptive') {
      // assume the incumbent's reputation motive is unknown: use a 50/50 mix of 0 and 70 (expected-payoff over BI outcomes)
      const evOf = (rep: number) => {
        const an = entryAnalysis(s, rep);
        const bi = backwardInduction(an.tree);
        const val = (node: 'incL' | 'incP', base: 'L' | 'P') => an.payoffs[`${base}${bi.choice[node] === 0 ? 'A' : 'F'}`][0];
        return { large: val('incL', 'L'), pilot: val('incP', 'P'), delay: an.payoffs.D[0] };
      };
      const a = evOf(0);
      const b = evOf(70);
      const opts = (['large', 'pilot', 'delay'] as const).map((k) => [k, 0.5 * a[k] + 0.5 * b[k]] as const);
      d.entry = opts.sort((x, y) => y[1] - x[1])[0][0];
    } else d.entry = 'pilot';
  }
  if (q === 2) d.capacity = id === 'aggressive' ? 'aggressive' : id === 'wait' ? 'limited' : id === 'lowcost' ? 'flexible' : 'moderate';
  if (q === 4) {
    if (id === 'adaptive') {
      const m = rdMatrix(s);
      const dm = dominance(m);
      if (dm.rowDominant !== null) d.rd = dm.rowDominant === 0 ? 'invest' : 'hold';
      else {
        const ne = pureNash(m);
        d.rd = ne.length && ne[0].row === 1 ? 'hold' : 'invest';
      }
    } else d.rd = id === 'aggressive' || id === 'moderate' || id === 'differentiation' ? 'invest' : 'hold';
  }
  if (q === 5) {
    d.buyResearch = id === 'differentiation' || id === 'adaptive';
    d.beliefLowCost = bayesEvidence(s, !!d.buyResearch).posterior;
  }
  if (q === 8) {
    const g = partnershipGame(s).game;
    const phi = shapley(g);
    if (id === 'lowcost' || id === 'wait') d.partnership = { mode: 'alone', myShare: g.v[1] };
    else if (id === 'aggressive') d.partnership = { mode: 'grand', myShare: phi[0] * 1.25 };
    else d.partnership = { mode: 'grand', myShare: phi[0] };
  }
  if (q === 9) d.disruption = id === 'adaptive' || id === 'differentiation' ? 'mitigate' : id === 'wait' ? 'downsize' : 'none';
  // market decisions
  if (st.phase === 'cournot') {
    const f = forecastQuarter(s, { ...d, quantity: 0 });
    const br = f?.bestResponse ?? 0;
    const cap = s.firms[0];
    if (id === 'aggressive') d.quantity = 999; // produce at full feasible output
    else if (id === 'lowcost') d.quantity = br * 1.15;
    else d.quantity = br;
    // clamp to feasible output after stage effects
    const sim = forecastQuarter(s, { ...d, quantity: d.quantity });
    if (sim) d.quantity = Math.min(d.quantity, Math.max(0, sim.sales));
    if (!Number.isFinite(d.quantity)) d.quantity = cap.capacity;
  } else {
    const sim = { ...s, firms: s.firms };
    const ref = playerSoftReference(sim);
    if (id === 'aggressive' || id === 'lowcost') d.price = ref.nash - 0.2 * ref.markup;
    else if (id === 'wait') d.price = ref.nash + 0.1 * ref.markup;
    else if (id === 'differentiation') d.price = ref.soft;
    else if (id === 'adaptive') {
      const f = forecastQuarter(s, { ...d, price: ref.nash });
      // final quarter: no future to protect → best response; otherwise keep discipline if rivals are disciplined
      const last = s.history[s.history.length - 1];
      const rivalsSoft = last?.phase === 'bertrand' && last.aiStance ? Object.values(last.aiStance).filter((x) => x === 'soft').length >= 1 : true;
      d.price = q === 10 ? f?.bestResponse ?? ref.nash : rivalsSoft ? Math.max(ref.soft, f?.bestResponse ?? ref.soft) : f?.bestResponse ?? ref.nash;
    } else d.price = ref.nash;
  }
  return d;
}

/** Play an entire game with a policy (same seed ⇒ same scenario). */
export function runEVPolicy(cfg: Partial<EVConfig>, id: EVPolicyId): EVState {
  let s = createEVGame(cfg);
  let guard = 0;
  while (!s.finished && guard++ < 20) s = applyDecision(s, policyDecision(s, id));
  return s;
}

/** Continue an in-progress game from quarter q with a policy (strategic counterfactual). */
export function continueWithPolicy(start: EVState, id: EVPolicyId): EVState {
  let s = start;
  let guard = 0;
  while (!s.finished && guard++ < 20) s = applyDecision(s, policyDecision(s, id));
  return s;
}
