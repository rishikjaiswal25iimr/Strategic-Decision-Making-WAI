import type { ConceptText } from '../../components/game-ui/ConceptCard';
import type { TutorialStep } from '../../components/game-ui/Tutorial';

export const CC_CONCEPTS: Record<string, ConceptText> = {
  core: {
    what: 'A cooperative game gives every group of players S a value v(S). The Core is the set of efficient allocations that give every group at least what it could earn alone, so no group wants to break away.',
    why: 'Joint ventures and consortia fall apart when some subset of partners can do better on its own. The Core tells you which deals are immune to that.',
    how: 'An allocation x is in the Core if Σx = v(N) (efficiency), x(i) ≥ v({i}) (individual rationality) and x(S) ≥ v(S) for every coalition S (coalition rationality). Emptiness is tested by linear programming: minimise ε subject to x(S) + ε ≥ v(S); the Core is non-empty iff the optimal ε ≤ 0. That optimal ε defines the least core (an extension beyond the course).',
    inGame: 'Stage 4 runs the exact Core check on your deal, lists blocking coalitions and draws the Core polygon for three-player games from the actual inequalities.',
    change: 'Stronger sub-coalitions shrink the Core; if every pair is very strong relative to the whole, it becomes empty (Example B).',
    lesson: 'A deal is safe only if every subgroup is paid at least its alternative. When the Core is empty, someone always has an incentive to defect — manage it, do not ignore it.',
    limits: 'Assumes binding agreements, transferable money and known coalition values. Real alliances also depend on trust and enforcement.',
    sessions: 'Sessions 15–17',
  },
  shapley: {
    what: 'The Shapley value pays each player its average marginal contribution over every order in which the coalition could have been assembled.',
    why: 'Equal splits ignore differences in contribution; proportional splits ignore synergies. Shapley captures both.',
    how: 'φᵢ = Σ over S not containing i of |S|!(n − |S| − 1)!/n! × [v(S ∪ {i}) − v(S)]. With three players, average the six arrival orders. It is the unique rule satisfying efficiency, symmetry, dummy player and additivity.',
    inGame: 'Stage 5 compares your deal with the Shapley value, shows every arrival order, and EV Wars\' charging alliance and SupplyChain Wars\' savings partnership use it as the fair benchmark.',
    change: 'Raising one coalition\'s value raises the Shapley share of each member whose arrival completes it.',
    lesson: 'Use marginal contribution to argue for your share. But remember a fair split may not be stable.',
    limits: 'Exact computation grows as 2ⁿ (fine for the 3–6 players here). It may lie outside the Core (Example C).',
    sessions: 'Session 16',
  },
  voting: {
    what: 'In a weighted voting body, a member\'s power is how often its vote is decisive — not its share of the votes.',
    why: 'Board seats, consortium governance and shareholder votes often give small players outsized influence (or large players less than they think).',
    how: 'Shapley–Shubik index: across all n! orders in which members join, count how often each member turns a losing group into a winning one. Weights (50, 49, 1) with quota 51 give power (⅔, ⅙, ⅙): the 1-vote member is as powerful as the 49-vote member.',
    inGame: 'Stage 6: board weights and the approval threshold decide whether your preferred specification passes; you may pay a pivotal member.',
    change: 'Raising the quota tends to equalise power (more members become pivotal); lowering it concentrates power in the largest member.',
    lesson: 'Count winning coalitions, not seats. Court the pivotal member.',
    limits: 'Assumes all orders of alliance formation are equally likely and ignores ideological affinity between members.',
    sessions: 'Session 16',
  },
  nbs: {
    what: 'The Nash bargaining solution splits a surplus by maximising the product of each side\'s gain over its disagreement payoff (its BATNA).',
    why: 'When circumstances change mid-contract, parties renegotiate from their current outside options.',
    how: 'With a pie V and disagreement payoffs d₁, d₂: x₁ = d₁ + (V − d₁ − d₂)/2, x₂ = d₂ + (V − d₁ − d₂)/2. If disagreement payoffs are the standalone values, this equals the two-player Shapley value.',
    inGame: 'Stage 7: after a shock raises a partner\'s outside option, you can renegotiate by Nash bargaining, re-split by Shapley, hold firm, or let the partner go.',
    change: 'A higher outside option for one side raises its Nash-bargaining share one-for-one minus half.',
    lesson: 'Improve your BATNA before you need it; anticipate when a partner\'s BATNA will improve.',
    limits: 'An axiomatic benchmark — it does not describe the bargaining process (Rubinstein does).',
    sessions: 'Sessions 17, 19',
  },
  coopnon: {
    what: 'Non-cooperative game theory models individual moves and asks what each player will do. Cooperative game theory assumes binding agreements are possible and asks what each coalition can achieve and how to share it.',
    why: 'Choosing the right lens matters: price wars are non-cooperative; consortium profit-sharing is cooperative.',
    how: 'Non-cooperative: strategies, payoffs, equilibria (Nash, SPNE). Cooperative: characteristic function, Core, Shapley value. Bargaining theory bridges them: the Nash bargaining solution is cooperative; Rubinstein\'s alternating offers is non-cooperative, and they agree under conditions.',
    inGame: 'EV Wars is mainly non-cooperative; Coalition Crisis is cooperative; SupplyChain Wars mixes both.',
    change: 'If agreements cannot be enforced, cooperative predictions can fail — players revert to non-cooperative reasoning.',
    lesson: 'Ask first: can agreements be enforced? Then pick the model.',
    limits: 'Cooperative theory assumes transferable utility, enforceable agreements and known coalition values — strong assumptions.',
    sessions: 'Sessions 2, 15, 17',
  },
};

export const CC_TUTORIAL: TutorialStep[] = [
  { title: 'Build a consortium', body: 'Several companies can earn more together than apart. You represent one of them and must form a coalition and agree how to split its profit.' },
  { title: 'The characteristic function', body: 'A table tells you how much each group of companies could earn on its own. Partners compare your offer with what they could earn elsewhere.' },
  { title: 'Fair is not always stable', body: 'A split based on contributions (the Shapley value) can still leave a group better off breaking away. The Core test shows which deals are stable.' },
  { title: 'Things change', body: 'A boardroom vote and a mid-project shock test whether your deal survives. Your score rewards payoff, value created, stability and smooth negotiation.' },
];

export function CCHowTo() {
  return (
    <div>
      <h3 className="mb-1 text-[16px] font-bold">What the game is about</h3>
      <p>You represent one company in a business consortium bidding for a large project. Companies can earn limited profits alone; together they create extra value. Your challenge is to form a coalition and negotiate a split that is profitable for you, acceptable to partners and stable.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Stages</h3>
      <ol className="list-decimal pl-5">
        <li><b>Understand the players</b> — read the characteristic function; optionally buy due diligence.</li>
        <li><b>Coalition formation</b> — invite partners (three attempts).</li>
        <li><b>Profit-sharing</b> — propose a split; partners accept, reject or counter. Each rejected round destroys 2% of the value; the deadline is four rounds.</li>
        <li><b>Core test</b> — find blocking coalitions; optionally pay concessions; a stress test checks whether partners defect.</li>
        <li><b>Fairness vs stability</b> — compare with the Shapley value; propose a change if you wish (partners can veto).</li>
        <li><b>Boardroom vote</b> — weighted voting on a technical specification.</li>
        <li><b>Shock and renegotiation</b> — respond to changed coalition values or outside options.</li>
        <li><b>Final settlement</b> — sign and review.</li>
      </ol>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">How partners decide</h3>
      <p>A partner accepts if its share is at least its <b>credible claim</b> — the most it could secure by forming a group without you while paying that group's other members what they would otherwise get — adjusted for its personality. In games with an empty Core, partners tolerate the unavoidable instability (up to the least-core level).</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Key conditions (simple language)</h3>
      <ul>
        <li><b>Efficiency</b>: shares add up to exactly the coalition's value.</li>
        <li><b>Individual rationality</b>: nobody gets less than it could earn alone.</li>
        <li><b>Coalition rationality</b>: no group gets less than it could earn alone.</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Final score (0–100)</h3>
      <ul>
        <li>35% your payoff vs your Shapley value in the original game</li>
        <li>20% joint value created vs the best possible coalition structure</li>
        <li>20% stability (Core; or least-core benchmark when the Core is empty — you are not penalised for the impossible)</li>
        <li>10% fairness · 10% negotiation (breakdowns, delays) · 5% governance</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Example</h3>
      <p>In the Metro scenario (values 200/160/120 alone, pairs 600/520/440, all three 900) you propose the Shapley split 360/300/240. Every pair receives at least its value (660 ≥ 600, 600 ≥ 520, 540 ≥ 440), so it is in the Core and is accepted.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Tips</h3>
      <ul>
        <li>Check whether the grand coalition is really the most valuable structure (try the Defence scenario).</li>
        <li>In the Hydrogen scenario, being an essential player is worth far more than being one of two substitutes.</li>
        <li>In the Port scenario, the Core is empty — aim for the least-core split.</li>
      </ul>
    </div>
  );
}

export const CC_CONCEPT_MAP = [
  { stage: 'Stage 1 Players', concepts: 'Cooperative vs non-cooperative games, characteristic function, superadditivity, information', sessions: '2, 15', model: '2ⁿ coalition values (validated scenarios)' },
  { stage: 'Stage 2 Formation', concepts: 'Coalition formation, outside options, coalition structures, grand coalition', sessions: '15, 17', model: 'Credible-claim acceptance; best partition DP' },
  { stage: 'Stage 3 Sharing', concepts: 'Imputations, efficiency, individual & coalition rationality, bargaining, deadlines', sessions: '15, 19', model: 'Responses, counter-proposals, delay costs' },
  { stage: 'Stage 4 Core', concepts: 'The Core, blocking coalitions, empty Core, least core (extension)', sessions: '15–17', model: 'LP feasibility; exact ternary Core polygon' },
  { stage: 'Stage 5 Fairness', concepts: 'Shapley value, marginal contribution, axioms, fairness vs stability', sessions: '16, 17', model: 'Exact Shapley; all arrival orders' },
  { stage: 'Stage 6 Vote', concepts: 'Shapley–Shubik index, pivotal players, voting weights vs power', sessions: '16', model: 'Weighted voting game' },
  { stage: 'Stage 7 Shock', concepts: 'Incomplete contracts, renegotiation, BATNA, Nash bargaining vs Shapley, restructuring', sessions: '17, 19', model: 'Updated characteristic function; two-party NBS' },
];
