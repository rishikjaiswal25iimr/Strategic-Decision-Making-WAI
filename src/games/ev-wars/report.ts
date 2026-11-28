import type { Achievement, DecisionReview, Feedback } from '../../types/common';
import { classify } from '../../types/common';
import { backwardInduction } from '../../engines/sequential';
import { pureNash, dominance, isPrisonersDilemma } from '../../engines/normalForm';
import { checkCore } from '../../engines/cooperative';
import { applyDecision, companyValue, createEVGame, entryAnalysis, scoreEV, STAGES, DISRUPTION_INFO, type EVDecision, type EVState, type EVScore } from './engine';
import { runEVPolicy, EV_POLICIES, type EVPolicyId } from './policies';

export interface EVReport {
  score: EVScore;
  classification: string;
  reviews: DecisionReview[];
  feedback: Feedback[];
  achievements: Achievement[];
  rankings: { name: string; value: number; cumProfit: number; share: number; isHuman: boolean }[];
}

const f0 = (x: number) => x.toFixed(0);
const f1 = (x: number) => x.toFixed(1);
const f2 = (x: number) => x.toFixed(2);

export function buildEVReport(s: EVState): EVReport {
  const bench = runEVPolicy(s.config, 'adaptive');
  const score = scoreEV(s, companyValue(bench, bench.firms[0]));
  const reviews: DecisionReview[] = [];
  const feedback: Feedback[] = [];
  const achievements: Achievement[] = [];
  const recOf = (q: number) => s.history.find((r) => r.q === q);
  const meRec = (q: number) => recOf(q)?.firms.find((f) => f.id === 'you');

  // Entry
  if (s.entry) {
    const an = entryAnalysis(createEVGame(s.config), s.firms.find((f) => f.id === 'vahan')!.reputationValue);
    const bi = backwardInduction(an.tree);
    const spneEntry = ['Large-scale entry', 'Pilot entry', 'Delay entry'][bi.choice['root']];
    const rep = s.firms.find((f) => f.id === 'vahan')!.reputationValue;
    reviews.push({
      stage: 'Q1 · Market Entry',
      situation: 'Vahan Motors threatened to flood the market if you entered.',
      choice: s.entry.choice,
      alternatives: 'Large-scale entry, pilot entry, delay',
      opponent: `Vahan chose to ${s.entry.response}${s.entry.rational ? '' : ' (a behavioural deviation from its profit-maximising reply)'}.`,
      outcome: `Q1 operating profit ₹${f1(meRec(1)?.profit ?? 0)} cr.`,
      concept: 'Backward induction · credible threats · commitment',
      benchmark: `With Vahan's true reputation value (₹${rep} cr, hidden during play), the subgame-perfect entry choice was "${spneEntry}". Vahan's threat was ${rep > 0 ? 'credible against a small entrant only if fighting cost less than its reputation gain' : 'not credible: fighting was always less profitable than accommodating'}.`,
      lesson: 'A threat matters only if carrying it out is in the threatener\'s interest once the moment arrives. Irreversible commitments (a large plant) can change that calculus.',
    });
    if (s.entry.choice === 'large' && s.entry.response === 'accommodate') achievements.push({ id: 'firstmover', label: 'Strategic First Mover', description: 'Entered at scale and your commitment was accommodated.' });
  }
  // Capacity
  const cap = s.decisions.find((d) => d.q === 2)?.decision.capacity;
  if (cap) {
    const utils = s.history.filter((r) => r.q >= 2).map((r) => {
      const m = r.firms.find((f) => f.id === 'you')!;
      return m.capacity > 0 ? m.sales / m.capacity : 0;
    });
    const avgU = utils.reduce((a, b) => a + b, 0) / Math.max(1, utils.length);
    reviews.push({
      stage: 'Q2 · Capacity Commitment',
      situation: 'Rivals were expanding capacity; capacity is irreversible and carries a fixed cost every quarter.',
      choice: cap,
      alternatives: 'Aggressive, moderate, flexible outsourcing, limited, none',
      opponent: 'Rivals expanded according to their personalities (aggressive firms pre-empt).',
      outcome: `Average capacity utilisation Q2–Q10: ${(avgU * 100).toFixed(0)}%.`,
      concept: 'Strategic commitment · capacity preemption',
      benchmark: avgU < 0.75 ? 'Utilisation below 75% means part of the plant was paid for but idle.' : avgU > 1.0 ? 'You relied on outsourcing above capacity at a premium.' : 'Capacity was well matched to the volumes you sold.',
      lesson: 'Capacity is a commitment device: it can deter rivals, but idle capacity is a sunk cost that keeps costing money.',
    });
    if (avgU < 0.7) feedback.push({ kind: 'improve', text: `Your capacity was under-used (average utilisation ${(avgU * 100).toFixed(0)}%), so fixed costs ate into profit.` });
    else if (avgU >= 0.85 && avgU <= 1.02) feedback.push({ kind: 'strength', text: `You sized capacity well — average utilisation ${(avgU * 100).toFixed(0)}% with little idle plant.` });
  }
  // Cournot quarters
  const cq = s.history.filter((r) => r.phase === 'cournot' && r.firms.find((f) => f.id === 'you')!.quantity > 0);
  if (cq.length) {
    const regrets = cq.map((r) => r.playerBRProfit - r.firms.find((f) => f.id === 'you')!.profit);
    const totalRegret = regrets.reduce((a, b) => a + b, 0);
    const avgDev = cq.reduce((a, r) => a + Math.abs(r.firms.find((f) => f.id === 'you')!.quantity - r.playerBRAction), 0) / cq.length;
    reviews.push({
      stage: 'Q1–Q4 · Production (Cournot)',
      situation: 'Each quarter every firm chose output without seeing rivals\' choices; total output set the price P = a − bQ.',
      choice: cq.map((r) => `Q${r.q}: ${f0(r.firms.find((f) => f.id === 'you')!.quantity * 100)} cars`).join(', '),
      alternatives: 'Any output from zero up to capacity (+ premium outsourcing).',
      opponent: cq.map((r) => `Q${r.q} rivals total ${f0((r.firms.reduce((a, f) => a + f.quantity, 0) - r.firms.find((f) => f.id === 'you')!.quantity) * 100)} cars`).join(', '),
      outcome: `Profit ₹${f0(cq.reduce((a, r) => a + r.firms.find((f) => f.id === 'you')!.profit, 0))} cr over these quarters.`,
      concept: 'Cournot equilibrium · best response',
      benchmark: `Best response to rivals' actual output (ex-post) would have earned ₹${f0(totalRegret)} cr more in total; your output differed from the best response by ${f0(avgDev * 100)} cars per quarter on average.`,
      regret: `₹${f0(totalRegret)} cr`,
      lesson: 'In quantity competition, producing more lowers the price for everyone. The best response balances extra volume against the price drop you cause.',
    });
    if (totalRegret < 0.08 * Math.abs(cq.reduce((a, r) => a + r.playerBRProfit, 0))) feedback.push({ kind: 'strength', text: 'Your production choices were close to best responses to what rivals actually produced.' });
    else feedback.push({ kind: 'improve', text: `Your output decisions left ₹${f0(totalRegret)} cr on the table relative to best responses — check the best-response curve before choosing output.` });
  }
  // R&D
  if (s.rdGame) {
    const m = s.rdGame.matrix;
    const ne = pureNash(m);
    const dm = dominance(m);
    const pd = isPrisonersDilemma({ ...m, payoffs: [[m.payoffs[1][1], m.payoffs[1][0]], [m.payoffs[0][1], m.payoffs[0][0]]] });
    reviews.push({
      stage: 'Q4 · Innovation Dilemma',
      situation: `You and ${m.colPlayer} simultaneously decided whether to spend ₹90 cr on battery R&D (75% success chance).`,
      choice: s.rdGame.player,
      alternatives: 'Invest, Hold',
      opponent: `${m.colPlayer} chose ${s.rdGame.rival}.`,
      outcome: `Your R&D ${s.firms[0].rd === 'success' ? 'succeeded' : s.firms[0].rd === 'failed' ? 'failed' : 'was not attempted'}.`,
      concept: 'Normal form · dominance · Nash equilibrium',
      benchmark: `${dm.rowDominant !== null ? `"${m.rowLabels[dm.rowDominant]}" was a strictly dominant strategy for you. ` : 'You had no dominant strategy. '}Pure Nash equilibria: ${ne.map((e) => `(${m.rowLabels[e.row]}, ${m.colLabels[e.col]})`).join(', ') || 'none'}. ${pd ? 'Payoffs had a Prisoner\'s Dilemma structure (Invest = defect).' : 'This was not a Prisoner\'s Dilemma: the payoff ordering T > R > P > S did not hold.'}`,
      lesson: 'Writing the payoff matrix from your own model reveals whether competitive investment is a trap (PD) or simply necessary to avoid falling behind.',
    });
  }
  // Bayesian
  if (s.bayes) {
    const err = Math.abs(s.bayes.playerEstimate - s.bayes.posterior);
    reviews.push({
      stage: 'Q5 · Competitor Intelligence',
      situation: 'VoltRide\'s cost type was hidden; its past output and an optional research report were the signals.',
      choice: `Estimated P(low-cost) = ${(s.bayes.playerEstimate * 100).toFixed(0)}%${s.bayes.boughtResearch ? ' after buying research' : ''}`,
      alternatives: 'Buy or skip the ₹15 cr report; any belief from 0% to 100%',
      opponent: `VoltRide was actually ${s.bayes.trueType.toUpperCase()}-cost.`,
      outcome: s.bayes.report ? `The report said "${s.bayes.report}".` : 'No report purchased.',
      concept: 'Bayesian updating · signals · incomplete information',
      benchmark: `The Bayesian posterior given your evidence was ${(s.bayes.posterior * 100).toFixed(0)}% (your estimate differed by ${(err * 100).toFixed(0)} points).`,
      lesson: 'Update beliefs in proportion to how much more likely the evidence is under one type than the other (the likelihood ratio) — not by gut feel.',
    });
    if (err <= 0.1) {
      feedback.push({ kind: 'strength', text: 'Your belief about VoltRide was close to the correct Bayesian posterior.' });
      achievements.push({ id: 'bayes', label: 'Bayesian Detective', description: 'Belief within 10 points of the Bayesian posterior.' });
    } else feedback.push({ kind: 'improve', text: `Your belief about VoltRide was ${(err * 100).toFixed(0)} points away from the Bayesian posterior. Use likelihood ratios, not intuition.` });
  }
  // Pricing / repeated game
  const bq = s.history.filter((r) => r.phase === 'bertrand');
  if (bq.length) {
    const coop = bq.filter((r) => r.playerCooperated).length;
    const regrets = bq.map((r) => r.playerBRProfit - r.firms.find((f) => f.id === 'you')!.profit);
    const lastDefect = bq.find((r) => r.q === 10 && !r.playerCooperated);
    reviews.push({
      stage: 'Q5–Q10 · Price Competition (repeated)',
      situation: 'Differentiated products: buyers weigh price, quality and brand. Rivals react to how you priced last quarter.',
      choice: bq.map((r) => `Q${r.q}: ₹${f2(r.firms.find((f) => f.id === 'you')!.price)}L`).join(', '),
      alternatives: 'Price at/above the discipline reference (cooperate) or undercut (defect).',
      opponent: bq.map((r) => `Q${r.q}: ${Object.entries(r.aiStance ?? {}).map(([id, st]) => `${s.firms.find((f) => f.id === id)?.short ?? id}=${st}`).join(' ')}`).join(' · '),
      outcome: `You kept price discipline in ${coop} of ${bq.length} quarters. Profit ₹${f0(bq.reduce((a, r) => a + r.firms.find((f) => f.id === 'you')!.profit, 0))} cr.`,
      concept: 'Repeated games · Tit-for-Tat · Grim Trigger · finite horizon',
      benchmark: `Myopic best responses would have added ₹${f0(regrets.reduce((a, b) => a + b, 0))} cr holding rivals' prices fixed — but undercutting triggers retaliation from reciprocating rivals in later quarters, which a fixed-action counterfactual ignores.${lastDefect ? ' You undercut in the final quarter, exactly as backward induction predicts for a known end.' : ''}`,
      lesson: 'In repeated interaction the shadow of the future can sustain price discipline without any agreement; a known last round weakens it. (Explicit price agreements are illegal — this models independent reactions only.)',
    });
    if (coop >= 4) achievements.push({ id: 'repeat', label: 'Long-Game Thinker', description: 'Maintained price discipline in at least four pricing quarters.' });
    const hostile = bq.some((r) => Object.values(r.aiStance ?? {}).includes('nash')) && coop < bq.length;
    if (hostile) feedback.push({ kind: 'improve', text: 'Your undercutting was answered by rivals reverting to competitive pricing — check whether the short-term gain outweighed the retaliation.' });
  }
  // Partnership
  if (s.partnership) {
    const p = s.partnership;
    const chk = checkCore(p.game, p.allocation);
    reviews.push({
      stage: 'Q8 · Charging Alliance',
      situation: `A shared charging network worth up to ₹${f0(p.game.v[7])} cr if all three firms join.`,
      choice: `${p.mode}${p.mode !== 'alone' ? '' : ''}`,
      alternatives: 'Grand alliance, pair with either partner, build alone',
      opponent: p.reason,
      outcome: `Your payoff ₹${f0(p.allocation[0])} cr (Shapley value in the grand alliance: ₹${f0(p.shapley[0])} cr).`,
      concept: 'Characteristic function · Shapley value · Core',
      benchmark: `Final allocation ${chk.inCore ? 'is in the Core' : `is outside the Core (blocking: ${chk.blocking.map((b) => b.mask).length} coalition(s))`}.`,
      lesson: 'Your fair share reflects your marginal contribution; demanding more than the Core allows invites partners to cut you out.',
    });
    if (p.accepted && p.mode === 'grand') achievements.push({ id: 'alliance', label: 'Alliance Architect', description: 'Formed the grand charging alliance with a stable allocation.' });
  }
  // Disruption
  if (s.disruption) {
    reviews.push({
      stage: 'Q9 · Market Disruption',
      situation: DISRUPTION_INFO[s.disruption.kind].text,
      choice: String(s.disruption.response),
      alternatives: 'No action, mitigate (₹30 cr), downsize capacity, marketing (₹25 cr)',
      opponent: 'Rivals absorbed the shock according to their prior commitments.',
      outcome: `Q9 profit ₹${f1(meRec(9)?.profit ?? 0)} cr; Q10 profit ₹${f1(meRec(10)?.profit ?? 0)} cr.`,
      concept: 'Commitment vs flexibility under uncertainty',
      benchmark: 'Compare with a replay using a different response in the counterfactual explorer below.',
      lesson: 'Prior commitments (capacity, contracts, R&D) determine which responses are available when a shock arrives.',
    });
  }
  if (score.lossQuarters === 0) achievements.push({ id: 'risk', label: 'Risk Manager', description: 'No loss-making quarter.' });
  if (score.rank === 1) achievements.push({ id: 'leader', label: 'Market Leader', description: 'Highest company value among all manufacturers.' });
  if (score.decisionQuality >= 92) achievements.push({ id: 'eq', label: 'Equilibrium Explorer', description: 'Average decision quality above 92% of best-response profit.' });
  if (score.minCash < 0) feedback.push({ kind: 'improve', text: 'Your cash went negative and you paid financing costs — commitments outran your balance sheet.' });
  if (score.finalShare > 0.3) feedback.push({ kind: 'strength', text: `You ended with a strong ${(score.finalShare * 100).toFixed(0)}% market share.` });
  if (score.finalValue > score.benchmarkValue) feedback.push({ kind: 'strength', text: 'You beat the theory-guided benchmark strategy in the identical scenario.' });
  else feedback.push({ kind: 'improve', text: `The theory-guided benchmark strategy reached ₹${f0(score.benchmarkValue)} cr in the same scenario vs. your ₹${f0(score.finalValue)} cr.` });

  const rankings = s.firms
    .map((f) => ({
      name: f.name,
      value: companyValue(s, f),
      cumProfit: s.history.reduce((a, r) => a + (r.firms.find((x) => x.id === f.id)?.profit ?? 0), 0),
      share: s.history[s.history.length - 1]?.firms.find((x) => x.id === f.id)?.share ?? 0,
      isHuman: f.isHuman,
    }))
    .sort((a, b) => b.value - a.value);
  return { score, classification: classify(score.total), reviews, feedback, achievements, rankings };
}

/** Strategic counterfactual: replay the game with the same seed, changing one stage decision; rivals respond. */
export function replayWithChange(s: EVState, q: number, change: Partial<EVDecision>): EVState {
  let g = createEVGame(s.config);
  for (const d of s.decisions) {
    if (g.finished) break;
    const dec = d.q === q ? { ...d.decision, ...change } : d.decision;
    g = applyDecision(g, dec);
  }
  return g;
}

export interface CounterfactualRow {
  label: string;
  kind: 'fixed' | 'strategic' | 'policy';
  value: number;
  cumProfit: number;
}
export function evCounterfactuals(s: EVState): CounterfactualRow[] {
  const rows: CounterfactualRow[] = [];
  const meVal = companyValue(s, s.firms[0]);
  const cum = s.history.reduce((a, r) => a + r.firms.find((f) => f.id === 'you')!.profit, 0);
  rows.push({ label: 'Your actual game', kind: 'strategic', value: meVal, cumProfit: cum });
  const cumBR = s.history.reduce((a, r) => a + r.playerBRProfit, 0);
  rows.push({ label: 'Best response every quarter, rivals\' actions held fixed', kind: 'fixed', value: meVal + (cumBR - cum), cumProfit: cumBR });
  const alt = (q: number, change: Partial<EVDecision>, label: string) => {
    try {
      const g = replayWithChange(s, q, change);
      rows.push({ label, kind: 'strategic', value: companyValue(g, g.firms[0]), cumProfit: g.history.reduce((a, r) => a + r.firms.find((f) => f.id === 'you')!.profit, 0) });
    } catch {
      /* infeasible replay — skip */
    }
  };
  const e = s.decisions.find((d) => d.q === 1)?.decision.entry;
  (['large', 'pilot', 'delay'] as const).filter((x) => x !== e).forEach((x) => alt(1, { entry: x }, `Entry: ${x} (rest of your decisions unchanged, rivals respond)`));
  const c = s.decisions.find((d) => d.q === 2)?.decision.capacity;
  (['aggressive', 'limited'] as const).filter((x) => x !== c).forEach((x) => alt(2, { capacity: x }, `Capacity: ${x} (rivals respond)`));
  const rd = s.decisions.find((d) => d.q === 4)?.decision.rd;
  alt(4, { rd: rd === 'invest' ? 'hold' : 'invest' }, `R&D: ${rd === 'invest' ? 'hold' : 'invest'} (rivals respond)`);
  for (const p of EV_POLICIES) {
    const g = runEVPolicy(s.config, p.id as EVPolicyId);
    rows.push({ label: `Strategy "${p.label}" from the start`, kind: 'policy', value: companyValue(g, g.firms[0]), cumProfit: g.history.reduce((a, r) => a + r.firms.find((f) => f.id === 'you')!.profit, 0) });
  }
  return rows;
}

export { STAGES };
