import type { ConceptText } from '../../components/game-ui/ConceptCard';
import type { TutorialStep } from '../../components/game-ui/Tutorial';

export const EV_CONCEPTS: Record<string, ConceptText> = {
  matrix: {
    what: 'A normal-form game lists each player\'s strategies and the payoff of every combination in a table. A Nash equilibrium is a cell where neither player can gain by changing only their own choice.',
    why: 'Most pricing, advertising and investment choices are made without seeing the rival\'s move. The matrix makes interdependence explicit and shows when individually sensible choices produce a collectively poor result.',
    how: 'For each column, mark the row player\'s best payoff; for each row, mark the column player\'s best payoff. Cells marked twice are pure-strategy Nash equilibria. A strategy is strictly dominant if it beats every alternative against every opposing choice; strictly dominated strategies can be deleted repeatedly (IEDS).',
    inGame: 'Q4 Innovation Dilemma: the R&D payoff matrix is computed from the price-competition model, so the dominance and equilibrium analysis you see reflects actual game consequences.',
    change: 'Raising the temptation payoff deepens a Prisoner\'s Dilemma; making coordination payoffs asymmetric creates multiple equilibria and a selection problem.',
    lesson: 'Before deciding, write the matrix from the rival\'s point of view too. If the rival has a dominant strategy, plan around it rather than hoping.',
    limits: 'Assumes payoffs are known and players are rational. It says nothing about which of several equilibria will be played, and real managers may value fairness or reputation.',
    sessions: 'Sessions 3–4',
  },
  mixed: {
    what: 'A mixed strategy randomises between actions with chosen probabilities. In a mixed-strategy equilibrium each player mixes so that the opponent is indifferent between their options.',
    why: 'Predictable behaviour can be exploited: an auditor who always checks the same plant, a server who always serves wide.',
    how: 'In a 2×2 game, choose your probability p so the opponent\'s expected payoffs from their two actions are equal. The engine solves this and refuses to report probabilities outside (0, 1).',
    inGame: 'Random audits in SupplyChain Wars and the "Unpredictable" opponent personality use strategic randomisation.',
    change: 'If one outcome becomes more costly to the opponent, your equilibrium mix shifts — your probabilities depend on the opponent\'s payoffs, not your own.',
    lesson: 'Randomising is not indecision; it is a deliberate defence against being read.',
    limits: 'People are poor at true randomisation, and the equilibrium mix requires knowing the opponent\'s payoffs.',
    sessions: 'Session 6',
  },
  tree: {
    what: 'An extensive-form game shows who moves when, as a tree. Backward induction solves it from the end: at each final decision pick the best action, then move one step back.',
    why: 'Entry, capacity and negotiation decisions are sequential. The tree reveals whether a threat or promise will actually be carried out.',
    how: 'At every decision node, the mover chooses the child with the highest payoff for them. The resulting choices at every node form a subgame-perfect Nash equilibrium (a complete contingent strategy); the highlighted path is the play that results.',
    inGame: 'Q1 Market Entry: the tree is built from the actual Cournot model for quarters 1–2. Vahan\'s hidden reputation value can make fighting rational against a small entrant.',
    change: 'If fighting becomes cheaper for the incumbent (sunk excess capacity, reputation value), the threat becomes credible and entry may be deterred.',
    lesson: 'Judge threats by the threatener\'s incentives at the moment of action, not by how loudly they are made. Commitments that change those incentives are what deter.',
    limits: 'Requires perfect information about payoffs and order of moves. Real entry battles involve uncertainty about rivals\' costs and motives.',
    sessions: 'Sessions 8–11',
  },
  cournot: {
    what: 'In Cournot competition firms choose output simultaneously; the market price falls as total output rises (P = a − bQ).',
    why: 'Capacity-heavy industries — steel, cement, automobiles — compete largely on how much to produce.',
    how: 'Each firm\'s best response is q = (a − c − bQ₋ᵢ)/(2b), cut off at zero and at capacity. The equilibrium is where all best responses are mutually consistent. With P = 100 − Q and c = 20, each duopolist produces 26.67.',
    inGame: 'Quarters 1–4: rivals choose output at the same time as you. Capacity limits and outsourcing premiums are handled exactly rather than with the unconstrained formula.',
    change: 'More firms push output up and price towards cost; a cost advantage shifts output towards the efficient firm; binding capacity changes the equilibrium.',
    lesson: 'Producing more lowers the price on every unit you sell. Your best output depends on what rivals produce.',
    limits: 'Assumes homogeneous products and that firms choose quantities and let price clear the market — closer to capacity-constrained industries than to retail pricing.',
    sessions: 'Session 5',
  },
  bertrand: {
    what: 'In Bertrand competition firms set prices. With identical products and no capacity limits, the cheapest firm takes the whole market.',
    why: 'It explains why price wars between similar products can wipe out profits — and why differentiation matters.',
    how: 'With equal costs, any price above cost invites undercutting, so equilibrium price equals marginal cost (the Bertrand paradox). With unequal costs the low-cost firm limit-prices just below the rival\'s cost. In the game we use a differentiated (logit) model where each firm\'s equilibrium markup is 1/(λ(1 − share)).',
    inGame: 'Quarters 5–10 use differentiated Bertrand competition: quality, brand and price all matter, and capacity caps sales.',
    change: 'Product differentiation, capacity limits, or repeated interaction each break the price-equals-cost result.',
    lesson: 'If your product is a commodity, price competition is brutal. Differentiate, or avoid competing on price alone.',
    limits: 'The classical result requires identical products, unlimited capacity, one-shot interaction and full information — rarely all true in real markets.',
    sessions: 'Session 5',
  },
  repeated: {
    what: 'When the same rivals meet again and again, today\'s actions influence tomorrow\'s responses. Strategies like Tit-for-Tat and Grim Trigger reward cooperation and punish defection.',
    why: 'It explains why some markets sustain cooperation (airline alliances, supplier partnerships) while others collapse into price wars (OPEC quota cheating).',
    how: 'With Grim Trigger, cooperating forever is worth R/(1 − δ); deviating once is worth T + δP/(1 − δ). Cooperation is sustainable when δ ≥ (T − R)/(T − P). The Folk theorem says many outcomes — including cooperation — can be equilibria if players are patient enough.',
    inGame: 'Quarters 5–10: rivals react to whether you undercut the price-discipline reference. Expert rivals defect in the final known quarter.',
    change: 'With a known final round, backward induction unravels cooperation; lower patience (δ) or noisy monitoring makes cooperation fragile.',
    lesson: 'The shadow of the future is a strategic asset. Forgiving, reciprocal strategies often outperform aggressive ones over time.',
    limits: 'Assumes actions are observed accurately. Tacit coordination is legally sensitive: explicit price agreements are illegal (Competition Act, 2002).',
    sessions: 'Session 12',
  },
  bayes: {
    what: 'Bayesian updating revises beliefs about something hidden (a rival\'s cost, a supplier\'s quality) using evidence and how likely that evidence is under each possibility.',
    why: 'Managers rarely know rivals\' types. Updating correctly avoids both ignoring evidence and over-reacting to it.',
    how: 'Posterior = Likelihood × Prior ÷ P(evidence). Equivalently, posterior odds = prior odds × likelihood ratio. Evidence that is impossible under the model leaves beliefs unchanged and is flagged.',
    inGame: 'Q5 Competitor Intelligence: VoltRide\'s past output and an optional research report update your belief about its cost type. Screening tests in SupplyChain Wars work the same way.',
    change: 'A stronger prior needs stronger evidence to move. Signals that are equally likely under both types carry no information.',
    lesson: 'Ask "how much more likely is this evidence if X is true than if it is false?" — that ratio is what should move your belief.',
    limits: 'Requires likelihoods you trust. Real signals can be manipulated by the other side (strategic signalling).',
    sessions: 'Sessions 2, 14',
  },
  beauty: {
    what: 'Players guess a number; the winner is closest to 2/3 of the average guess. The only Nash equilibrium is everyone guessing 0.',
    why: 'Keynes compared financial markets to a contest where you must predict what others think others will think.',
    how: 'Level-0 players guess randomly (average 50); level-1 guesses 2/3 × 50 = 33; level-2 guesses 22; and so on. Iterated reasoning converges to 0.',
    inGame: 'The behavioural and adaptive opponents model bounded rationality: they reason a limited number of steps or learn from history rather than computing the equilibrium.',
    change: 'With more sophisticated players the winning number falls towards 0; with naive players it stays high.',
    lesson: 'Playing the equilibrium is not always best. Predict how far others actually reason.',
    limits: 'The level-k distribution is an assumption; real populations vary and learn with repetition.',
    sessions: 'Sessions 4, 20',
  },
};

export const EV_TUTORIAL: TutorialStep[] = [
  { title: 'You run a carmaker', body: 'You are CEO of a company entering India\'s new electric-vehicle market against computer-controlled rivals. The game lasts 10 quarters.' },
  { title: 'One stage per quarter', body: 'Each quarter has a strategic decision (entry, capacity, R&D, intelligence, alliance, disruption) plus a market decision: how many cars to make (quarters 1–4) or what price to charge (quarters 5–10).' },
  { title: 'Forecasts are not results', body: 'Amber panels show forecasts that assume rivals repeat last quarter. Actual demand and rival moves are revealed only after you submit.' },
  { title: 'Rivals have hidden strategies', body: 'Some best-respond, some retaliate, one may genuinely learn from your behaviour. Watch how they react — their identities are revealed at the end.' },
  { title: 'Win on long-term value', body: 'Your score combines company value, profit versus an equilibrium benchmark, financial sustainability, market position and decision quality. Market share alone does not win.' },
];

export function EVHowTo() {
  return (
    <div>
      <h3 className="mb-1 text-[16px] font-bold">What the game is about</h3>
      <p>You lead a car company entering India's emerging electric-vehicle (EV) market. Three fictional rivals — the incumbent Vahan Motors, the startup VoltRide and the premium Zenith Mobility — compete with you for 10 quarters. All data are synthetic.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Your objective</h3>
      <p>Build sustainable long-term company value: profit, cash, capacity worth owning and a defensible market position. A huge market share bought with losses does not win.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">How a quarter works</h3>
      <ul>
        <li>Read the stage briefing and make the stage decision (if any).</li>
        <li>Set your output (quarters 1–4) or your price (quarters 5–10). Rivals decide at the same time without seeing your choice.</li>
        <li>Submit. Demand is realised, the market clears and profits are booked. Review the results and, if you like, reveal the equilibrium benchmark.</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">The ten stages</h3>
      <ol className="list-decimal pl-5">
        <li><b>Market entry</b> — large, pilot or delayed entry against an incumbent's threat (game tree, credible threats).</li>
        <li><b>Capacity</b> — an irreversible commitment that changes your costs and rivals' expectations.</li>
        <li><b>Production battle</b> — Cournot quantity competition.</li>
        <li><b>Innovation dilemma</b> — R&D as a simultaneous game (payoff matrix).</li>
        <li><b>Competitor intelligence</b> — infer VoltRide's hidden cost with Bayes' rule; competition moves to prices.</li>
        <li><b>Price competition I</b> and 7. <b>II</b> — repeated pricing against reciprocating rivals.</li>
        <li value={8}><b>Charging alliance</b> — split the value of a joint network (Shapley value, Core).</li>
        <li><b>Disruption</b> — respond to a market shock with the resources you have.</li>
        <li><b>The final quarter</b> — end-game effects.</li>
      </ol>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">How outcomes are calculated</h3>
      <ul>
        <li>Quarters 1–4: price P = a − b × (total output). Profit = (P − unit cost) × output − fixed costs. Fixed costs are ₹0.8 crore per 100 cars of capacity plus ₹12 crore overhead.</li>
        <li>Quarters 5–10: buyers choose among models by price, quality and brand (a logit demand model). Sales cannot exceed capacity plus outsourcing.</li>
        <li>Negative cash is an overdraft costing 3% per quarter.</li>
        <li>Prices and unit costs are in ₹ lakh per car; money is in ₹ crore; output is shown in cars.</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Final score (0–100)</h3>
      <ul>
        <li>30% long-term company value vs. a theory-guided strategy in the identical scenario</li>
        <li>25% profit vs. the static Nash-equilibrium benchmark</li>
        <li>15% financial sustainability (loss quarters, negative cash)</li>
        <li>15% competitive position (share and value rank)</li>
        <li>15% decision quality: your profit ÷ the best response to what rivals actually did</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">An example quarter</h3>
      <p>In Q3 the forecast says rivals will produce 15,000 cars. Your best-response curve suggests about 3,600. You choose 3,600. Demand turns out 3% stronger than expected, rivals actually produce 15,800, and the price settles at ₹15.1 lakh. You earn ₹95 crore. Revealing the equilibrium shows you would have earned ₹97 crore with perfect hindsight — a small regret.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Beginner tips</h3>
      <ul>
        <li>Idle capacity costs money every quarter.</li>
        <li>Producing far above your best response lowers the price for everyone, including you.</li>
        <li>Undercutting rivals who reciprocate starts price wars.</li>
        <li>In the alliance, start from the Shapley value and check the stability box.</li>
      </ul>
    </div>
  );
}

export const EV_CONCEPT_MAP: { stage: string; concepts: string; sessions: string; model: string }[] = [
  { stage: 'Q1 Market entry', concepts: 'Extensive form, backward induction, SPNE, credible threats, entry deterrence, commitment', sessions: '8, 9, 10, 11', model: 'Entry game tree with payoffs from the Cournot model' },
  { stage: 'Q2 Capacity', concepts: 'Strategic commitment, capacity preemption, irreversibility', sessions: '10, 11, 13', model: 'Capacity → scale economies, fixed costs, rival capacity responses' },
  { stage: 'Q1–Q4 Production', concepts: 'Cournot competition, best responses, Nash equilibrium', sessions: '4, 5', model: 'P = a − bQ with capacity and outsourcing constraints' },
  { stage: 'Q4 Innovation', concepts: 'Normal form, dominance, Nash equilibrium, Prisoner\'s Dilemma check', sessions: '3, 4, 7 (Boeing–Airbus)', model: '2×2 matrix computed from the pricing model' },
  { stage: 'Q5 Intelligence', concepts: 'Incomplete information, Bayesian updating, signals', sessions: '2, 14', model: 'Normal likelihoods of observed output; binary research report' },
  { stage: 'Q5–Q10 Pricing', concepts: 'Differentiated Bertrand, repeated games, TFT, Grim Trigger, finite horizon', sessions: '5, 12', model: 'Logit demand; reciprocating and learning rivals' },
  { stage: 'Q8 Alliance', concepts: 'Characteristic function, Shapley value, Core, bargaining', sessions: '15, 16, 17, 19', model: '3-player TU game; partners test stability' },
  { stage: 'Q9 Disruption', concepts: 'Strategic decisions under uncertainty, commitment vs flexibility', sessions: '11, 20', model: 'Seeded shock changes costs or demand' },
  { stage: 'Learning Mode', concepts: 'Mixed strategies, Keynes\' beauty contest, Bertrand paradox, Folk theorem', sessions: '4, 5, 6, 12', model: 'Interactive labs' },
];
