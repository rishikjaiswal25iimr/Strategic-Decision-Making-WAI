import type { Achievement, DecisionReview, Feedback } from '../../types/common';
import { classify } from '../../types/common';
import { checkCore } from '../../engines/cooperative';
import { scoreSC, scMetrics, SC_DISRUPTION_INFO, type SCState } from './engine';
import { runSCPolicy, SC_POLICIES, type SCPolicyId } from './policies';

const r0 = (x: number) => Math.round(x).toLocaleString('en-IN');
const p0 = (x: number) => `${(x * 100).toFixed(0)}%`;

export function buildSCReport(s: SCState) {
  const bench = runSCPolicy(s.config, 'adaptive');
  const score = scoreSC(s, scMetrics(bench).tco);
  const mt = score.metrics;
  const reviews: DecisionReview[] = [];
  const feedback: Feedback[] = [];
  const achievements: Achievement[] = [];
  const name = (id: string) => s.suppliers.find((x) => x.id === id)?.name ?? id;
  const a = s.auction;
  if (a) {
    const winner = a.awardedTo ? s.suppliers.find((x) => x.id === a.awardedTo) : null;
    reviews.push({
      stage: 'M2 · Reverse auction',
      situation: `${s.shortlist.length} shortlisted suppliers bid for the primary contract.`,
      choice: `${a.format === 'first' ? 'First-price' : 'Second-price'} format, reserve ₹${a.reserve}`,
      alternatives: 'First-price or second-price rules; any reserve from ₹700 to ₹1,150',
      opponent: a.bids.map((b) => `${name(b.supplierId)}: ${b.bid === null ? 'no bid' : `₹${b.bid}`}`).join(', '),
      outcome: winner ? `Provisional winner ${winner.name} at ₹${a.awardPrice}. It was actually ${winner.type.toUpperCase()} (cost ₹${winner.cost}).` : 'No acceptable bids.',
      concept: 'Reverse auction · bid shading · adverse selection',
      benchmark: a.format === 'first' ? 'In a first-price auction suppliers shade bids above cost by (highest cost − own cost) ÷ n.' : 'In a second-price auction truthful bidding is dominant: the winning price equals the second-lowest cost bid.',
      lesson: 'The lowest bidder is the cheapest only if quality is equal. Adverse selection means low bids can signal corner-cutting.',
    });
  }
  const verif = s.costs.verification;
  const lemonsAvoided = s.contracts.every((c) => s.suppliers.find((x) => x.id === c.supplierId)!.type === 'reliable');
  reviews.push({
    stage: 'M3 · Screening',
    situation: 'Supplier reliability was hidden; tests produce noisy signals.',
    choice: `Spent ₹${verif.toFixed(1)} lakh on verification`,
    alternatives: 'Audits, samples, certificate checks, financial reviews, warranty requests — or nothing',
    opponent: s.suppliers.filter((x) => s.shortlist.includes(x.id)).map((x) => `${x.name}: belief ${p0(x.belief)}, truly ${x.type}`).join('; '),
    outcome: lemonsAvoided ? 'Every supplier you contracted was reliable.' : `You contracted at least one unreliable supplier: ${s.contracts.filter((c) => s.suppliers.find((x) => x.id === c.supplierId)!.type === 'unreliable').map((c) => name(c.supplierId)).join(', ')}.`,
    concept: 'Screening · signalling · Bayesian updating · lemons',
    benchmark: 'Each test multiplies the odds of "reliable" by its likelihood ratio (e.g. an audit pass: 0.9 / 0.3 = 3×).',
    lesson: 'Information is worth buying when beliefs are uncertain AND the decision depends on them.',
  });
  if (lemonsAvoided && s.contracts.length) achievements.push({ id: 'lemons', label: 'Lemon Detector', description: 'All contracted suppliers were reliable.' });
  const no = s.negotiationOutcome;
  if (no) {
    reviews.push({
      stage: 'M4 · Negotiation',
      situation: `Bilateral negotiation with ${name(no.supplierId)} for the secondary contract.`,
      choice: no.status === 'agreed' ? `Agreed at ₹${no.price} after ${no.rounds} offer(s)` : no.status === 'walked' ? 'Walked away' : 'Talks collapsed at the deadline',
      alternatives: 'Offer, accept the supplier\'s ask, or walk away to your BATNA',
      opponent: `Supplier walk-away price (hidden): ₹${no.rs}`,
      outcome: no.rb >= no.rs ? `ZOPA ₹${no.rs}–₹${no.rb}${no.price !== null ? `; you captured ${p0((no.rb - no.price) / Math.max(1, no.rb - no.rs))} of the surplus` : ''}.` : 'No ZOPA existed.',
      concept: 'ZOPA · BATNA · Nash bargaining · Rubinstein',
      benchmark: no.rb >= no.rs ? `Nash bargaining price ₹${r0(no.nbs)}; Rubinstein prediction (you propose first) ₹${r0(no.rubinstein)}.` : 'With no ZOPA, walking away is optimal.',
      lesson: 'Your BATNA sets your power. Patience matters: the more impatient side concedes more.',
    });
    if (no.status === 'agreed' && no.price !== null && no.rb > no.rs && (no.rb - no.price) / (no.rb - no.rs) >= 0.6) achievements.push({ id: 'neg', label: 'Negotiation Master', description: 'Captured at least 60% of the bargaining surplus.' });
  }
  if (s.contracts.length) {
    const prim = s.contracts.find((c) => c.role === 'primary') ?? s.contracts[0];
    const effortHigh = s.months.flatMap((m) => m.deliveries.filter((d) => d.supplierId === prim.supplierId)).filter((d) => d.effort === 'high').length;
    const total = s.months.flatMap((m) => m.deliveries.filter((d) => d.supplierId === prim.supplierId)).length;
    reviews.push({
      stage: 'M5 · Contract design',
      situation: 'Supplier effort is hidden after signing (moral hazard).',
      choice: `Quality penalty ₹${prim.qualityPenalty}/defect, late penalty ${prim.latePenaltyPct}%, bonus ₹${prim.bonus}/unit, ${prim.duration} months`,
      alternatives: 'Penalties ₹0–300, late penalties 0–10%, bonuses ₹0–30, 3–8 months',
      opponent: `${name(prim.supplierId)} chose high effort in ${effortHigh} of ${total} months.`,
      outcome: `Penalties recovered ₹${s.costs.penaltiesRecovered.toFixed(1)} lakh; bonuses paid ₹${s.costs.bonuses.toFixed(1)} lakh.`,
      concept: 'Moral hazard · incentive compatibility · participation constraint',
      benchmark: 'A rational supplier works hard only if expected penalty savings + bonus + relationship value exceed the ₹15/unit effort cost.',
      lesson: 'Contracts work by changing the other side\'s incentives, not by hoping for good behaviour.',
    });
  }
  const rel = s.decisions.filter((d) => d.m >= 7 && d.m <= 9).map((d) => d.summary.split(' · ')[0]).join('; ');
  const prim = s.contracts.find((c) => c.role === 'primary');
  if (prim) {
    const sp = s.suppliers.find((x) => x.id === prim.supplierId)!;
    reviews.push({
      stage: 'M7–M9 · Repeated relationship',
      situation: `Monthly interaction with ${sp.name}.`,
      choice: rel || '—',
      alternatives: 'Honour, squeeze, reward, develop, penalise',
      opponent: `${sp.name} was a ${sp.personality} supplier (hidden during play).`,
      outcome: `Relationship health ended at ${sp.health.toFixed(0)}/100${sp.squeezedCount ? `; you squeezed it ${sp.squeezedCount} time(s)` : ''}.`,
      concept: 'Repeated games · Tit-for-Tat · Grim Trigger · hold-up',
      benchmark: 'Squeezing saves 4% now but reciprocating suppliers cut effort, raising defects and lateness later.',
      lesson: 'Short-term extraction can cost more than it saves when the relationship continues.',
    });
    if (sp.health >= 80) achievements.push({ id: 'partner', label: 'Trusted Partner', description: 'Primary supplier relationship health of 80+.' });
  }
  if (s.disruption) {
    const dm = s.months.find((m) => m.m === 10);
    reviews.push({
      stage: 'M10 · Disruption',
      situation: SC_DISRUPTION_INFO[s.disruption.kind].text,
      choice: s.disruption.response,
      alternatives: 'Backup suppliers, expediting, safety stock, no action',
      opponent: '—',
      outcome: dm ? `Fulfilment ${p0(dm.fulfilment)}; production shortfall ${(dm.shortage * 1000).toFixed(0)} units.` : '—',
      concept: 'Resilience · diversification · commitments',
      benchmark: 'Earlier diversification, stock and spare contracted capacity determine how much a disruption costs.',
      lesson: 'Resilience is bought before the crisis.',
    });
    if (dm && dm.fulfilment >= 0.98) achievements.push({ id: 'resilient', label: 'Resilience Builder', description: 'Kept fulfilment at 98%+ during the disruption.' });
  }
  if (s.matching?.chosen) {
    const c = s.matching.chosen;
    reviews.push({
      stage: 'M11 · Stable matching',
      situation: 'Four plants and four regional suppliers with two-sided preferences.',
      choice: c.method === 'plants' ? 'Gale–Shapley, plants proposing' : c.method === 'suppliers' ? 'Gale–Shapley, suppliers proposing' : c.method === 'greedy' ? 'Greedy matching' : 'Manual assignment',
      alternatives: 'Either side proposing, greedy, manual',
      opponent: c.blocking.length ? `${c.blocking.length} blocking pair(s)` : 'No blocking pairs',
      outcome: `Your plant got its ${c.yourRank === null ? 'partner poached — no regional supplier' : `${['1st', '2nd', '3rd', '4th'][c.yourRank]} choice`}; saving ₹${c.saving} lakh.`,
      concept: 'Gale–Shapley · stability · proposer advantage',
      benchmark: 'Deferred acceptance always yields a stable matching and is optimal for the proposing side among stable matchings.',
      lesson: 'Unstable arrangements unravel when two parties prefer each other. Who proposes shapes who benefits.',
    });
  }
  if (s.coop?.proposal) {
    const chk = checkCore(s.coop.game, s.coop.proposal);
    reviews.push({
      stage: 'M12 · Joint cost reduction',
      situation: `Savings coalition worth ₹${s.coop.game.v[7]} lakh a year if all three join.`,
      choice: `Asked for ₹${s.coop.proposal[0].toFixed(1)} lakh (Shapley ₹${s.coop.shapley[0].toFixed(1)} lakh)`,
      alternatives: 'Any split of the joint savings',
      opponent: s.coop.reason ?? '',
      outcome: s.coop.accepted ? 'Partnership formed.' : 'Partnership refused — you kept only your standalone savings.',
      concept: 'Shapley value · Core · fairness and relationships',
      benchmark: chk.inCore ? 'Your proposal was in the Core.' : 'Your proposal was outside the Core.',
      lesson: 'Fair, stable splits keep partners in; relationship health affects what partners accept.',
    });
  }
  if (mt.savingsPct > 0.08) feedback.push({ kind: 'strength', text: `You cut total procurement cost by ${p0(mt.savingsPct)} versus staying with the legacy supplier.` });
  if (mt.savingsPct < 0) feedback.push({ kind: 'improve', text: 'Your total procurement cost ended above the legacy-only baseline: hidden costs (quality failures, disruption, spot buying) outweighed price savings.' });
  if (mt.fulfilment < 0.97) feedback.push({ kind: 'improve', text: `Production lost ${p0(1 - mt.fulfilment)} of required parts — shortages are the most expensive cost in this game.` });
  else feedback.push({ kind: 'strength', text: `You kept production supplied (${p0(mt.fulfilment)} fulfilment).` });
  if (mt.escapedPpm > 15000) feedback.push({ kind: 'improve', text: `${r0(mt.escapedPpm)} defective parts per million reached customers. Screening or quality incentives would have helped.` });
  if (mt.concentration > 0.7) feedback.push({ kind: 'improve', text: 'Most of your volume sat with one supplier, leaving you exposed to hold-up and disruption.' });
  if (score.total >= 70 && mt.tco < score.benchmark) achievements.push({ id: 'eff', label: 'Efficient Procurement Strategist', description: 'Beat the risk-adjusted benchmark strategy on total cost.' });
  return { score, classification: classify(score.total), reviews, feedback, achievements, benchmarkTco: score.benchmark };
}

/** Counterfactuals: fixed-action (others' behaviour held fixed) and strategic policy replays on the same seed. */
export function scCounterfactuals(s: SCState): { label: string; tco: number; fulfilment: number; kind: 'actual' | 'fixed' | 'policy'; delta: number }[] {
  const mine = scMetrics(s);
  const rows: { label: string; tco: number; fulfilment: number; kind: 'actual' | 'fixed' | 'policy'; delta: number }[] = [{ label: 'Your actual year', tco: mine.tco, fulfilment: mine.fulfilment, kind: 'actual', delta: 0 }];
  const no = s.negotiationOutcome;
  if (no && no.status === 'agreed' && no.price !== null && Number.isFinite(no.nbs)) {
    const vol = s.months.flatMap((m) => m.deliveries.filter((d) => d.supplierId === no.supplierId)).reduce((a, d) => a + d.delivered, 0);
    const delta = ((no.nbs - no.price) * vol) / 100;
    rows.push({ label: 'Secondary contract at the Nash-bargaining price (same volumes, supplier behaviour fixed)', tco: mine.tco + delta, fulfilment: mine.fulfilment, kind: 'fixed', delta });
  }
  const avoidable = s.costs.disruption;
  if (avoidable > 0) rows.push({ label: 'Same year with every shortage covered at the spot price (holding everything else fixed)', tco: mine.tco - avoidable + (avoidable / s.config.disruptionCostPerUnit) * s.config.spotPrice, fulfilment: 1, kind: 'fixed', delta: -avoidable + (avoidable / s.config.disruptionCostPerUnit) * s.config.spotPrice });
  for (const p of SC_POLICIES) {
    const g = runSCPolicy(s.config, p.id as SCPolicyId);
    const m = scMetrics(g);
    rows.push({ label: `Strategy "${p.label}" from the start (suppliers respond)`, tco: m.tco, fulfilment: m.fulfilment, kind: 'policy', delta: m.tco - mine.tco });
  }
  return rows;
}
