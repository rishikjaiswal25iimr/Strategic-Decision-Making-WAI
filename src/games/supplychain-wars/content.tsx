import type { ConceptText } from '../../components/game-ui/ConceptCard';
import type { TutorialStep } from '../../components/game-ui/Tutorial';

export const SC_CONCEPTS: Record<string, ConceptText> = {
  auction: {
    what: 'In a procurement (reverse) auction, suppliers compete to sell to one buyer and the lowest bid wins. Each supplier knows its own cost; the buyer does not.',
    why: 'Auctions make suppliers compete openly and can reveal cost information — but the rules change how they bid.',
    how: 'First-price (pay-as-bid): with costs uniform on [c_lo, c_hi] and n bidders, the equilibrium bid is cost + (c_hi − cost)/n. Second-price (Vickrey): the winner is paid the second-lowest bid, so bidding true cost is dominant. Revenue equivalence: expected payment = expected second-lowest cost in both.',
    inGame: 'Month 2: you choose the format and reserve price; shortlisted suppliers bid using these equilibrium rules (opportunists shade more).',
    change: 'More bidders shrink bid shading; a tight reserve excludes high-cost bidders and may leave you with nobody.',
    lesson: 'Design the rules, not just the shortlist. And remember the lowest bid may be low for a bad reason.',
    limits: 'Assumes independent private costs and risk-neutral suppliers. Auctions are a complementary extension to the course, not a dedicated session.',
    sessions: 'Complementary extension (course description mentions auctions)',
  },
  lemons: {
    what: 'Adverse selection occurs when one side has hidden information about quality before a deal. If buyers can only pay for average quality, high-quality sellers may withdraw — Akerlof\'s market for lemons.',
    why: 'In procurement, the cheapest bidders may be cheap because they cut corners.',
    how: 'Buyers pay the expected value of the pool. If that is below good sellers\' costs, they exit, lowering the pool average and the price further: the market can unravel.',
    inGame: 'In Advanced and Expert scenarios unreliable suppliers have systematically lower costs, so the lowest auction bid is often a lemon.',
    change: 'Better screening, warranties or certification stop the unravelling.',
    lesson: 'When quality is hidden, a low price is information too — and not always good news.',
    limits: 'Real markets have reputations, repeat business and regulation that soften adverse selection.',
    sessions: 'Session 14',
  },
  screening: {
    what: 'Signalling: the informed party takes a costly action to reveal its type. Screening: the uninformed party designs tests or menus that make types sort themselves.',
    why: 'Verification costs money; doing it where it changes decisions is the skill.',
    how: 'Each test has a pass rate for reliable and unreliable suppliers. Bayes\' rule turns a result into a posterior; the likelihood ratio (e.g. 0.9/0.3 = 3 for an audit pass) multiplies the odds.',
    inGame: 'Month 3: audits, samples, certificate checks, financial reviews and warranty demands update beliefs shown as probability bars.',
    change: 'Tests that both types pass equally often carry no information. Expensive tests are worth it only when beliefs are uncertain and the supplier matters.',
    lesson: 'Design choices that only the good type finds cheap — warranties are a classic screening device.',
    limits: 'Assumes test pass rates are known; sophisticated suppliers might game signals.',
    sessions: 'Session 14',
  },
  bargain: {
    what: 'Bargaining divides a surplus. The ZOPA (zone of possible agreement) runs from the seller\'s walk-away price to the buyer\'s. Each side\'s walk-away price comes from its BATNA (best alternative to a negotiated agreement).',
    why: 'Most supplier deals are negotiated. Knowing your BATNA and the other side\'s patience tells you how hard to push.',
    how: 'Nash bargaining maximises (gain_B)^w (gain_S)^(1−w), giving the buyer w of the surplus (price 80 when the ZOPA is 60–100 and w = ½). Rubinstein alternating offers: the first proposer gets (1 − δ₂)/(1 − δ₁δ₂). With a deadline, backward induction from the last round gives the finite-horizon split.',
    inGame: 'Month 4: you negotiate against a supplier with a hidden walk-away price and patience. It accepts offers that beat its discounted next counter-offer; behavioural suppliers reject "insulting" offers.',
    change: 'A better BATNA moves the price in your favour; more patience raises your share; a deadline gives the last proposer power.',
    lesson: 'Improve your alternatives before you negotiate; never pay more than your BATNA.',
    limits: 'The Rubinstein closed form assumes infinite horizon, a fixed pie and complete information; the app uses finite-horizon backward induction otherwise.',
    sessions: 'Sessions 9, 19',
  },
  ultimatum: {
    what: 'One player proposes a split; the other accepts (both get the proposal) or rejects (both get nothing).',
    why: 'It is the simplest test of whether people behave like the subgame-perfect model predicts.',
    how: 'Backward induction: the responder accepts any positive amount, so the proposer offers the minimum. Experiments: offers of 40–50% are common and offers below ~20–30% are often rejected.',
    inGame: 'Behavioural suppliers in SupplyChain Wars and behavioural partners in Coalition Crisis reject offers they consider unfair.',
    change: 'Raising the responder\'s fairness threshold makes generous offers optimal even for a purely selfish proposer.',
    lesson: 'Predicting the other side\'s actual behaviour beats assuming textbook rationality.',
    limits: 'The fairness threshold is an assumption; it varies with culture, stakes and framing.',
    sessions: 'Sessions 9, 20',
  },
  moral: {
    what: 'Moral hazard arises when one party\'s action after the contract is hidden. A supplier may shirk on quality if it does not pay to take care.',
    why: 'Contracts are incomplete; incentives fill the gap.',
    how: 'High effort is chosen if expected penalties avoided + expected bonus + relationship value ≥ effort cost (incentive compatibility). The supplier signs only if expected profit is non-negative (participation constraint).',
    inGame: 'Month 5 incentive table; monthly effort choices depend on your contract, the supplier\'s personality and how you treat it.',
    change: 'Higher penalties raise effort but can drive suppliers away; long contracts add relationship value.',
    lesson: 'Pay for what you can measure; make good behaviour the supplier\'s own best interest.',
    limits: 'Assumes defects are measured accurately and penalties are enforceable.',
    sessions: 'Sessions 13–14',
  },
  matching: {
    what: 'Two-sided matching pairs agents on two sides who rank each other. A matching is stable if no pair would rather be together than with their current partners.',
    why: 'Plants and suppliers, startups and investors, firms and graduates all form partnerships this way.',
    how: 'Deferred acceptance: proposers propose to their favourite remaining option; receivers hold their best proposal and reject the rest; repeat. The result is always stable and is best for the proposing side among stable matchings.',
    inGame: 'Month 11: match four plants with four regional suppliers. Unstable assignments lose partners to blocking pairs.',
    change: 'Swapping which side proposes can change who gets their top choice.',
    lesson: 'Stability is about preferences, not total score: a greedy "maximum value" assignment can still unravel.',
    limits: 'One-to-one matching with strict preferences; many-to-one markets need extensions.',
    sessions: 'Session 18',
  },
};

export const SC_TUTORIAL: TutorialStep[] = [
  { title: 'You buy for a factory', body: 'You are Head of Procurement for an EV components maker that needs 10,000 castings a month. The game lasts 12 months.' },
  { title: 'Hidden quality', body: 'Every supplier claims excellent quality. Some are unreliable. Bars show your belief that each is reliable, updated with Bayes\' rule as evidence arrives.' },
  { title: 'Price is not the whole cost', body: 'Late or defective parts stop your line (₹2,500 per missing unit) or reach customers (₹3,000 per escaped defect). You are scored on total procurement cost and continuity.' },
  { title: 'Relationships remember', body: 'From month 7, how you treat your main supplier changes its effort. Squeezing saves money today and may cost you tomorrow.' },
];

export function SCHowTo() {
  return (
    <div>
      <h3 className="mb-1 text-[16px] font-bold">What the game is about</h3>
      <p>You run procurement for Bharat Precision Components (fictional), which needs about 10,000 aluminium castings a month. Over 12 months you replace an expensive legacy supplier (₹1,050 per unit) with a better supply base.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Your objective</h3>
      <p>Minimise total procurement cost while keeping production supplied with good parts. Cheap parts that arrive late or defective are expensive.</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Month by month</h3>
      <ol className="list-decimal pl-5">
        <li><b>Discovery</b>: shortlist 3–5 suppliers from public profiles.</li>
        <li><b>Reverse auction</b>: choose first- or second-price rules and a reserve price.</li>
        <li><b>Screening</b>: buy tests (audit, sample, certificate check, financial review, warranty request) that update your beliefs.</li>
        <li><b>Negotiation</b>: alternating offers for a secondary contract, with a deadline and a hidden walk-away price.</li>
        <li><b>Contract</b>: confirm the primary supplier and set penalties, bonuses and duration. New suppliers start delivering.</li>
        <li><b>Allocation</b>: split volume, set safety stock and spot cover.</li>
        <li>to 9. <b>Relationship</b>: honour, squeeze, reward, develop or penalise your primary supplier; handle hold-up demands.</li>
        <li value={10}><b>Disruption</b>: a shock hits; respond with backups, expediting or stock.</li>
        <li><b>Stable matching</b>: pair four group plants with four regional suppliers.</li>
        <li><b>Joint cost reduction</b>: split savings from a partnership with your suppliers.</li>
      </ol>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">How outcomes are calculated</h3>
      <ul>
        <li>Reliable suppliers: about 2% defects and 5% late deliveries; unreliable: about 9% and 25%. High effort cuts both by 40%; supplier development cuts them further.</li>
        <li>70% of defects are caught at inspection (₹50 handling, then a shortage); 30% escape to customers (₹3,000 each).</li>
        <li>A late supplier delivers 60% on time and the rest next month.</li>
        <li>Shortages are covered first by stock, then by the spot market (if on, up to 4,000 units at ₹1,250), then become lost production (₹2,500 per unit).</li>
        <li>Money is in ₹ lakh; prices are ₹ per unit.</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Final score (0–100)</h3>
      <ul>
        <li>30% total cost vs. a risk-adjusted strategy in the same scenario</li>
        <li>20% demand fulfilment · 15% quality (escaped defects) · 10% OTIF</li>
        <li>10% negotiation (surplus captured) · 10% resilience in the disruption · 5% relationship health</li>
      </ul>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Example</h3>
      <p>In month 6 you give 6,000 units to your auction winner at ₹840 and 4,000 to a negotiated partner at ₹880. The winner is late (delivers 3,600 on time) and 9% of its parts are defective. Your 1,500-unit safety stock and 900 spot units cover most of the gap; 300 units of production are lost (₹7.5 lakh).</p>
      <h3 className="mb-1 mt-3 text-[16px] font-bold">Beginner tips</h3>
      <ul>
        <li>Shortlist more capacity than you need.</li>
        <li>Screen the suppliers you are actually likely to use.</li>
        <li>Never offer above your BATNA in negotiation.</li>
        <li>Keep spot cover on unless you hold stock.</li>
      </ul>
    </div>
  );
}

export const SC_CONCEPT_MAP = [
  { stage: 'M1 Discovery', concepts: 'Incomplete information, public signals, adverse selection', sessions: '2, 14', model: 'Bayesian prior from certification and references' },
  { stage: 'M2 Reverse auction', concepts: 'Private values, bid shading, dominant-strategy bidding, revenue equivalence (extension)', sessions: 'Extension', model: 'First-price BNE bids; Vickrey truthful bids' },
  { stage: 'M3 Screening', concepts: 'Signalling, screening, market for lemons, Bayesian updating', sessions: '14', model: 'Test likelihoods → posterior beliefs' },
  { stage: 'M4 Negotiation', concepts: 'ZOPA, BATNA, Nash bargaining, Rubinstein, deadlines, ultimatum behaviour', sessions: '9, 19', model: 'Alternating offers with SPNE acceptance and fairness rejection' },
  { stage: 'M5 Contract', concepts: 'Moral hazard, incentive compatibility, credible commitments', sessions: '13, 14', model: 'Supplier effort choice under penalties/bonuses' },
  { stage: 'M6–M9 Relationship', concepts: 'Repeated games, TFT, Grim Trigger, reputation, hold-up', sessions: '12, 13', model: 'Personality-driven effort; Beta-Bernoulli learning supplier' },
  { stage: 'M10 Disruption', concepts: 'Resilience, commitment vs flexibility', sessions: '13, 20', model: 'Seeded supply or demand shock' },
  { stage: 'M11 Matching', concepts: 'Gale–Shapley, stability, blocking pairs, proposer advantage', sessions: '18', model: 'Deferred acceptance on 4×4 preferences' },
  { stage: 'M12 Joint savings', concepts: 'Coalitions, Shapley value, Core', sessions: '15–17', model: '3-player savings game' },
];
