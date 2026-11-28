/**
 * SUPPLYCHAIN WARS – headless procurement game engine.
 * Units: quantities in thousand units per month; prices in ₹ per unit; money in ₹ lakh
 * (thousand units × ₹/unit ÷ 100 = ₹ lakh). All suppliers and data are fictional and synthetic.
 */
import { RNG, deriveSeed } from '../../engines/rng';
import { bayesUpdate } from '../../engines/bayesian';
import { firstPriceReverseBid } from '../../engines/auction';
import { nashBargainingPrice, rubinsteinShare, zopa } from '../../engines/bargaining';
import { galeShapley, blockingPairs, matchRanks, greedyMatching, prefsFromUtility } from '../../engines/matching';
import { gameFromLetters, shapley, checkCore, type TUGame } from '../../engines/cooperative';
import { clamp, mean } from '../../engines/stats';
import type { Difficulty } from '../../types/common';

export type SupplierPersonality = 'cooperative' | 'opportunist' | 'tft' | 'grim' | 'rational' | 'behavioural' | 'adaptive';
export type ScreenAction = 'audit' | 'sample' | 'certVerify' | 'financial' | 'warranty';
export type RelationAction = 'honour' | 'squeeze' | 'reward' | 'develop' | 'penalize';
export type DisruptionKind = 'shortage' | 'breakdown' | 'transport' | 'demandSpike' | 'costEscalation';

export interface Supplier {
  id: string;
  name: string;
  city: string;
  // hidden
  type: 'reliable' | 'unreliable';
  cost: number;
  financial: 'strong' | 'weak';
  personality: SupplierPersonality;
  patience: number; // discount factor per negotiation round
  // public
  capacity: number;
  claimedQuality: number; // % pass claimed
  claimedOTIF: number;
  hasCert: boolean;
  goodReferences: boolean;
  years: number;
  creditDays: number;
  // dynamic
  belief: number; // buyer's P(reliable) (public Bayesian state)
  beliefHistory: { label: string; prior: number; posterior: number; likR: number; likU: number }[];
  finBelief: number; // P(financially strong)
  health: number; // relationship health 0..100
  developed: boolean;
  squeezedCount: number;
  lastAction?: RelationAction;
  grimTriggered: boolean;
  adaptiveBeta: [number, number]; // Beta posterior on buyer squeeze probability
  holdupPending: boolean;
  priceAdj: number; // cumulative price adjustments (₹/unit)
  brokenUntil: number; // month until which capacity is 0
}

export interface Contract {
  supplierId: string;
  price: number;
  role: 'primary' | 'secondary' | 'spot';
  qualityPenalty: number; // ₹ per defective unit
  latePenaltyPct: number; // % of late order value
  bonus: number; // ₹ per unit in zero-defect months
  duration: number; // months committed
  minVolume: number; // thousand units/month committed
  warranty: boolean;
  startMonth: number;
}

export interface SCConfig {
  seed: number;
  difficulty: Difficulty;
  demand: number; // thousand units / month
  nSuppliers: number; // 5..8
  legacyPrice: number; // ₹/unit
  spotPrice: number;
  disruptionCostPerUnit: number; // ₹ lost contribution per unit short
  escapeCostPerUnit: number; // ₹ per escaped defect (warranty/field cost)
  auditCost: number; // ₹ lakh
  priorReliable: number;
  disruptionProb: number; // probability the M10 event is severe
}
export const DEFAULT_SC_CONFIG: SCConfig = {
  seed: 2026,
  difficulty: 'intermediate',
  demand: 10,
  nSuppliers: 6,
  legacyPrice: 1050,
  spotPrice: 1250,
  disruptionCostPerUnit: 2500,
  escapeCostPerUnit: 3000,
  auditCost: 3,
  priorReliable: 0.55,
  disruptionProb: 1,
};

export const SCREEN_INFO: Record<ScreenAction, { label: string; cost: (c: SCConfig) => number; likR: number; likU: number; what: string; kind: 'type' | 'financial' }> = {
  audit: { label: 'Factory audit', cost: (c) => c.auditCost, likR: 0.9, likU: 0.3, what: 'An engineer inspects the plant and process controls. Pass/fail.', kind: 'type' },
  sample: { label: 'Sample test', cost: () => 1, likR: 0.85, likU: 0.45, what: 'A trial batch of 200 castings is tested in your lab. Pass/fail.', kind: 'type' },
  certVerify: { label: 'Verify certification', cost: () => 0.5, likR: 0.97, likU: 0.55, what: 'Check with the certifying body whether the ISO certificate is genuine and current.', kind: 'type' },
  financial: { label: 'Financial assessment', cost: () => 1.5, likR: 0.9, likU: 0.2, what: 'Credit rating and balance-sheet review. Reports "healthy" or "stressed" (tests financial strength, not quality).', kind: 'financial' },
  warranty: { label: 'Demand a 2-year warranty', cost: () => 0, likR: 0.9, likU: 0.35, what: 'Screening by self-selection: suppliers expecting many defects are reluctant to accept a costly warranty.', kind: 'type' },
};

export interface MonthRecord {
  m: number;
  demand: number;
  deliveries: { supplierId: string; allocated: number; delivered: number; onTime: number; defects: number; escaped: number; effort: 'high' | 'low' | 'n/a'; late: boolean; price: number; penalty: number; bonus: number }[];
  legacy: number;
  spot: number;
  fromStock: number;
  shortage: number;
  costs: SCCosts;
  otif: number;
  fulfilment: number;
  notes: string[];
}
export interface SCCosts {
  purchase: number;
  legacy: number;
  spot: number;
  verification: number;
  negotiationDelay: number;
  handling: number;
  qualityFailure: number;
  disruption: number;
  holding: number;
  bonuses: number;
  penaltiesRecovered: number; // negative cost
  development: number;
  expedite: number;
}
export const emptyCosts = (): SCCosts => ({ purchase: 0, legacy: 0, spot: 0, verification: 0, negotiationDelay: 0, handling: 0, qualityFailure: 0, disruption: 0, holding: 0, bonuses: 0, penaltiesRecovered: 0, development: 0, expedite: 0 });
export const totalCost = (c: SCCosts) => c.purchase + c.legacy + c.spot + c.verification + c.negotiationDelay + c.handling + c.qualityFailure + c.disruption + c.holding + c.bonuses - c.penaltiesRecovered + c.development + c.expedite;

export interface Negotiation {
  supplierId: string;
  round: number; // number of buyer offers made
  maxRounds: number;
  buyerReservation: number; // buyer's walk-away price (BATNA)
  batnaLabel: string;
  history: { round: number; by: 'buyer' | 'supplier'; price: number; note?: string }[];
  status: 'open' | 'agreed' | 'failed' | 'walked';
  agreedPrice?: number;
  supplierAsk: number;
  delayCostPerRound: number;
}
export interface AuctionResult {
  format: 'first' | 'second';
  reserve: number;
  bids: { supplierId: string; bid: number | null }[];
  winner: string | null;
  price: number | null;
  awardedTo: string | null;
  awardPrice: number | null;
}
export interface MatchingStage {
  plants: string[];
  suppliers: string[];
  plantPrefs: number[][];
  supplierPrefs: number[][];
  utilityPlant: number[][];
  utilitySupplier: number[][];
  chosen?: { method: 'plants' | 'suppliers' | 'manual' | 'greedy'; match: (number | null)[]; blocking: [number, number][]; yourRank: number | null; saving: number };
}
export interface CoopStage {
  game: TUGame;
  ids: string[];
  shapley: number[];
  proposal?: number[];
  accepted?: boolean;
  reason?: string;
}

export interface SCDecision {
  shortlist?: string[];
  auction?: { format: 'first' | 'second'; reserve: number; award: 'lowest' | string };
  screening?: Record<string, ScreenAction[]>;
  negotiationTarget?: string; // used to open negotiation in M4 if none open
  contract?: { qualityPenalty: number; latePenaltyPct: number; bonus: number; duration: number; useWarranty: boolean; primaryId?: string };
  allocation?: Record<string, number>; // thousand units
  safetyStock?: number; // thousand units target
  spotCover?: boolean;
  relation?: RelationAction;
  holdupResponse?: 'accept' | 'reject';
  disruption?: 'backup' | 'expedite' | 'stock' | 'none';
  matching?: { method: 'plants' | 'suppliers' | 'manual' | 'greedy'; manual?: (number | null)[] };
  coop?: { myShare: number };
}

export interface SCState {
  version: number;
  config: SCConfig;
  month: number; // 1..12; 13 = finished
  suppliers: Supplier[];
  shortlist: string[];
  auction?: AuctionResult;
  negotiation?: Negotiation;
  contracts: Contract[];
  inventory: number;
  inTransit: Record<string, number>; // late units arriving next month
  safetyStock: number;
  spotCover: boolean;
  allocation: Record<string, number>;
  months: MonthRecord[];
  costs: SCCosts; // cumulative
  decisions: { m: number; stage: string; summary: string }[];
  log: { m: number; text: string; kind: 'info' | 'good' | 'bad' | 'event' }[];
  scenario: {
    screenDraws: Record<string, Record<ScreenAction, number>>;
    monthDraws: Record<number, Record<string, { late: number; defect: number; effort: number }>>;
    demandNoise: number[];
    event: DisruptionKind;
    breakdownTarget: string;
  };
  disruption?: { kind: DisruptionKind; response: string };
  matching?: MatchingStage;
  coop?: CoopStage;
  negotiationOutcome?: { supplierId: string; price: number | null; rs: number; rb: number; nbs: number; rubinstein: number; rounds: number; status: string };
  finished: boolean;
}

export const SC_VERSION = 2;
export const TOTAL_MONTHS = 12;
const EFFORT_COST = 15; // ₹/unit
const CATCH_RATE = 0.7;
const HANDLING = 50; // ₹ per caught defect
const HOLDING = 10; // ₹ per unit per month
const SPOT_CAP = 4; // thousand units per month
const EXPEDITE_COST = 40; // ₹ per unit to guarantee on-time
export const lakh = (qtyThousand: number, pricePerUnit: number) => (qtyThousand * pricePerUnit) / 100;

export interface SCStageDef {
  m: number;
  id: string;
  title: string;
  summary: string;
  concepts: string[];
  sessions: string;
}
export const SC_STAGES: SCStageDef[] = [
  { m: 1, id: 'discovery', title: 'Supplier Discovery', summary: 'Review supplier profiles and shortlist 3–5 candidates. Some information is hidden.', concepts: ['Incomplete information', 'Adverse selection', 'Signals'], sessions: 'Sessions 2, 14' },
  { m: 2, id: 'auction', title: 'Reverse Auction', summary: 'Shortlisted suppliers bid for your primary contract (≈60% of volume). Choose the rules; the award is provisional until due diligence.', concepts: ['Reverse auction', 'Bid shading', 'Private values', 'Mechanism design (extension)'], sessions: 'Complementary extension (auctions)' },
  { m: 3, id: 'screening', title: 'Signalling & Screening', summary: 'Verify claims before committing. Each test costs money and shifts your beliefs (Bayes\' rule).', concepts: ['Screening', 'Signalling', 'Bayesian updating', 'Market for lemons'], sessions: 'Session 14' },
  { m: 4, id: 'negotiation', title: 'Negotiation', summary: 'Negotiate a secondary contract. Offers, counter-offers, deadlines — and hidden reservation prices.', concepts: ['ZOPA', 'BATNA', 'Nash bargaining', 'Rubinstein bargaining', 'Deadlines'], sessions: 'Sessions 9, 19' },
  { m: 5, id: 'contract', title: 'Contract Design', summary: 'Design incentives: penalties, bonuses and duration change suppliers\' effort (moral hazard).', concepts: ['Moral hazard', 'Incentive compatibility', 'Credible commitments'], sessions: 'Sessions 13–14' },
  { m: 6, id: 'allocation', title: 'Order Allocation', summary: 'Split volume across suppliers, set a safety stock and decide on spot-market cover.', concepts: ['Diversification', 'Risk vs cost', 'Capacity constraints'], sessions: 'Sessions 1, 20' },
  { m: 7, id: 'relation1', title: 'Repeated Relationship I', summary: 'Your primary supplier\'s behaviour depends on how you treat it.', concepts: ['Repeated games', 'Tit-for-Tat', 'Reputation'], sessions: 'Session 12' },
  { m: 8, id: 'relation2', title: 'Repeated Relationship II', summary: 'Short-term savings or long-term trust? Watch for hold-up.', concepts: ['Grim Trigger', 'Hold-up', 'Shadow of the future'], sessions: 'Sessions 12–13' },
  { m: 9, id: 'relation3', title: 'Repeated Relationship III', summary: 'Relationships compound: reward, develop, squeeze or penalise.', concepts: ['Cooperation', 'Incentives', 'Reputation'], sessions: 'Session 12' },
  { m: 10, id: 'disruption', title: 'Supply Disruption', summary: 'A disruption hits. Your earlier choices determine your options.', concepts: ['Resilience', 'Commitment vs flexibility', 'Risk'], sessions: 'Sessions 13, 20' },
  { m: 11, id: 'matching', title: 'Stable Supplier Matching', summary: 'Match the group\'s four plants with four regional suppliers. Stability matters.', concepts: ['Gale–Shapley', 'Stable matching', 'Blocking pairs', 'Proposer advantage'], sessions: 'Session 18' },
  { m: 12, id: 'coop', title: 'Joint Cost Reduction', summary: 'Form a savings partnership with your suppliers and agree how to share the gains.', concepts: ['Coalitions', 'Shapley value', 'The Core'], sessions: 'Sessions 15–17' },
];
export const scStageOf = (m: number) => SC_STAGES[Math.min(SC_STAGES.length, Math.max(1, m)) - 1];

const NAMES: [string, string][] = [
  ['Apex Castings', 'Pune'],
  ['Shakti Metals', 'Chakan'],
  ['Deccan Alloys', 'Hyderabad'],
  ['Ganga Foundry', 'Kanpur'],
  ['Konark Die-Cast', 'Bhubaneswar'],
  ['Sahyadri Precision', 'Nashik'],
  ['Vindhya Metalworks', 'Indore'],
  ['Kaveri Components', 'Hosur'],
];

function personalitiesFor(d: Difficulty, n: number, rng: RNG): SupplierPersonality[] {
  const pools: Record<Difficulty, SupplierPersonality[]> = {
    beginner: ['cooperative', 'rational', 'cooperative', 'tft', 'rational', 'cooperative', 'rational', 'tft'],
    intermediate: ['tft', 'rational', 'opportunist', 'cooperative', 'behavioural', 'tft', 'rational', 'grim'],
    advanced: ['grim', 'opportunist', 'adaptive', 'tft', 'behavioural', 'rational', 'opportunist', 'adaptive'],
    expert: ['adaptive', 'opportunist', 'grim', 'adaptive', 'behavioural', 'opportunist', 'tft', 'adaptive'],
  };
  return rng.shuffle(pools[d]).slice(0, n);
}

export function createSCGame(cfgIn: Partial<SCConfig> = {}): SCState {
  const config: SCConfig = { ...DEFAULT_SC_CONFIG, ...cfgIn };
  const n = clamp(Math.round(config.nSuppliers), 5, 8);
  const rng = new RNG(deriveSeed(config.seed, 'sc-scenario'));
  const pers = personalitiesFor(config.difficulty, n, rng);
  const lemonCorrelation = config.difficulty === 'beginner' ? 0.3 : config.difficulty === 'intermediate' ? 0.6 : 1;
  const suppliers: Supplier[] = NAMES.slice(0, n).map(([name, city], i) => {
    const reliable = rng.bernoulli(config.priorReliable);
    // adverse selection: unreliable suppliers cut corners and have lower costs
    const lo = reliable ? 780 : 780 - 100 * lemonCorrelation;
    const hi = reliable ? 960 : 960 - 100 * lemonCorrelation;
    const cost = Math.round(rng.uniform(lo, hi));
    const hasCert = rng.bernoulli(reliable ? 0.8 : 0.4);
    const goodReferences = rng.bernoulli(reliable ? 0.8 : 0.45);
    return {
      id: `s${i + 1}`,
      name,
      city,
      type: reliable ? 'reliable' : 'unreliable',
      cost,
      financial: rng.bernoulli(reliable ? 0.75 : 0.45) ? 'strong' : 'weak',
      personality: pers[i],
      patience: clamp(0.85 + rng.uniform(-0.08, 0.08), 0.7, 0.95),
      capacity: rng.int(4, 8),
      claimedQuality: 97 + rng.int(0, 2) + (reliable ? 0 : 1) * 0.5,
      claimedOTIF: 92 + rng.int(0, 6),
      hasCert,
      goodReferences,
      years: rng.int(3, 30),
      creditDays: [30, 45, 60][rng.int(0, 2)],
      belief: config.priorReliable,
      beliefHistory: [],
      finBelief: 0.6,
      health: 60,
      developed: false,
      squeezedCount: 0,
      grimTriggered: false,
      adaptiveBeta: [1, 1],
      holdupPending: false,
      priceAdj: 0,
      brokenUntil: 0,
    };
  });
  // Public signals at discovery: certification held & references (Bayesian prior update)
  for (const s of suppliers) {
    const c = bayesUpdate([s.belief, 1 - s.belief], s.hasCert ? [0.8, 0.4] : [0.2, 0.6]);
    s.beliefHistory.push({ label: s.hasCert ? 'Holds ISO certificate' : 'No ISO certificate', prior: s.belief, posterior: c.posterior[0], likR: s.hasCert ? 0.8 : 0.2, likU: s.hasCert ? 0.4 : 0.6 });
    s.belief = c.posterior[0];
    const r = bayesUpdate([s.belief, 1 - s.belief], s.goodReferences ? [0.8, 0.45] : [0.2, 0.55]);
    s.beliefHistory.push({ label: s.goodReferences ? 'Positive customer references' : 'Mixed customer references', prior: s.belief, posterior: r.posterior[0], likR: s.goodReferences ? 0.8 : 0.2, likU: s.goodReferences ? 0.45 : 0.55 });
    s.belief = r.posterior[0];
  }
  const screenDraws: SCState['scenario']['screenDraws'] = {};
  for (const s of suppliers) screenDraws[s.id] = { audit: rng.next(), sample: rng.next(), certVerify: rng.next(), financial: rng.next(), warranty: rng.next() };
  const monthDraws: SCState['scenario']['monthDraws'] = {};
  for (let m = 1; m <= TOTAL_MONTHS; m++) {
    monthDraws[m] = {};
    for (const s of suppliers) monthDraws[m][s.id] = { late: rng.next(), defect: rng.normal(0, 1), effort: rng.next() };
  }
  const events: DisruptionKind[] = ['shortage', 'breakdown', 'transport', 'demandSpike', 'costEscalation'];
  const weak = suppliers.filter((s) => s.financial === 'weak');
  const state: SCState = {
    version: SC_VERSION,
    config: { ...config, nSuppliers: n },
    month: 1,
    suppliers,
    shortlist: [],
    contracts: [],
    inventory: 0,
    inTransit: {},
    safetyStock: 0,
    spotCover: true,
    allocation: {},
    months: [],
    costs: emptyCosts(),
    decisions: [],
    log: [{ m: 1, text: 'You are the new Head of Procurement at Bharat Precision Components. Your legacy supplier charges ₹1,050 per casting — the board expects you to build a cheaper, reliable supply base for the 10,000 castings needed every month.', kind: 'info' }],
    scenario: { screenDraws, monthDraws, demandNoise: [0, ...Array.from({ length: TOTAL_MONTHS }, () => rng.normal(0, 1))], event: rng.pick(events), breakdownTarget: (weak.length ? rng.pick(weak) : rng.pick(suppliers)).id },
    finished: false,
  };
  return state;
}

/* ------------------------------------------------------------------------ */
export const scClone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const sup = (s: SCState, id: string) => s.suppliers.find((x) => x.id === id)!;
function addLog(s: SCState, text: string, kind: 'info' | 'good' | 'bad' | 'event' = 'info') {
  s.log.push({ m: s.month, text, kind });
}
export function demandAt(s: SCState, m: number): number {
  const spike = s.disruption?.kind === 'demandSpike' && (m === 10 || m === 11) ? 1.3 : 1;
  return Math.max(0, s.config.demand * (1 + 0.04 * s.scenario.demandNoise[m]) * spike);
}
function baseDefect(sp: Supplier) {
  return (sp.type === 'reliable' ? 0.02 : 0.09) * (sp.developed ? 0.6 : 1);
}
function baseLate(sp: Supplier) {
  return (sp.type === 'reliable' ? 0.05 : 0.25) * (sp.developed ? 0.7 : 1);
}
export function contractOf(s: SCState, id: string): Contract | undefined {
  return s.contracts.find((c) => c.supplierId === id);
}
export function quotedPrice(s: SCState, id: string): number {
  const c = contractOf(s, id);
  if (c) return c.price + sup(s, id).priceAdj;
  const bid = s.auction?.bids.find((b) => b.supplierId === id)?.bid;
  return (bid ?? s.config.legacyPrice) + sup(s, id).priceAdj;
}
export function availableCapacity(s: SCState, id: string, m = s.month): number {
  const sp = sup(s, id);
  if (sp.brokenUntil >= m) return 0;
  const shortage = s.disruption?.kind === 'shortage' && m === 10 ? 0.6 : 1;
  return sp.capacity * shortage;
}

/* ---------------------------- Effort (moral hazard) ---------------------------- */
export interface EffortAnalysis {
  costHigh: number;
  benefitPenalty: number;
  benefitBonus: number;
  relationshipValue: number;
  chooseHigh: boolean;
  table: { effort: 'high' | 'low'; defect: number; late: number; expectedPenalty: number; expectedBonus: number; netPerUnit: number }[];
}
/** Supplier's per-unit effort trade-off under a contract. Rational suppliers pick the higher net payoff. */
export function effortAnalysis(_s: SCState, sp: Supplier, c: Pick<Contract, 'qualityPenalty' | 'latePenaltyPct' | 'bonus' | 'duration' | 'price'>): EffortAnalysis {
  const d0 = baseDefect(sp);
  const l0 = baseLate(sp);
  const row = (eff: 'high' | 'low') => {
    const m = eff === 'high' ? 0.6 : 1;
    const defect = d0 * m;
    const late = l0 * m;
    const expectedPenalty = defect * c.qualityPenalty + late * (c.latePenaltyPct / 100) * c.price;
    // P(zero-defect month) ≈ e^{-λ}, with λ = expected defective units in a 5k-unit lot / 100 (scaled)
    const pZero = Math.exp(-defect * 25);
    const expectedBonus = pZero * c.bonus;
    const netPerUnit = expectedBonus - expectedPenalty - (eff === 'high' ? EFFORT_COST : 0);
    return { effort: eff, defect, late, expectedPenalty, expectedBonus, netPerUnit };
  };
  const hi = row('high');
  const lo = row('low');
  // relationship value: future business is worth more with longer contracts and healthy relationships
  const relationshipValue = (c.duration / 8) * (sp.health / 100) * (sp.personality === 'cooperative' ? 18 : sp.personality === 'opportunist' ? 4 : 9);
  const chooseHigh = hi.netPerUnit + relationshipValue >= lo.netPerUnit;
  return { costHigh: EFFORT_COST, benefitPenalty: lo.expectedPenalty - hi.expectedPenalty, benefitBonus: hi.expectedBonus - lo.expectedBonus, relationshipValue, chooseHigh, table: [hi, lo] };
}

function supplierEffort(s: SCState, sp: Supplier, m: number): 'high' | 'low' {
  const c = contractOf(s, sp.id);
  const ea = effortAnalysis(s, sp, c ?? { qualityPenalty: 0, latePenaltyPct: 0, bonus: 0, duration: 1, price: quotedPrice(s, sp.id) });
  let high = ea.chooseHigh;
  const last = sp.lastAction;
  switch (sp.personality) {
    case 'cooperative':
      high = sp.squeezedCount >= 2 ? ea.chooseHigh : true;
      break;
    case 'tft':
      if (last === 'squeeze' || last === 'penalize') high = false;
      else if (last === 'reward' || last === 'develop' || last === 'honour') high = true;
      break;
    case 'grim':
      high = sp.grimTriggered ? false : true;
      break;
    case 'opportunist':
      high = ea.chooseHigh && !sp.holdupPending;
      break;
    case 'behavioural':
      if (last === 'penalize' || last === 'squeeze') high = false; // loss-averse sulking
      else if (last === 'reward') high = true; // strong reciprocity
      break;
    case 'adaptive': {
      // Beta-Bernoulli belief about the buyer's squeeze probability; effort pays if the relationship is likely to continue fairly
      const [a, b] = sp.adaptiveBeta;
      const pSqueeze = a / (a + b);
      const contValue = (1 - pSqueeze) * 30; // ₹/unit equivalent future value
      high = ea.table[0].netPerUnit + contValue * 0.5 >= ea.table[1].netPerUnit;
      break;
    }
    default:
      break;
  }
  void m;
  return high ? 'high' : 'low';
}

/* ---------------------------- Auction ---------------------------- */
export function runAuction(s: SCState, format: 'first' | 'second', reserve: number): AuctionResult {
  const ids = s.shortlist;
  const n = ids.length;
  const rng = new RNG(deriveSeed(s.config.seed, 'sc-auction'));
  const bids = ids.map((id) => {
    const sp = sup(s, id);
    if (sp.cost * 1.02 > reserve) return { supplierId: id, bid: null as number | null };
    let b = format === 'first' ? firstPriceReverseBid(sp.cost * 1.02, n, 680, 960, reserve) : sp.cost * 1.02; // 2% minimum margin in the "cost"
    if (sp.personality === 'opportunist') b *= format === 'first' ? 1.03 : 1; // extra shading
    if (sp.personality === 'behavioural') b *= 1 + rng.normal(0, 0.015);
    return { supplierId: id, bid: Math.round(Math.min(reserve, b)) };
  });
  const valid = bids.filter((b) => b.bid !== null).sort((a, b) => (a.bid as number) - (b.bid as number));
  const winner = valid[0]?.supplierId ?? null;
  let price: number | null = null;
  if (valid.length) price = format === 'first' ? (valid[0].bid as number) : valid.length > 1 ? (valid[1].bid as number) : reserve;
  return { format, reserve, bids, winner, price, awardedTo: winner, awardPrice: price };
}

/* ---------------------------- Negotiation ---------------------------- */
export function supplierReservation(s: SCState, id: string): number {
  const sp = sup(s, id);
  const margin = sp.personality === 'opportunist' ? 0.06 : 0.03;
  return Math.round(sp.cost * (1 + margin));
}
/** Buyer's best alternative for the secondary volume, excluding the negotiation partner. */
export function buyerBatna(s: SCState, targetId?: string): { price: number; label: string } {
  const a = s.auction;
  if (a) {
    const alts = a.bids.filter((b) => b.bid !== null && b.supplierId !== targetId && (b.supplierId !== a.awardedTo || sup(s, b.supplierId).capacity >= s.config.demand * 0.95)).sort((x, y) => (x.bid as number) - (y.bid as number));
    if (alts.length) return { price: alts[0].bid as number, label: `Accept the best alternative auction bid (₹${alts[0].bid}) from ${sup(s, alts[0].supplierId).name}` };
  }
  return { price: s.config.legacyPrice, label: `Stay with the legacy supplier at ₹${s.config.legacyPrice}` };
}
export function openNegotiation(s: SCState, id: string): Negotiation {
  const batna = buyerBatna(s, id);
  const rs = supplierReservation(s, id);
  const sp = sup(s, id);
  // supplier's opening ask: Rubinstein proposer share of its *estimate* of the surplus (it estimates the buyer's BATNA as the legacy price)
  const estRb = Math.max(batna.price, s.config.legacyPrice * 0.97);
  const share = rubinsteinShare(sp.patience, 0.85).proposer;
  const ask = Math.round(rs + Math.max(0.15, Math.min(0.9, share + (sp.personality === 'opportunist' ? 0.2 : 0))) * Math.max(20, estRb - rs));
  const maxRounds = s.config.difficulty === 'beginner' ? 6 : s.config.difficulty === 'expert' ? 4 : 5;
  return {
    supplierId: id,
    round: 0,
    maxRounds,
    buyerReservation: batna.price,
    batnaLabel: batna.label,
    history: [{ round: 0, by: 'supplier', price: ask, note: 'Opening ask' }],
    status: 'open',
    supplierAsk: ask,
    delayCostPerRound: 1.5,
  };
}

export function startNegotiation(prev: SCState, id: string): SCState {
  const s = scClone(prev);
  if (s.month !== 4 || (s.negotiation && s.negotiation.status === 'open')) return s;
  if (s.negotiation && s.negotiation.status !== 'open') return s; // one negotiation per game
  s.negotiation = openNegotiation(s, id);
  addLog(s, `You opened negotiations with ${sup(s, id).name}. Opening ask: ₹${s.negotiation.supplierAsk} per unit.`);
  return s;
}

/** Buyer makes an offer; supplier accepts, counters, or (at the deadline) breaks off. Returns new state. */
export function negotiationOffer(prev: SCState, price: number): SCState {
  const s = scClone(prev);
  const n = s.negotiation;
  if (!n || n.status !== 'open') return s;
  const sp = sup(s, n.supplierId);
  const rs = supplierReservation(s, sp.id);
  n.round += 1;
  n.history.push({ round: n.round, by: 'buyer', price });
  if (n.round > 1) s.costs.negotiationDelay += n.delayCostPerRound;
  const surplusEst = Math.max(1, n.supplierAsk - rs);
  const gain = price - rs;
  // Next counter-offer: concede towards rs, faster as the deadline approaches
  const remaining = n.maxRounds - n.round;
  const concession = remaining <= 0 ? 1 : sp.personality === 'opportunist' ? 0.25 : sp.personality === 'cooperative' ? 0.45 : 0.35;
  const nextAsk = Math.max(rs, Math.round(n.supplierAsk - concession * (n.supplierAsk - Math.max(rs, price))));
  // SPNE-style acceptance: accept if the offer beats the discounted value of its own next proposal
  let accept = gain >= 0 && gain >= sp.patience * (nextAsk - rs) - 1e-9;
  let note = '';
  // behavioural fairness: reject insulting offers (< 15% of the surplus it expects) unless it is the last round
  if (accept && sp.personality === 'behavioural' && gain < 0.15 * surplusEst && remaining > 0) {
    accept = false;
    note = 'Rejected as unfair (fairness preference) even though it covers costs.';
  }
  if (gain < 0) note = 'Below the supplier\'s walk-away price.';
  if (accept) {
    n.status = 'agreed';
    n.agreedPrice = price;
    n.history.push({ round: n.round, by: 'supplier', price, note: 'Accepted' });
    closeNegotiation(s);
    return s;
  }
  if (remaining <= 0) {
    n.status = 'failed';
    n.history.push({ round: n.round, by: 'supplier', price: nextAsk, note: note || 'Deadline reached — talks collapsed.' });
    closeNegotiation(s);
    return s;
  }
  n.supplierAsk = nextAsk;
  n.history.push({ round: n.round, by: 'supplier', price: nextAsk, note: note || 'Counter-offer' });
  return s;
}
export function negotiationAccept(prev: SCState): SCState {
  const s = scClone(prev);
  const n = s.negotiation;
  if (!n || n.status !== 'open') return s;
  n.status = 'agreed';
  n.agreedPrice = n.supplierAsk;
  n.history.push({ round: n.round, by: 'buyer', price: n.supplierAsk, note: 'You accepted the supplier\'s ask' });
  closeNegotiation(s);
  return s;
}
export function negotiationWalk(prev: SCState): SCState {
  const s = scClone(prev);
  const n = s.negotiation;
  if (!n || n.status !== 'open') return s;
  n.status = 'walked';
  n.history.push({ round: n.round, by: 'buyer', price: n.buyerReservation, note: 'You walked away to your BATNA' });
  closeNegotiation(s);
  return s;
}
function closeNegotiation(s: SCState) {
  const n = s.negotiation!;
  const rs = supplierReservation(s, n.supplierId);
  const rb = n.buyerReservation;
  const nb = nashBargainingPrice(rb, rs, 0.5);
  const rub = rubinsteinShare(0.85, sup(s, n.supplierId).patience); // buyer proposes first
  const rubPrice = zopa(rb, rs).exists ? rb - rub.proposer * (rb - rs) : NaN;
  s.negotiationOutcome = { supplierId: n.supplierId, price: n.status === 'agreed' ? n.agreedPrice ?? null : null, rs, rb, nbs: nb.price, rubinstein: rubPrice, rounds: n.round, status: n.status };
  const sp = sup(s, n.supplierId);
  if (n.status === 'agreed') {
    addLog(s, `Agreement with ${sp.name} at ₹${n.agreedPrice} per unit after ${n.round} offer(s).`, 'good');
  } else addLog(s, n.status === 'walked' ? `You walked away from ${sp.name}.` : `Talks with ${sp.name} collapsed at the deadline.`, 'bad');
}

/* ---------------------------- Matching (M11) ---------------------------- */
export function buildMatching(s: SCState): MatchingStage {
  const rng = new RNG(deriveSeed(s.config.seed, 'sc-matching'));
  const plants = ['Pune (your plant)', 'Chennai', 'Gurugram', 'Sanand'];
  const suppliers = ['Narmada Forge', 'Tapti Castings', 'Godavari Metals', 'Krishna Alloys'];
  const uP = plants.map(() => suppliers.map(() => Math.round(rng.uniform(40, 100))));
  const uS = suppliers.map(() => plants.map(() => Math.round(rng.uniform(40, 100))));
  // make the instance interesting: proposer side matters (classic conflict)
  uP[0][0] = 99;
  uS[0][1] = 98;
  uS[0][0] = 55;
  uP[1][0] = 95;
  return { plants, suppliers, plantPrefs: prefsFromUtility(uP), supplierPrefs: prefsFromUtility(uS), utilityPlant: uP, utilitySupplier: uS };
}
export function evaluateMatching(ms: MatchingStage, method: 'plants' | 'suppliers' | 'manual' | 'greedy', manual?: (number | null)[]) {
  let match: (number | null)[];
  if (method === 'plants') match = galeShapley(ms.plantPrefs, ms.supplierPrefs).proposerMatch;
  else if (method === 'suppliers') {
    const r = galeShapley(ms.supplierPrefs, ms.plantPrefs).receiverMatch; // plants' partners
    match = r;
  } else if (method === 'greedy') match = greedyMatching(ms.utilityPlant.map((row, i) => row.map((u, j) => u + ms.utilitySupplier[j][i])));
  else match = manual ?? [0, 1, 2, 3];
  const blocking = blockingPairs(ms.plantPrefs, ms.supplierPrefs, match);
  const ranks = matchRanks(ms.plantPrefs, match);
  return { match, blocking, ranks };
}

/* ---------------------------- Coalition (M12) ---------------------------- */
export function buildCoop(s: SCState): CoopStage {
  const prim = s.contracts.find((c) => c.role === 'primary');
  const sec = s.contracts.find((c) => c.role === 'secondary') ?? s.contracts.find((c) => c.role !== 'primary');
  const ids = [prim?.supplierId ?? s.shortlist[0], sec?.supplierId ?? s.shortlist[1] ?? s.shortlist[0]];
  const h1 = sup(s, ids[0]).health / 100;
  const h2 = sup(s, ids[1]).health / 100;
  // Annual savings (₹ lakh) from joint process improvement & shared logistics; better relationships unlock more synergy
  const v = {
    B: 6,
    P: 2,
    S: 2,
    BP: Math.round(18 + 8 * h1),
    BS: Math.round(15 + 7 * h2),
    PS: s.config.difficulty === 'advanced' || s.config.difficulty === 'expert' ? 16 : 7,
    BPS: Math.round(34 + 8 * (h1 + h2) / 2),
  };
  const game = gameFromLetters(['You (buyer)', sup(s, ids[0]).name, sup(s, ids[1]).name], ['B', 'P', 'S'], v);
  return { game, ids, shapley: shapley(game) };
}

/* ---------------------------- Validation & transition ---------------------------- */
export function validateSC(s: SCState, d: SCDecision): string | null {
  const m = s.month;
  if (s.finished) return 'The game is over.';
  if (m === 1) {
    const n = d.shortlist?.length ?? 0;
    if (n < 3 || n > 5) return 'Shortlist between 3 and 5 suppliers.';
  }
  if (m === 2 && !d.auction) return 'Choose auction rules.';
  if (m === 2 && d.auction && (d.auction.reserve < 600 || d.auction.reserve > 1300)) return 'Set a reserve (maximum) price between ₹600 and ₹1,300.';
  if (m === 4 && s.negotiation?.status === 'open') return 'Finish the negotiation first (agree, keep offering, or walk away).';
  if (m === 4 && !s.negotiation) return 'Open a negotiation with a supplier first.';
  if (m === 5 && !d.contract) return 'Design the contract.';
  if (m >= 6 && m <= 12 && m !== 11 && d.allocation) {
    for (const [id, q] of Object.entries(d.allocation)) {
      if (q < 0) return 'Allocations cannot be negative.';
      if (q > availableCapacity(s, id) + 1e-6) return `${sup(s, id).name} can supply at most ${availableCapacity(s, id).toFixed(1)}k units this month.`;
    }
  }
  if (m >= 7 && m <= 9 && !d.relation) return 'Choose how to treat your primary supplier this month.';
  if (m === 10 && !d.disruption) return 'Choose a disruption response.';
  if (m === 11 && !d.matching) return 'Choose a matching method.';
  if (m === 12 && !d.coop) return 'Propose a savings split.';
  return null;
}

function contractSuppliers(s: SCState): string[] {
  return s.contracts.map((c) => c.supplierId);
}

/** Default allocation: primary 60%, secondary 40% (within capacity), rest to other shortlisted. */
export function defaultAllocation(s: SCState): Record<string, number> {
  const D = demandAt(s, s.month);
  const alloc: Record<string, number> = {};
  let rem = D;
  const order = [...s.contracts].sort((a, b) => (a.role === 'primary' ? -1 : b.role === 'primary' ? 1 : 0));
  for (const c of order) {
    const target = c.role === 'primary' ? 0.6 * D : rem;
    const q = Math.min(target, availableCapacity(s, c.supplierId), rem);
    alloc[c.supplierId] = Math.round(q * 10) / 10;
    rem -= alloc[c.supplierId];
  }
  for (const id of s.shortlist) {
    if (rem <= 1e-6) break;
    if (alloc[id] !== undefined) continue;
    const q = Math.min(rem, availableCapacity(s, id));
    if (q > 0) {
      alloc[id] = Math.round(q * 10) / 10;
      rem -= alloc[id];
    }
  }
  return alloc;
}

function simulateMonth(s: SCState, alloc: Record<string, number>, opts: { expedite?: boolean; legacyAll?: boolean }): MonthRecord {
  const m = s.month;
  const D = demandAt(s, m);
  const costs = emptyCosts();
  const rec: MonthRecord = { m, demand: D, deliveries: [], legacy: 0, spot: 0, fromStock: 0, shortage: 0, costs, otif: 0, fulfilment: 0, notes: [] };
  // late units from last month arrive now
  let arrivals = 0;
  for (const [id, q] of Object.entries(s.inTransit)) {
    arrivals += q;
    costs.purchase += lakh(q, quotedPrice(s, id));
  }
  s.inTransit = {};
  s.inventory += arrivals;
  if (opts.legacyAll) {
    rec.legacy = D;
    costs.legacy = lakh(D, s.config.legacyPrice);
    rec.otif = 1;
    rec.fulfilment = 1;
    return rec;
  }
  let goodOnTime = 0;
  const transportShock = s.disruption?.kind === 'transport' && m === 10 ? 0.3 : 0;
  for (const [id, qRaw] of Object.entries(alloc)) {
    const q = Math.max(0, Math.min(qRaw, availableCapacity(s, id, m)));
    if (q <= 0) continue;
    const sp = sup(s, id);
    const c = contractOf(s, id);
    const price = quotedPrice(s, id);
    const effort = supplierEffort(s, sp, m);
    const em = effort === 'high' ? 0.6 : 1;
    const draws = s.scenario.monthDraws[m][id];
    const lateP = clamp(baseLate(sp) * em + transportShock, 0, 0.95);
    const late = opts.expedite ? false : draws.late < lateP;
    const onTime = late ? 0.6 * q : q;
    const defectRate = clamp(baseDefect(sp) * em * (1 + 0.25 * draws.defect), 0, 0.5);
    const defects = onTime * defectRate;
    const caught = defects * CATCH_RATE;
    const escaped = defects - caught;
    const goodUnits = onTime - caught;
    goodOnTime += goodUnits;
    if (late) s.inTransit[id] = (s.inTransit[id] ?? 0) + (q - onTime);
    // payments: pay for accepted units (escaped defects are paid for — they were not caught)
    costs.purchase += lakh(onTime - caught, price);
    costs.handling += lakh(caught, HANDLING);
    costs.qualityFailure += lakh(escaped, s.config.escapeCostPerUnit);
    let penalty = 0;
    let bonus = 0;
    if (c) {
      penalty += lakh(defects, c.qualityPenalty);
      if (late) penalty += lakh(q - onTime, (c.latePenaltyPct / 100) * price);
      if (defects < 0.005 * q && c.bonus > 0) bonus = lakh(q, c.bonus);
    }
    costs.penaltiesRecovered += penalty;
    costs.bonuses += bonus;
    if (opts.expedite) costs.expedite += lakh(q, EXPEDITE_COST);
    rec.deliveries.push({ supplierId: id, allocated: q, delivered: onTime, onTime: goodUnits, defects, escaped, effort, late, price, penalty, bonus });
  }
  // shortfall cover: stock → spot → disruption
  let short = Math.max(0, D - goodOnTime);
  const fromStock = Math.min(short, s.inventory);
  s.inventory -= fromStock;
  short -= fromStock;
  rec.fromStock = fromStock;
  let spot = 0;
  if (s.spotCover && short > 0) {
    spot = Math.min(short, s.disruption?.kind === 'shortage' && m === 10 ? SPOT_CAP / 2 : SPOT_CAP);
    costs.spot += lakh(spot, s.config.spotPrice);
    short -= spot;
  }
  rec.spot = spot;
  rec.shortage = short;
  costs.disruption += lakh(short, s.config.disruptionCostPerUnit);
  // surplus good units go to stock
  const surplus = Math.max(0, goodOnTime - D);
  s.inventory += surplus;
  // top up safety stock from contracted suppliers' spare capacity (assumed good, on-time units)
  let need = Math.max(0, s.safetyStock - s.inventory);
  for (const c of s.contracts) {
    if (need <= 1e-9) break;
    const used = alloc[c.supplierId] ?? 0;
    const spare = Math.max(0, availableCapacity(s, c.supplierId, m) - used);
    const buy = Math.min(spare, need);
    if (buy > 0) {
      costs.purchase += lakh(buy, quotedPrice(s, c.supplierId));
      s.inventory += buy;
      need -= buy;
      rec.notes.push(`Bought ${buy.toFixed(1)}k extra units from ${sup(s, c.supplierId).name} to build safety stock.`);
    }
  }
  costs.holding += lakh(s.inventory, HOLDING);
  rec.otif = D > 0 ? Math.min(1, goodOnTime / D) : 1;
  rec.fulfilment = D > 0 ? Math.min(1, (D - short) / D) : 1;
  return rec;
}

function addCosts(a: SCCosts, b: SCCosts) {
  (Object.keys(a) as (keyof SCCosts)[]).forEach((k) => (a[k] += b[k]));
}

export function applySCDecision(prev: SCState, d: SCDecision): SCState {
  const err = validateSC(prev, d);
  if (err) throw new Error(err);
  const s = scClone(prev);
  const m = s.month;
  const stage = scStageOf(m);
  let rec: MonthRecord;
  let summary = '';
  if (m === 1) {
    s.shortlist = d.shortlist!.slice();
    summary = `Shortlisted ${s.shortlist.map((id) => sup(s, id).name).join(', ')}`;
    addLog(s, summary + '.');
    rec = simulateMonth(s, {}, { legacyAll: true });
  } else if (m === 2) {
    const a = runAuction(s, d.auction!.format, d.auction!.reserve);
    if (d.auction!.award !== 'lowest' && a.bids.find((b) => b.supplierId === d.auction!.award && b.bid !== null)) {
      a.awardedTo = d.auction!.award;
      a.awardPrice = a.format === 'first' ? (a.bids.find((b) => b.supplierId === d.auction!.award)!.bid as number) : a.price;
    }
    s.auction = a;
    summary = `${a.format === 'first' ? 'First-price' : 'Second-price (Vickrey)'} reverse auction, reserve ₹${a.reserve}; awarded to ${a.awardedTo ? sup(s, a.awardedTo).name : 'nobody'}${a.awardPrice ? ` at ₹${a.awardPrice}` : ''}`;
    addLog(s, summary + '.', a.awardedTo ? 'good' : 'bad');
    rec = simulateMonth(s, {}, { legacyAll: true });
  } else if (m === 3) {
    const acts = d.screening ?? {};
    const lines: string[] = [];
    for (const [id, list] of Object.entries(acts)) {
      const sp = sup(s, id);
      for (const a of list) {
        const info = SCREEN_INFO[a];
        s.costs.verification += info.cost(s.config);
        const u = s.scenario.screenDraws[id][a];
        if (info.kind === 'financial') {
          const pass = u < (sp.financial === 'strong' ? info.likR : info.likU);
          const st = bayesUpdate([sp.finBelief, 1 - sp.finBelief], pass ? [info.likR, info.likU] : [1 - info.likR, 1 - info.likU]);
          sp.finBelief = st.posterior[0];
          lines.push(`${sp.name}: financial report ${pass ? 'HEALTHY' : 'STRESSED'}`);
          continue;
        }
        if (a === 'certVerify' && !sp.hasCert) {
          lines.push(`${sp.name}: no certificate to verify`);
          continue;
        }
        const pass = u < (sp.type === 'reliable' ? info.likR : info.likU);
        const lik = pass ? [info.likR, info.likU] : [1 - info.likR, 1 - info.likU];
        const st = bayesUpdate([sp.belief, 1 - sp.belief], lik);
        sp.beliefHistory.push({ label: `${info.label}: ${pass ? (a === 'warranty' ? 'accepted' : 'PASS') : a === 'warranty' ? 'refused' : 'FAIL'}`, prior: sp.belief, posterior: st.posterior[0], likR: lik[0], likU: lik[1] });
        sp.belief = st.posterior[0];
        if (a === 'warranty' && pass) (sp as Supplier & { warrantyAccepted?: boolean }).warrantyAccepted = true;
        lines.push(`${sp.name}: ${info.label.toLowerCase()} ${pass ? 'passed' : 'failed'}`);
      }
    }
    summary = lines.length ? lines.join('; ') : 'No verification performed';
    addLog(s, `Screening results — ${summary}.`);
    rec = simulateMonth(s, {}, { legacyAll: true });
  } else if (m === 4) {
    const no = s.negotiationOutcome;
    summary = no ? `Negotiation with ${sup(s, no.supplierId).name}: ${no.status}${no.price ? ` at ₹${no.price}` : ''}` : 'No negotiation';
    rec = simulateMonth(s, {}, { legacyAll: true });
  } else if (m === 5) {
    const c = d.contract!;
    const a = s.auction;
    const created: string[] = [];
    const tryContract = (id: string, price: number, role: 'primary' | 'secondary') => {
      const sp = sup(s, id);
      const warranty = c.useWarranty && !!(sp as Supplier & { warrantyAccepted?: boolean }).warrantyAccepted;
      // participation constraint: expected per-unit margin under the contract (with its best effort) must be ≥ 0
      const ea = effortAnalysis(s, sp, { ...c, price });
      const best = Math.max(ea.table[0].netPerUnit + ea.relationshipValue, ea.table[1].netPerUnit);
      const margin = price - sp.cost + best;
      if (margin < 0) {
        addLog(s, `${sp.name} refused the contract: its expected margin under your penalties would be negative (participation constraint).`, 'bad');
        return;
      }
      s.contracts.push({ supplierId: id, price, role, qualityPenalty: c.qualityPenalty, latePenaltyPct: c.latePenaltyPct, bonus: c.bonus, duration: c.duration, minVolume: Math.min(sp.capacity * 0.5, s.config.demand * (role === 'primary' ? 0.4 : 0.2)), warranty, startMonth: 5 });
      created.push(`${sp.name} (${role}, ₹${price})`);
    };
    // Primary award is confirmed after due diligence: provisional winner by default, or any bidder at its own bid
    const no = s.negotiationOutcome;
    const primaryId = c.primaryId && a?.bids.some((b) => b.supplierId === c.primaryId && b.bid !== null) ? c.primaryId : a?.awardedTo ?? null;
    if (a && primaryId) {
      const price = primaryId === a.awardedTo ? (a.awardPrice as number) : (a.bids.find((b) => b.supplierId === primaryId)!.bid as number);
      if (no && no.status === 'agreed' && no.price && no.supplierId === primaryId) tryContract(primaryId, Math.min(price, no.price), 'primary');
      else tryContract(primaryId, price, 'primary');
      if (primaryId !== a.awardedTo) addLog(s, `You overrode the provisional auction winner and awarded the primary contract to ${sup(s, primaryId).name} at its own bid.`, 'info');
    }
    if (no && no.status === 'agreed' && no.price && no.supplierId !== primaryId) tryContract(no.supplierId, no.price, s.contracts.length ? 'secondary' : 'primary');
    summary = `Contract terms: quality penalty ₹${c.qualityPenalty}/defect, late penalty ${c.latePenaltyPct}%, bonus ₹${c.bonus}/unit, ${c.duration}-month commitment. Signed: ${created.join(', ') || 'none'}`;
    addLog(s, summary + '.', created.length ? 'good' : 'bad');
    const alloc = d.allocation ?? defaultAllocation(s);
    s.allocation = alloc;
    rec = simulateMonth(s, alloc, {});
  } else {
    // months 6–12
    if (d.safetyStock !== undefined) s.safetyStock = clamp(d.safetyStock, 0, 6);
    if (d.spotCover !== undefined) s.spotCover = d.spotCover;
    const prim = s.contracts.find((c) => c.role === 'primary');
    const notes: string[] = [];
    if (m >= 7 && m <= 9 && prim && d.relation) {
      const sp = sup(s, prim.supplierId);
      // hold-up response
      if (sp.holdupPending) {
        if (d.holdupResponse === 'accept') {
          sp.priceAdj += Math.round(0.06 * prim.price);
          sp.health += 3;
          notes.push(`You accepted ${sp.name}'s price increase.`);
        } else {
          sp.health -= 10;
          notes.push(`You rejected ${sp.name}'s price increase.`);
        }
        sp.holdupPending = false;
      }
      sp.lastAction = d.relation;
      if (d.relation === 'squeeze') {
        sp.priceAdj -= Math.round(0.04 * prim.price);
        sp.squeezedCount++;
        sp.health -= 15;
        sp.grimTriggered = true;
        sp.adaptiveBeta[0] += 1;
      } else {
        sp.adaptiveBeta[1] += 1;
      }
      if (d.relation === 'reward') {
        s.costs.bonuses += 5;
        sp.health += 10;
      }
      if (d.relation === 'develop') {
        s.costs.development += 8;
        sp.developed = true;
        sp.health += 8;
      }
      if (d.relation === 'honour') sp.health += 5;
      if (d.relation === 'penalize') sp.health -= 5;
      sp.health = clamp(sp.health, 0, 100);
      notes.push(`Relationship action with ${sp.name}: ${d.relation}.`);
      // opportunist hold-up when the buyer depends heavily on it
      const share = (d.allocation?.[sp.id] ?? s.allocation[sp.id] ?? 0) / Math.max(1e-9, demandAt(s, m));
      if (sp.personality === 'opportunist' && share > 0.65 && m < 9) {
        sp.holdupPending = true;
        notes.push(`${sp.name} now supplies ${(share * 100).toFixed(0)}% of your volume and demands a 6% price increase next month (hold-up).`);
      }
    }
    let expedite = false;
    if (m === 10) {
      const resp = d.disruption ?? 'none';
      s.disruption = { kind: s.scenario.event, response: resp };
      if (resp === 'expedite') expedite = true;
      if (resp === 'stock') s.inventory += 0; // relies on stock built earlier
    }
    if (m === 11 && d.matching) {
      const ms = s.matching ?? buildMatching(s);
      const ev = evaluateMatching(ms, d.matching.method, d.matching.manual);
      const yourRank = ev.ranks[0];
      let saving = 0;
      const pairBlocking = ev.blocking.filter(([p]) => p === 0);
      const partnerLost = ev.blocking.some(([, sIdx]) => sIdx === ev.match[0]);
      const effRank = partnerLost ? null : yourRank;
      if (effRank !== null && effRank !== undefined) saving = (4 - effRank) * 6; // ₹ lakh logistics saving over two months
      s.matching = { ...ms, chosen: { method: d.matching.method, match: ev.match, blocking: ev.blocking, yourRank: effRank, saving } };
      s.costs.purchase -= saving;
      notes.push(ev.blocking.length ? `Unstable matching: ${ev.blocking.length} blocking pair(s).${partnerLost ? ' Your regional partner defected to a plant it prefers!' : ''}` : 'Stable matching achieved — no blocking pairs.');
      void pairBlocking;
    }
    if (m === 12 && d.coop) {
      const cs = s.coop ?? buildCoop(s);
      const my = clamp(d.coop.myShare, 0, cs.game.v[7]);
      const rem = cs.game.v[7] - my;
      const w1 = Math.max(0.01, cs.shapley[1]);
      const w2 = Math.max(0.01, cs.shapley[2]);
      const proposal = [my, (rem * w1) / (w1 + w2), (rem * w2) / (w1 + w2)];
      const chk = checkCore(cs.game, proposal);
      const blockWithout = chk.blocking.filter((b) => !(b.mask & 1));
      const health = (sup(s, cs.ids[0]).health + sup(s, cs.ids[1]).health) / 2;
      const fairTol = 0.05 + 0.25 * (health / 100);
      const tooGreedy = proposal[0] > cs.shapley[0] * (1 + fairTol);
      let accepted = true;
      let reason = 'Accepted — the split is stable and acceptable to both suppliers.';
      if (blockWithout.length) {
        accepted = false;
        reason = 'Rejected — the two suppliers can save more by partnering without you (blocking coalition).';
      } else if (tooGreedy) {
        accepted = false;
        reason = `Rejected — your suppliers felt the split was unfair given the relationship (health ${health.toFixed(0)}/100).`;
      }
      const realised = accepted ? proposal[0] : cs.game.v[1];
      s.coop = { ...cs, proposal, accepted, reason };
      s.costs.purchase -= realised;
      notes.push(`Savings partnership: ${reason} Your annual saving ₹${realised.toFixed(1)} lakh.`);
    }
    // Disruption mechanics at M10 (announced at start of month 10 via announceSCDisruption)
    const alloc = d.allocation ?? defaultAllocation(s);
    s.allocation = alloc;
    rec = simulateMonth(s, alloc, { expedite });
    rec.notes.push(...notes);
    notes.forEach((t) => addLog(s, t, t.includes('Rejected') || t.includes('Unstable') || t.includes('hold-up') ? 'bad' : 'info'));
    summary = [d.relation ? `Relationship: ${d.relation}` : '', d.disruption ? `Disruption response: ${d.disruption}` : '', d.matching ? `Matching: ${d.matching.method}` : '', d.coop ? `Savings share asked: ₹${d.coop.myShare.toFixed(1)} lakh` : '', `Allocation: ${Object.entries(alloc).filter(([, q]) => q > 0).map(([id, q]) => `${sup(s, id).name.split(' ')[0]} ${q.toFixed(1)}k`).join(', ')}`].filter(Boolean).join(' · ');
  }
  addCosts(s.costs, rec.costs);
  s.months.push(rec);
  s.decisions.push({ m, stage: stage.title, summary });
  if (m >= 5) addLog(s, `Month ${m}: fulfilment ${(rec.fulfilment * 100).toFixed(0)}%, OTIF ${(rec.otif * 100).toFixed(0)}%, month cost ₹${totalCost(rec.costs).toFixed(1)} lakh.`, rec.fulfilment >= 0.97 ? 'good' : 'bad');
  s.month = m + 1;
  if (s.month === 4 && !s.negotiation) {
    /* negotiation opened by the player in M4 */
  }
  if (s.month === 10) announceSCDisruption(s);
  if (s.month === 11) s.matching = buildMatching(s);
  if (s.month === 12) s.coop = buildCoop(s);
  if (s.month > TOTAL_MONTHS) {
    s.finished = true;
    addLog(s, 'The procurement year is complete. Your performance report is ready.');
  }
  return s;
}

export const SC_DISRUPTION_INFO: Record<DisruptionKind, { title: string; text: string }> = {
  shortage: { title: 'Aluminium shortage', text: 'A smelter outage cuts every supplier\'s output by 40% this month; spot availability halves.' },
  breakdown: { title: 'Supplier breakdown', text: 'A supplier\'s furnace fails — it cannot ship for two months.' },
  transport: { title: 'Transport strike', text: 'A truckers\' strike raises every supplier\'s late-delivery probability by 30 points this month.' },
  demandSpike: { title: 'Demand spike', text: 'A large export order lifts your demand by 30% for months 10–11.' },
  costEscalation: { title: 'Cost escalation', text: 'Energy prices surge; suppliers without long contracts raise prices by 8%.' },
};
export function announceSCDisruption(s: SCState) {
  const kind = s.scenario.event;
  s.disruption = { kind, response: 'pending' };
  addLog(s, `DISRUPTION — ${SC_DISRUPTION_INFO[kind].title}: ${SC_DISRUPTION_INFO[kind].text}`, 'event');
  if (kind === 'breakdown') {
    const t = sup(s, s.scenario.breakdownTarget);
    t.brokenUntil = 11;
    addLog(s, `${t.name} is the affected supplier.`, 'event');
  }
  if (kind === 'costEscalation') {
    for (const sp of s.suppliers) {
      const c = contractOf(s, sp.id);
      if (!c || c.duration < 6) sp.priceAdj += Math.round(0.08 * quotedPrice(s, sp.id));
    }
  }
}

/* ---------------------------- Metrics & scoring ---------------------------- */
export interface SCMetrics {
  tco: number;
  legacyBaseline: number;
  savingsPct: number;
  fulfilment: number;
  otif: number;
  escapedPpm: number;
  rejectionRate: number;
  concentration: number; // HHI of allocations
  avgHealth: number;
  resilience: number;
}
export function scMetrics(s: SCState): SCMetrics {
  const tco = totalCost(s.costs);
  const totalDemand = s.months.reduce((a, r) => a + r.demand, 0) || 1;
  const legacyBaseline = s.months.reduce((a, r) => a + lakh(r.demand, s.config.legacyPrice), 0);
  const delivered = s.months.flatMap((r) => r.deliveries).reduce((a, d) => a + d.delivered, 0) || 1;
  const defects = s.months.flatMap((r) => r.deliveries).reduce((a, d) => a + d.defects, 0);
  const escaped = s.months.flatMap((r) => r.deliveries).reduce((a, d) => a + d.escaped, 0);
  const active = s.months.filter((r) => r.m >= 5);
  const lastAlloc = Object.values(s.allocation);
  const tot = lastAlloc.reduce((a, b) => a + b, 0) || 1;
  const hhi = lastAlloc.reduce((a, q) => a + (q / tot) ** 2, 0);
  const contracted = s.contracts.map((c) => sup(s, c.supplierId).health);
  const disr = s.months.filter((r) => r.m === 10 || r.m === 11);
  return {
    tco,
    legacyBaseline,
    savingsPct: legacyBaseline > 0 ? (legacyBaseline - tco) / legacyBaseline : 0,
    fulfilment: active.length ? active.reduce((a, r) => a + r.fulfilment * r.demand, 0) / active.reduce((a, r) => a + r.demand, 0) : 1,
    otif: active.length ? active.reduce((a, r) => a + r.otif * r.demand, 0) / active.reduce((a, r) => a + r.demand, 0) : 1,
    escapedPpm: (escaped / delivered) * 1e6,
    rejectionRate: (defects - escaped) / delivered,
    concentration: hhi,
    avgHealth: contracted.length ? mean(contracted) : 50,
    resilience: disr.length ? mean(disr.map((r) => r.fulfilment)) : 1,
  };
  void totalDemand;
}

export function scoreSC(s: SCState, benchmarkTco?: number) {
  const mt = scMetrics(s);
  const bench = benchmarkTco ?? mt.legacyBaseline * 0.9;
  const costScore = clamp(60 + 250 * (bench / Math.max(1, mt.tco) - 1), 0, 100);
  const fulScore = clamp(((mt.fulfilment - 0.8) / 0.2) * 100, 0, 100);
  const qualScore = clamp(100 - mt.escapedPpm / 300, 0, 100);
  const otifScore = clamp(((mt.otif - 0.7) / 0.3) * 100, 0, 100);
  const no = s.negotiationOutcome;
  let negScore = 30;
  let negDetail = 'No negotiated agreement.';
  if (no && no.status === 'agreed' && no.price !== null && no.rb > no.rs) {
    const captured = (no.rb - no.price) / (no.rb - no.rs);
    negScore = clamp(40 + 80 * captured - 3 * Math.max(0, no.rounds - 2), 0, 100);
    negDetail = `You captured ${(captured * 100).toFixed(0)}% of the bargaining surplus (Nash bargaining benchmark: 50%) in ${no.rounds} offer(s).`;
  } else if (no && no.rb <= no.rs) {
    negScore = no.status === 'walked' || no.status === 'failed' ? 80 : 40;
    negDetail = 'There was no ZOPA (the supplier\'s walk-away price exceeded yours) — walking away was correct.';
  }
  const resScore = clamp(((mt.resilience - 0.6) / 0.4) * 100, 0, 100);
  const relScore = clamp(mt.avgHealth, 0, 100);
  const components = [
    { id: 'cost', label: 'Total cost efficiency', weight: 0.3, score: costScore, detail: `Total procurement cost ₹${mt.tco.toFixed(0)} lakh vs. benchmark ₹${bench.toFixed(0)} lakh${benchmarkTco !== undefined ? ' (theory-guided strategy, same scenario)' : ''}. Legacy-only baseline: ₹${mt.legacyBaseline.toFixed(0)} lakh. Score = 60 + 250 × (benchmark ÷ your cost − 1).` },
    { id: 'fulfil', label: 'Demand fulfilment', weight: 0.2, score: fulScore, detail: `${(mt.fulfilment * 100).toFixed(1)}% of demand available to production (months 5–12). 80% → 0, 100% → 100.` },
    { id: 'quality', label: 'Quality performance', weight: 0.15, score: qualScore, detail: `${mt.escapedPpm.toFixed(0)} escaped defects per million units. Score = 100 − ppm ÷ 300.` },
    { id: 'delivery', label: 'Delivery (OTIF)', weight: 0.1, score: otifScore, detail: `On-time-in-full ${(mt.otif * 100).toFixed(1)}%. 70% → 0, 100% → 100.` },
    { id: 'negotiation', label: 'Negotiation effectiveness', weight: 0.1, score: negScore, detail: negDetail },
    { id: 'resilience', label: 'Resilience', weight: 0.1, score: resScore, detail: `Fulfilment during the disruption months: ${(mt.resilience * 100).toFixed(0)}%. 60% → 0, 100% → 100.` },
    { id: 'relationship', label: 'Supplier relationship health', weight: 0.05, score: relScore, detail: `Average relationship health of contracted suppliers: ${mt.avgHealth.toFixed(0)}/100.` },
  ];
  const total = components.reduce((a, c) => a + c.weight * c.score, 0);
  return { total, components, metrics: mt, benchmark: bench };
}
export { contractSuppliers };
