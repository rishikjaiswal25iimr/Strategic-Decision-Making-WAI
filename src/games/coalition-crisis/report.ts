import type { Achievement, DecisionReview, Feedback } from '../../types/common';
import { classify } from '../../types/common';
import { checkCore, members, shapleyWithin, popcount, fullMask, shapleyShubik } from '../../engines/cooperative';
import { allocationFor, applyCCDecision, createCCGame, scoreCC, P, type CCState, type CCDecision } from './engine';
import { runCCPolicy, CC_POLICIES, type CCPolicyId } from './policies';

const c0 = (x: number) => `₹${Math.round(x).toLocaleString('en-IN')} cr`;

export function buildCCReport(s: CCState) {
  const score = scoreCC(s);
  const g = s.game;
  const me = P(s);
  const reviews: DecisionReview[] = [];
  const feedback: Feedback[] = [];
  const achievements: Achievement[] = [];
  const names = (mask: number) => members(mask, g.n).map((i) => g.players[i]).join(' + ');
  const att = s.formationAttempts;
  reviews.push({
    stage: 'Stage 2 · Coalition formation',
    situation: `${g.n} companies; the value-maximising structure was ${score.bestPartition.parts.map(names).join(' | ')} (₹${Math.round(score.bestPartition.value)} cr).`,
    choice: att.map((a) => `${names(a.mask)} (${a.accepted ? 'accepted' : 'refused'})`).join('; ') || '—',
    alternatives: 'Any coalition containing you, including the grand coalition or going alone',
    opponent: att.flatMap((a) => a.refusals.map((r) => `${g.players[r.player]}: ${r.reason}`)).join(' ') || 'All invited partners accepted.',
    outcome: `You ended in ${names(s.coalition)}${popcount(s.coalition) === g.n ? ' (the grand coalition)' : ''}.`,
    concept: 'Characteristic function · coalition structures · credible outside options',
    benchmark: `Efficiency of the final structure: ${(score.efficiency * 100).toFixed(0)}% of the maximum possible joint value.`,
    lesson: 'Partners join only if what they expect beats what they can credibly get elsewhere. The grand coalition is not always the best structure.',
  });
  const props = s.proposals.filter((p) => p.by === 'you');
  if (props.length || s.allocation) {
    const phiS = shapleyWithin(g, s.coalition);
    reviews.push({
      stage: 'Stage 3 · Profit-sharing negotiation',
      situation: `Divide ${c0(s.originalGame.v[s.coalition] ?? g.v[s.coalition])} among ${names(s.coalition)}.`,
      choice: props.map((p) => `Round ${p.round}: you ${c0(p.allocation[me])}`).join('; ') || 'No proposal needed',
      alternatives: 'Equal, proportional, Shapley, least-core, bargaining-based or custom splits',
      opponent: props.flatMap((p) => p.responses.filter((r) => !r.accept).map((r) => `${g.players[r.player]}: ${r.reason}`)).join(' ') || 'Accepted first time.',
      outcome: `Agreed share ${c0(s.allocation?.[me] ?? 0)} after ${s.negotiationRound} rejected round(s); ${c0(s.valueLost)} lost to delay.`,
      concept: 'Imputations · efficiency · individual and coalition rationality',
      benchmark: `Your Shapley share within this coalition: ${c0(phiS[me])}.`,
      lesson: 'An efficient split must also satisfy every partner\'s outside option; otherwise talks stall and value leaks away.',
    });
  }
  if (s.stress) {
    reviews.push({
      stage: 'Stage 4 · Core stability test',
      situation: s.stress.blockingBefore.length ? `${s.stress.blockingBefore.length} blocking coalition(s) of your partners existed before the test.` : 'No blocking coalitions among your partners.',
      choice: s.stress.concession > 0 ? `Paid ${c0(s.stress.concession)} in concessions` : 'No concessions',
      alternatives: 'Keep the deal or pay partners to remove blocking incentives',
      opponent: s.stress.text,
      outcome: s.stress.defected !== null ? `${names(s.stress.defected)} broke away.` : 'The consortium held.',
      concept: 'The Core · blocking coalitions · empty Core',
      benchmark: score.coreEmpty ? `The full game's Core is empty (least-core ε = ${c0(score.leastCoreEps)}): some instability is unavoidable.` : 'The full game has a non-empty Core: a fully stable allocation existed.',
      lesson: 'Stability is checked coalition by coalition. If the Core is empty, the goal becomes minimising the strongest incentive to defect.',
    });
  }
  if (s.fairness) {
    reviews.push({
      stage: 'Stage 5 · Fairness vs stability',
      situation: 'Compare the deal with the Shapley value (average marginal contribution).',
      choice: s.fairness.choice,
      alternatives: 'Keep, move to Shapley, move to least core, custom',
      opponent: s.fairness.text,
      outcome: s.fairness.accepted ? 'Change accepted or no change requested.' : 'Change vetoed.',
      concept: 'Shapley value axioms · fairness vs stability',
      benchmark: checkCore(g, s.allocation ?? []).inCore ? 'Your final allocation is in the Core.' : 'Your final allocation is outside the Core.',
      lesson: 'A fair deal is not always a stable deal: the Shapley value can lie outside the Core.',
    });
  }
  if (s.vote) {
    const w = s.vote.weights;
    const tot = w.reduce((a, b) => a + b, 0);
    reviews.push({
      stage: 'Stage 6 · Boardroom vote',
      situation: `Approval needs ${(s.vote.quota / Math.max(1, tot) * 100).toFixed(0)}% of board weight.`,
      choice: s.vote.paidTo !== null ? `Paid ${g.players[s.vote.paidTo]} ${c0(s.vote.sidePayment)} for its vote` : 'No side payment',
      alternatives: 'Rely on aligned partners or pay a pivotal member',
      opponent: s.vote.text,
      outcome: s.vote.passed ? 'Your specification passed.' : 'Your specification failed.',
      concept: 'Shapley–Shubik voting power',
      benchmark: g.players.map((p, i) => (w[i] ? `${p}: weight ${((w[i] / tot) * 100).toFixed(0)}%, power ${(s.vote!.index[i] * 100).toFixed(0)}%` : '')).filter(Boolean).join('; '),
      lesson: 'Voting power depends on how often you are pivotal, not on your share of seats.',
    });
  }
  if (s.shock) {
    reviews.push({
      stage: 'Stage 7 · Shock and renegotiation',
      situation: s.shock.text,
      choice: s.shock.choice,
      alternatives: 'Nash bargaining, Shapley re-split, hold firm, release the partner',
      opponent: s.shock.text2,
      outcome: `Final coalition ${names(s.coalition)}.`,
      concept: 'Incomplete contracts · BATNA · Nash bargaining vs Shapley',
      benchmark: s.shock.nbs ? `Nash bargaining split with the threatened partner gave you ${c0(s.shock.nbs[me])}; the new Shapley value gave you ${c0(s.shock.shapleyAfter[me])}.` : 'No partner was below its outside option.',
      lesson: 'When outside options change, contracts are renegotiated whether or not they say so.',
    });
  }
  if (score.inCore && popcount(s.coalition) > 1) achievements.push({ id: 'core', label: 'Stable Coalition Architect', description: 'Finished with an allocation in the Core.' });
  if (score.efficiency >= 0.999) achievements.push({ id: 'eff', label: 'Value Maximiser', description: 'Your coalition structure created the maximum possible joint value.' });
  if (s.breakdowns === 0 && s.negotiationRound === 0) achievements.push({ id: 'smooth', label: 'Deal Closer', description: 'No breakdowns and no rejected proposals.' });
  if (score.payoff >= score.shapleyFull * 1.1) achievements.push({ id: 'value', label: 'Value Capturer', description: 'Earned at least 110% of your Shapley value.' });
  if (score.payoff >= score.shapleyFull) feedback.push({ kind: 'strength', text: `You earned ${c0(score.payoff)}, at or above your fair (Shapley) value of ${c0(score.shapleyFull)}.` });
  else feedback.push({ kind: 'improve', text: `You earned ${c0(score.payoff)}, below your Shapley value of ${c0(score.shapleyFull)}.` });
  if (s.breakdowns > 0) feedback.push({ kind: 'improve', text: `${s.breakdowns} breakdown(s) cost value — check partners' credible claims before proposing.` });
  if (score.efficiency < 0.95) feedback.push({ kind: 'improve', text: `Your coalition structure captured ${(score.efficiency * 100).toFixed(0)}% of the available joint value.` });
  if (!score.inCore && !score.coreEmpty && s.coalition === fullMask(g.n)) feedback.push({ kind: 'improve', text: 'Your final allocation was efficient but outside the Core: some group had a profitable deviation.' });
  if (score.coreEmpty) feedback.push({ kind: 'strength', text: 'The Core was empty, so no allocation could be fully stable; you were scored against the least-core benchmark.' });
  return { score, classification: classify(score.total), reviews, feedback, achievements };
}

export function replayCC(s: CCState, stage: number, change: CCDecision): CCState {
  let g = createCCGame(s.config);
  for (const d of s.decisions) {
    if (g.finished) break;
    const dec = d.stage === stage ? { ...d.raw, ...change } : d.raw ?? {};
    try {
      g = applyCCDecision(g, dec);
    } catch {
      g = applyCCDecision(g, {});
    }
  }
  let guard = 0;
  while (!g.finished && guard++ < 20) g = applyCCDecision(g, g.stage === 3 && g.proposals.length && g.proposals[g.proposals.length - 1].by !== 'you' ? { acceptCounter: true } : {});
  return g;
}

export function ccCounterfactuals(s: CCState) {
  const mine = scoreCC(s);
  const rows: { label: string; payoff: number; stable: boolean; kind: 'actual' | 'strategic' | 'policy' }[] = [{ label: 'Your actual game', payoff: mine.payoff, stable: mine.inCore, kind: 'actual' }];
  const g0 = createCCGame(s.config);
  if (s.decisions.some((d) => d.stage === 3 && d.raw?.proposal)) {
    for (const m of ['shapley', 'leastcore', 'equal'] as const) {
      const sim = { ...g0, coalition: s.decisions.find((d) => d.stage === 2 && d.raw?.invite)?.raw?.invite ?? g0.coalition };
      const alloc = allocationFor(sim, m, sim.coalition);
      try {
        const r = replayCC(s, 3, { proposal: alloc, acceptCounter: undefined, walkAway: undefined });
        const sc = scoreCC(r);
        rows.push({ label: `Stage 3 proposal = ${m === 'leastcore' ? 'least-core' : m} split (partners respond)`, payoff: sc.payoff, stable: sc.inCore, kind: 'strategic' });
      } catch {
        /* skip */
      }
    }
  }
  for (const p of CC_POLICIES) {
    const r = runCCPolicy(s.config, p.id as CCPolicyId);
    const sc = scoreCC(r);
    rows.push({ label: `Strategy "${p.label}" throughout`, payoff: sc.payoff, stable: sc.inCore, kind: 'policy' });
  }
  return rows;
}

export { shapleyShubik };
