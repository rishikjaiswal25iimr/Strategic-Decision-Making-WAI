/**
 * EV WARS – headless game engine (pure functions, serialisable state).
 * All monetary values in ₹ crore; prices and unit costs in ₹ lakh per car;
 * quantities and capacities in hundreds of cars per quarter (so ₹ lakh × hundred cars = ₹ crore).
 * All companies and figures are fictional and synthetic.
 */
import { RNG, deriveSeed } from '../../engines/rng';
import { cournotEquilibrium, price as invPrice, logitEquilibrium, logitSales, logitBestResponse, type LogitParams } from '../../engines/competition';
import { backwardInduction, type GameNode } from '../../engines/sequential';
import { bayesUpdate } from '../../engines/bayesian';
import { pureNash, dominance, type MatrixGame } from '../../engines/normalForm';
import { gameFromLetters, shapley, checkCore, type TUGame } from '../../engines/cooperative';
import { argmaxGolden, clamp, mean } from '../../engines/stats';
import type { Difficulty } from '../../types/common';

export type ProfileId = 'established' | 'startup' | 'premium' | 'lowcost';
export type Personality = 'rational' | 'aggressive' | 'riskAverse' | 'tft' | 'grim' | 'adaptive' | 'random' | 'behavioural';
export type EntryChoice = 'large' | 'pilot' | 'delay';
export type CapacityChoice = 'aggressive' | 'moderate' | 'flexible' | 'limited' | 'none';
export type DisruptionKind = 'battery' | 'slump' | 'entrant' | 'breakthrough' | 'subsidy';
export type DisruptionResponse = 'none' | 'mitigate' | 'downsize' | 'marketing';

export interface ProfileDef {
  id: ProfileId;
  label: string;
  blurb: string;
  strengths: string;
  weaknesses: string;
  cash: number;
  baseCapacity: number;
  mc: number;
  quality: number;
  brand: number;
}
export const PROFILES: ProfileDef[] = [
  { id: 'established', label: 'Established Automaker', blurb: 'A legacy car company converting plants to EVs.', strengths: 'Deep pockets, trusted brand, existing plants.', weaknesses: 'Average technology, higher unit cost than a lean startup.', cash: 1100, baseCapacity: 38, mc: 11.2, quality: 0.45, brand: 1.0 },
  { id: 'startup', label: 'Aggressive EV Startup', blurb: 'A venture-funded EV-native challenger.', strengths: 'Strong battery tech, lean cost base.', weaknesses: 'Thin cash buffer, unknown brand, small plant.', cash: 760, baseCapacity: 28, mc: 10.6, quality: 0.85, brand: 0.35 },
  { id: 'premium', label: 'Premium Technology Brand', blurb: 'A design-and-software-led premium marque.', strengths: 'Best quality and strong brand allow higher prices.', weaknesses: 'Highest unit cost, small volumes.', cash: 950, baseCapacity: 26, mc: 12.8, quality: 1.25, brand: 0.85 },
  { id: 'lowcost', label: 'Low-Cost Mass Manufacturer', blurb: 'A frugal-engineering volume player.', strengths: 'Lowest unit cost, large capacity.', weaknesses: 'Basic product, weak brand appeal.', cash: 880, baseCapacity: 44, mc: 9.7, quality: 0.15, brand: 0.45 },
];

export interface EVConfig {
  seed: number;
  difficulty: Difficulty;
  profile: ProfileId;
  companyName: string;
  nRivals: 2 | 3;
  a0: number; // Cournot demand intercept (₹ lakh)
  b: number; // demand slope (₹ lakh per hundred cars)
  growth: number; // market growth per quarter
  demandVol: number; // sd of demand shock (fraction)
  lambda: number; // logit price sensitivity (per ₹ lakh)
  marketSize0: number; // logit potential market at Q5 (hundred cars)
  capexPerUnit: number; // ₹ crore per hundred-car capacity
  rivalPersonalities: Personality[] | 'auto';
}
export const DEFAULT_EV_CONFIG: EVConfig = {
  seed: 2026,
  difficulty: 'intermediate',
  profile: 'established',
  companyName: 'Your Motors',
  nRivals: 3,
  a0: 32,
  b: 0.1,
  growth: 0.04,
  demandVol: 0.05,
  lambda: 0.35,
  marketSize0: 150,
  capexPerUnit: 6,
  rivalPersonalities: 'auto',
};

export interface Learner {
  ewmaQ: number | null;
  typePosterior: number[]; // over [disciplined, reciprocator, aggressor]
  predictions: { q: number; predicted: string; actual: string; correct: boolean }[];
  posteriorHistory: { q: number; post: number[] }[];
}
export interface EVFirm {
  id: string;
  name: string;
  short: string;
  isHuman: boolean;
  profile: ProfileId | 'incumbent' | 'challenger' | 'entrant';
  personality: Personality;
  costType: 'low' | 'high' | 'na';
  baseMc: number;
  mcShock: number;
  cash: number;
  capacity: number;
  capexSpent: number;
  outsourceCap: number;
  outsourcePremium: number;
  outsourceFee: number;
  quality: number;
  brand: number;
  alphaBonus: number;
  entered: boolean;
  rd: 'none' | 'pending' | 'success' | 'failed';
  partner: boolean;
  reputationValue: number; // hidden: value the incumbent places on a tough reputation
  endgameAware: boolean;
  learner: Learner;
  defected: boolean; // for grim trigger memory
}

export interface FirmQuarter {
  id: string;
  quantity: number;
  price: number;
  sales: number;
  demand: number;
  revenue: number;
  variableCost: number;
  fixedCost: number;
  profit: number;
  share: number;
  cash: number;
  capacity: number;
  mc: number;
  intended?: { low: number; high: number }; // Volt's policy output under each cost type (for Bayesian signal)
}
export interface QuarterRecord {
  q: number;
  phase: 'cournot' | 'bertrand';
  demandParam: number; // realised a (Cournot) or M (Bertrand)
  expectedDemandParam: number;
  marketPrice: number;
  firms: FirmQuarter[];
  playerNashProfit: number;
  playerNashAction: number;
  playerBRProfit: number;
  playerBRAction: number;
  playerSoftRef?: number; // price-discipline reference (Bertrand)
  aiStance?: Record<string, 'soft' | 'nash' | 'war' | 'other'>;
  playerCooperated?: boolean;
  notes: string[];
}

export interface EVDecision {
  entry?: EntryChoice;
  capacity?: CapacityChoice;
  quantity?: number;
  rd?: 'invest' | 'hold';
  buyResearch?: boolean;
  beliefLowCost?: number;
  price?: number;
  partnership?: { mode: 'grand' | 'pairA' | 'pairB' | 'alone'; myShare: number };
  disruption?: DisruptionResponse;
}

export interface DecisionLog {
  q: number;
  stage: string;
  summary: string;
  decision: EVDecision;
}

export interface EVState {
  version: number;
  config: EVConfig;
  quarter: number; // 1..10; 11 = finished
  firms: EVFirm[];
  history: QuarterRecord[];
  decisions: DecisionLog[];
  log: { q: number; text: string; kind: 'info' | 'good' | 'bad' | 'event' }[];
  scenario: {
    demandShocks: number[]; // index by quarter
    rdDraws: Record<string, number>;
    researchDraw: number;
    event: DisruptionKind;
    irrationalDraw: number;
  };
  entry?: { choice: EntryChoice; response: 'accommodate' | 'fight'; spne: string; rational: boolean };
  rdGame?: { player: 'invest' | 'hold'; rival: 'invest' | 'hold'; rivalId: string; matrix: MatrixGame };
  bayes?: { prior: number; posterior: number; playerEstimate: number; boughtResearch: boolean; report?: 'low' | 'high'; trueType: 'low' | 'high' };
  partnership?: { game: TUGame; members: number[]; labels: string[]; allocation: number[]; accepted: boolean; mode: string; shapley: number[]; reason: string };
  disruption?: { kind: DisruptionKind; response: DisruptionResponse | 'pending' };
  finished: boolean;
}

export const EV_VERSION = 3;
export const TOTAL_QUARTERS = 10;
const OVERHEAD = 12;
const MAINT = 0.8;
const ALPHA0 = 5.0;
const RD_COST = 90;
const RD_QUALITY = 0.25;
const RD_MC = 0.35;
const RD_P = 0.75;
const RESEARCH_COST = 15;
const MITIGATE_COST = 30;
const MARKETING_COST = 25;
const DEBT_RATE = 0.03;
const EXEC_NOISE = 0.06;

export interface StageDef {
  q: number;
  id: string;
  title: string;
  phase: 'cournot' | 'bertrand';
  summary: string;
  concepts: string[];
  sessions: string;
}
export const STAGES: StageDef[] = [
  { q: 1, id: 'entry', title: 'Market Entry', phase: 'cournot', summary: 'Decide how to enter the EV market. The incumbent has threatened a price war.', concepts: ['Extensive form', 'Backward induction', 'Entry deterrence', 'Credible threats', 'First-mover advantage'], sessions: 'Sessions 8–11' },
  { q: 2, id: 'capacity', title: 'Capacity Commitment', phase: 'cournot', summary: 'Commit to manufacturing capacity — irreversible, but it shapes rivals\' expectations.', concepts: ['Strategic commitment', 'Capacity preemption', 'Irreversibility'], sessions: 'Sessions 10–11, 13' },
  { q: 3, id: 'cournot', title: 'Production Battle', phase: 'cournot', summary: 'Rivals choose output simultaneously. Total output sets the market price.', concepts: ['Cournot competition', 'Best response', 'Nash equilibrium'], sessions: 'Sessions 4–5' },
  { q: 4, id: 'rd', title: 'Innovation Dilemma', phase: 'cournot', summary: 'Invest in next-generation battery R&D? Your rival faces the same choice.', concepts: ['Normal form', 'Dominant strategies', 'Prisoner\'s Dilemma', 'Nash equilibrium'], sessions: 'Sessions 3–4, 7' },
  { q: 5, id: 'intel', title: 'Competitor Intelligence', phase: 'bertrand', summary: 'The market shifts to price competition. Is VoltRide a low-cost or high-cost producer?', concepts: ['Incomplete information', 'Bayesian updating', 'Signals', 'Differentiated Bertrand'], sessions: 'Sessions 2, 5, 14' },
  { q: 6, id: 'pricing1', title: 'Price Competition I', phase: 'bertrand', summary: 'Set your price. Rivals remember how you priced last quarter.', concepts: ['Repeated games', 'Tit-for-Tat', 'Grim Trigger', 'Bertrand vs Cournot'], sessions: 'Sessions 5, 12' },
  { q: 7, id: 'pricing2', title: 'Price Competition II', phase: 'bertrand', summary: 'Your R&D outcome is in. Keep discipline or start a price war?', concepts: ['Repeated games', 'Reputation', 'Discount factor'], sessions: 'Session 12' },
  { q: 8, id: 'partnership', title: 'Charging Alliance', phase: 'bertrand', summary: 'Rivals propose a shared fast-charging network. Negotiate your share of the joint value.', concepts: ['Coalitions', 'Shapley value', 'The Core', 'Bargaining'], sessions: 'Sessions 15–17, 19' },
  { q: 9, id: 'disruption', title: 'Market Disruption', phase: 'bertrand', summary: 'A shock hits the industry. Respond with the resources and commitments you have.', concepts: ['Uncertainty', 'Commitment vs flexibility', 'Strategic response'], sessions: 'Sessions 10–11, 20' },
  { q: 10, id: 'endgame', title: 'The Final Quarter', phase: 'bertrand', summary: 'The last quarter of the game. Does cooperation survive a known end?', concepts: ['Finite horizon', 'Backward induction paradox', 'End-game effects'], sessions: 'Session 12' },
];
export const stageOf = (q: number) => STAGES[Math.min(STAGES.length, Math.max(1, q)) - 1];

/* --------------------------------------------------------------------------
 * Creation
 * ------------------------------------------------------------------------ */
function autoPersonalities(d: Difficulty): Personality[] {
  switch (d) {
    case 'beginner':
      return ['rational', 'riskAverse', 'rational'];
    case 'intermediate':
      return ['rational', 'tft', 'aggressive'];
    case 'advanced':
      return ['aggressive', 'grim', 'adaptive'];
    case 'expert':
      return ['adaptive', 'adaptive', 'aggressive'];
  }
}
const emptyLearner = (): Learner => ({ ewmaQ: null, typePosterior: [1 / 3, 1 / 3, 1 / 3], predictions: [], posteriorHistory: [] });

export function createEVGame(cfgIn: Partial<EVConfig> = {}): EVState {
  const config: EVConfig = { ...DEFAULT_EV_CONFIG, ...cfgIn };
  const srng = new RNG(deriveSeed(config.seed, 'ev-scenario'));
  const prof = PROFILES.find((p) => p.id === config.profile) ?? PROFILES[0];
  const pers = config.rivalPersonalities === 'auto' ? autoPersonalities(config.difficulty) : config.rivalPersonalities;
  const voltLow = srng.bernoulli(0.5);
  const incumbentTough = srng.bernoulli(config.difficulty === 'beginner' ? 0.3 : 0.55);
  const aware = config.difficulty === 'advanced' || config.difficulty === 'expert';
  const base = (o: Partial<EVFirm>): EVFirm => ({
    id: 'x',
    name: 'x',
    short: 'X',
    isHuman: false,
    profile: 'challenger',
    personality: 'rational',
    costType: 'na',
    baseMc: 11,
    mcShock: 0,
    cash: 900,
    capacity: 30,
    capexSpent: 0,
    outsourceCap: 5,
    outsourcePremium: 4,
    outsourceFee: 0,
    quality: 0.5,
    brand: 0.6,
    alphaBonus: 0,
    entered: true,
    rd: 'none',
    partner: false,
    reputationValue: 0,
    endgameAware: aware,
    learner: emptyLearner(),
    defected: false,
    ...o,
  });
  const firms: EVFirm[] = [
    base({ id: 'you', name: config.companyName || 'Your Motors', short: 'YOU', isHuman: true, profile: prof.id, personality: 'rational', cash: prof.cash, capacity: 0, baseMc: prof.mc, quality: prof.quality, brand: prof.brand, entered: false, endgameAware: false }),
    base({ id: 'vahan', name: 'Vahan Motors', short: 'VAH', profile: 'incumbent', personality: pers[0], cash: 1400, capacity: 80, baseMc: 10.6, quality: 0.5, brand: 1.1, reputationValue: incumbentTough ? 70 : 0 }),
    base({ id: 'volt', name: 'VoltRide', short: 'VLT', profile: 'challenger', personality: pers[1], cash: 800, capacity: 32, baseMc: voltLow ? 9.9 : 12.3, costType: voltLow ? 'low' : 'high', quality: 0.75, brand: 0.45 }),
  ];
  if (config.nRivals === 3) firms.push(base({ id: 'zenith', name: 'Zenith Mobility', short: 'ZEN', profile: 'challenger', personality: pers[2] ?? 'rational', cash: 1000, capacity: 28, baseMc: 12.4, quality: 1.15, brand: 0.9 }));
  const demandShocks = [0, ...Array.from({ length: TOTAL_QUARTERS + 1 }, () => srng.normal(0, 1))];
  const rdDraws: Record<string, number> = {};
  for (const f of firms) rdDraws[f.id] = srng.next();
  rdDraws['dragon'] = srng.next();
  const events: DisruptionKind[] = ['battery', 'slump', 'entrant', 'breakthrough', 'subsidy'];
  const state: EVState = {
    version: EV_VERSION,
    config,
    quarter: 1,
    firms,
    history: [],
    decisions: [],
    log: [{ q: 1, text: `Welcome, CEO of ${firms[0].name}. The Indian EV market is opening up. Vahan Motors, the incumbent, has publicly warned that it will "flood the market" if anyone enters.`, kind: 'info' }],
    scenario: { demandShocks, rdDraws, researchDraw: srng.next(), event: srng.pick(events), irrationalDraw: srng.next() },
    finished: false,
  };
  return state;
}

/* --------------------------------------------------------------------------
 * Model helpers
 * ------------------------------------------------------------------------ */
export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
export function effectiveMc(f: EVFirm): number {
  const scale = Math.min(0.8, 0.012 * Math.max(0, f.capacity - 30));
  return f.baseMc - scale + f.mcShock;
}
export function expectedA(s: EVState, q: number): number {
  return s.config.a0 * (1 + s.config.growth) ** (q - 1);
}
export function realisedA(s: EVState, q: number): number {
  return expectedA(s, q) * (1 + s.config.demandVol * s.scenario.demandShocks[q]);
}
function slumpFactor(s: EVState, q: number): number {
  return s.disruption?.kind === 'slump' && q >= 9 ? 0.82 : 1;
}
export function expectedM(s: EVState, q: number): number {
  return s.config.marketSize0 * (1 + s.config.growth) ** (q - 5) * slumpFactor(s, q);
}
export function realisedM(s: EVState, q: number): number {
  return expectedM(s, q) * (1 + s.config.demandVol * s.scenario.demandShocks[q]);
}
function lambdaAt(s: EVState, q: number): number {
  return s.config.lambda * (s.disruption?.kind === 'subsidy' && q >= 9 ? 1.15 : 1);
}
export function alphaOf(f: EVFirm): number {
  return ALPHA0 + 1.2 * f.quality + 0.8 * f.brand + f.alphaBonus;
}
export const activeFirms = (s: EVState) => s.firms.filter((f) => f.entered);
const maxOutput = (f: EVFirm) => f.capacity + f.outsourceCap;

/** Profit in a Cournot quarter (with outsourcing above capacity at a premium). */
function cournotFirmResult(f: EVFirm, q: number, P: number) {
  const mc = effectiveMc(f);
  const inHouse = Math.min(q, f.capacity);
  const out = Math.max(0, q - f.capacity);
  const variableCost = mc * inHouse + (mc + f.outsourcePremium) * out;
  const fixedCost = f.entered || q > 0 ? MAINT * f.capacity + OVERHEAD + f.outsourceFee : MAINT * f.capacity;
  const revenue = P * q;
  return { revenue, variableCost, fixedCost, profit: revenue - variableCost - fixedCost };
}
function bertrandFirmResult(f: EVFirm, price: number, demand: number) {
  const sales = Math.min(demand, maxOutput(f));
  const mc = effectiveMc(f);
  const inHouse = Math.min(sales, f.capacity);
  const out = Math.max(0, sales - f.capacity);
  const variableCost = mc * inHouse + (mc + f.outsourcePremium) * out;
  const fixedCost = MAINT * f.capacity + (f.entered ? OVERHEAD : 0) + f.outsourceFee;
  const revenue = price * sales;
  return { sales, revenue, variableCost, fixedCost, profit: revenue - variableCost - fixedCost };
}

/** Best-response quantity of firm i to rivals' total Q−i (numerical, handles outsourcing premium). */
export function bestQuantity(f: EVFirm, a: number, b: number, Qminus: number): number {
  return argmaxGolden((q) => cournotFirmResult(f, q, invPrice(a, b, Qminus + q)).profit, 0, Math.max(0.0001, maxOutput(f)));
}
function cournotNash(s: EVState, firms: EVFirm[], a: number): { q: number[]; P: number } {
  const eq = cournotEquilibrium({ a, b: s.config.b, costs: firms.map(effectiveMc), capacities: firms.map((f) => f.capacity) });
  return { q: eq.q, P: eq.P };
}
export function logitParams(s: EVState, firms: EVFirm[], q: number, M?: number): LogitParams {
  return {
    M: M ?? expectedM(s, q),
    lambda: lambdaAt(s, q),
    alphas: firms.map(alphaOf),
    costs: firms.map(effectiveMc),
    capacities: firms.map(maxOutput),
    inHouse: firms.map((f) => f.capacity),
    premiums: firms.map((f) => f.outsourcePremium),
  };
}
/** Price best response with capacity (numerical). */
export function bestPrice(s: EVState, firms: EVFirm[], prices: number[], i: number, q: number, M?: number): number {
  return logitBestResponse(logitParams(s, firms, q, M), prices, i);
}
const nashMemo = new Map<string, ReturnType<typeof logitEquilibrium>>();
export function bertrandNash(s: EVState, firms: EVFirm[], q: number) {
  const lp = logitParams(s, firms, q);
  const key = JSON.stringify(lp);
  const hit = nashMemo.get(key);
  if (hit) return hit;
  const r = logitEquilibrium(lp);
  if (nashMemo.size > 400) nashMemo.clear();
  nashMemo.set(key, r);
  return r;
}

/* --------------------------------------------------------------------------
 * Stage analyses shown to the player
 * ------------------------------------------------------------------------ */
function entryCapacity(prof: ProfileDef, choice: EntryChoice): number {
  return choice === 'large' ? prof.baseCapacity + 20 : choice === 'pilot' ? Math.round(prof.baseCapacity * 0.6) : 0;
}
function entryCost(s: EVState, _prof: ProfileDef, choice: EntryChoice): number {
  // set-up cost + capacity capex (capex beyond base plant)
  if (choice === 'large') return 40 + 20 * s.config.capexPerUnit;
  if (choice === 'pilot') return 30;
  return 0;
}
export interface EntryAnalysis {
  tree: GameNode;
  payoffs: Record<string, [number, number]>;
  assumedReputation: number;
}
/** Builds the entry game tree from the market model (quarters 1–2, forecast demand). */
export function entryAnalysis(s: EVState, reputation: number): EntryAnalysis {
  const prof = PROFILES.find((p) => p.id === s.config.profile)!;
  const inc = s.firms.find((f) => f.id === 'vahan')!;
  const others = s.firms.filter((f) => !f.isHuman && f.id !== 'vahan');
  const compute = (choice: EntryChoice, resp: 'accommodate' | 'fight'): [number, number] => {
    let ent = 0;
    let incP = 0;
    for (const q of [1, 2]) {
      const a = expectedA(s, q);
      const me = clone(s.firms[0]);
      const cap = choice === 'delay' ? (q === 1 ? 0 : Math.round(prof.baseCapacity * 0.8)) : entryCapacity(prof, choice);
      me.capacity = cap;
      me.baseMc = prof.mc - (choice === 'delay' ? 0.4 : 0);
      me.entered = cap > 0;
      const active = [inc, ...others, ...(me.entered ? [me] : [])];
      // Accommodate = Cournot equilibrium. Fight = the incumbent floods the market at full capacity
      // while rivals produce their planned (accommodation) output — a costly price war, not a Stackelberg move.
      let qs = cournotNash(s, active, a).q;
      if (resp === 'fight' && choice !== 'delay') qs = [Math.max(qs[0], inc.capacity), ...qs.slice(1)];
      const P = invPrice(a, s.config.b, qs.reduce((x, y) => x + y, 0));
      incP += cournotFirmResult(inc, qs[0], P).profit;
      if (me.entered) ent += cournotFirmResult(me, qs[qs.length - 1], P).profit;
    }
    const cost = entryCost(s, prof, choice);
    const residual = choice === 'large' ? 0.5 * 20 * s.config.capexPerUnit : 0;
    const delayCost = choice === 'delay' ? 30 : 0;
    return [ent - cost + residual - delayCost, incP + (resp === 'fight' && choice !== 'delay' ? reputation : 0)];
  };
  const payoffs: Record<string, [number, number]> = {
    LA: compute('large', 'accommodate'),
    LF: compute('large', 'fight'),
    PA: compute('pilot', 'accommodate'),
    PF: compute('pilot', 'fight'),
    D: compute('delay', 'accommodate'),
  };
  const tree: GameNode = {
    kind: 'decision',
    id: 'root',
    player: 0,
    label: 'You',
    children: [
      {
        action: 'Large-scale entry',
        node: { kind: 'decision', id: 'incL', player: 1, label: 'Vahan', children: [
          { action: 'Accommodate', node: { kind: 'terminal', id: 'LA', payoffs: payoffs.LA } },
          { action: 'Fight', node: { kind: 'terminal', id: 'LF', payoffs: payoffs.LF } },
        ] },
      },
      {
        action: 'Pilot entry',
        node: { kind: 'decision', id: 'incP', player: 1, label: 'Vahan', children: [
          { action: 'Accommodate', node: { kind: 'terminal', id: 'PA', payoffs: payoffs.PA } },
          { action: 'Fight', node: { kind: 'terminal', id: 'PF', payoffs: payoffs.PF } },
        ] },
      },
      { action: 'Delay entry', node: { kind: 'terminal', id: 'D', payoffs: payoffs.D } },
    ],
  };
  return { tree, payoffs, assumedReputation: reputation };
}

/** R&D investment game between the player and the R&D rival — payoffs from the actual model. */
export function rdRivalId(s: EVState): string {
  return s.firms.some((f) => f.id === 'zenith') ? 'zenith' : 'volt';
}
export function rdMatrix(s: EVState): MatrixGame {
  const rivalId = rdRivalId(s);
  const repQ = 7;
  const quartersOfBenefit = 5;
  const firms = activeFirms(s).length ? activeFirms(s) : s.firms;
  const iMe = firms.findIndex((f) => f.isHuman);
  const iR = firms.findIndex((f) => f.id === rivalId);
  const profitWith = (meSuccess: boolean, rSuccess: boolean) => {
    const fs = clone(firms);
    if (meSuccess) {
      fs[iMe].quality += RD_QUALITY;
      fs[iMe].baseMc -= RD_MC;
    }
    if (rSuccess) {
      fs[iR].quality += RD_QUALITY;
      fs[iR].baseMc -= RD_MC;
    }
    const eq = bertrandNash(s, fs, repQ);
    return [eq.profits[iMe], eq.profits[iR]];
  };
  const cache: Record<string, number[]> = {};
  const pr = (a: boolean, b: boolean) => (cache[`${a}${b}`] ??= profitWith(a, b));
  const base = pr(false, false);
  const exp = (meInv: boolean, rInv: boolean): [number, number] => {
    const pm = meInv ? RD_P : 0;
    const prr = rInv ? RD_P : 0;
    let e0 = 0;
    let e1 = 0;
    for (const [ms, pms] of [[true, pm], [false, 1 - pm]] as [boolean, number][])
      for (const [rs, prs] of [[true, prr], [false, 1 - prr]] as [boolean, number][]) {
        if (pms * prs === 0) continue;
        const v = pr(ms, rs);
        e0 += pms * prs * v[0];
        e1 += pms * prs * v[1];
      }
    return [
      Math.round((quartersOfBenefit * (e0 - base[0]) - (meInv ? RD_COST : 0)) * 10) / 10,
      Math.round((quartersOfBenefit * (e1 - base[1]) - (rInv ? RD_COST : 0)) * 10) / 10,
    ];
  };
  return {
    rowLabels: ['Invest', 'Hold'],
    colLabels: ['Invest', 'Hold'],
    rowPlayer: 'You',
    colPlayer: s.firms.find((f) => f.id === rivalId)!.name,
    payoffs: [
      [exp(true, true), exp(true, false)],
      [exp(false, true), exp(false, false)],
    ],
  };
}

/** Bayesian evidence about VoltRide's cost type from its observed output and an optional report. */
export interface BayesEvidence {
  prior: number;
  steps: { label: string; likLow: number; likHigh: number; posteriorLow: number; observed?: number; expLow?: number; expHigh?: number }[];
  posterior: number;
  reportAccuracy: number;
}
export function reportAccuracy(d: Difficulty): number {
  return d === 'beginner' ? 0.85 : d === 'intermediate' ? 0.8 : d === 'advanced' ? 0.75 : 0.7;
}
function normalPdf(x: number, m: number, sd: number) {
  return Math.exp(-0.5 * ((x - m) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
}
export function bayesEvidence(s: EVState, includeReport: boolean): BayesEvidence {
  let pLow = 0.5;
  const steps: BayesEvidence['steps'] = [];
  for (const rec of s.history) {
    if (rec.phase !== 'cournot') continue;
    const v = rec.firms.find((f) => f.id === 'volt');
    if (!v?.intended) continue;
    const sdL = Math.max(0.5, EXEC_NOISE * v.intended.low);
    const sdH = Math.max(0.5, EXEC_NOISE * v.intended.high);
    const lL = normalPdf(v.quantity, v.intended.low, sdL);
    const lH = normalPdf(v.quantity, v.intended.high, sdH);
    const st = bayesUpdate([pLow, 1 - pLow], [lL, lH]);
    pLow = st.posterior[0];
    steps.push({ label: `Q${rec.q} output`, likLow: lL, likHigh: lH, posteriorLow: pLow, observed: v.quantity, expLow: v.intended.low, expHigh: v.intended.high });
  }
  const acc = reportAccuracy(s.config.difficulty);
  if (includeReport) {
    const r = researchReport(s);
    const lL = r === 'low' ? acc : 1 - acc;
    const lH = r === 'low' ? 1 - acc : acc;
    const st = bayesUpdate([pLow, 1 - pLow], [lL, lH]);
    pLow = st.posterior[0];
    steps.push({ label: `Research report says "${r === 'low' ? 'LOW' : 'HIGH'}-cost"`, likLow: lL, likHigh: lH, posteriorLow: pLow });
  }
  return { prior: 0.5, steps, posterior: pLow, reportAccuracy: acc };
}
export function researchReport(s: EVState): 'low' | 'high' {
  const truth = s.firms.find((f) => f.id === 'volt')!.costType as 'low' | 'high';
  const correct = s.scenario.researchDraw < reportAccuracy(s.config.difficulty);
  return correct ? truth : truth === 'low' ? 'high' : 'low';
}

/** Charging-alliance cooperative game (player + two partners). */
export function partnershipPartners(s: EVState): EVFirm[] {
  const nonInc = s.firms.filter((f) => !f.isHuman && f.id !== 'vahan' && f.entered && f.id !== 'dragon');
  return (nonInc.length >= 2 ? nonInc : [...nonInc, s.firms.find((f) => f.id === 'vahan')!]).slice(0, 2);
}
export function partnershipGame(s: EVState): { game: TUGame; ids: string[] } {
  const [A, B] = partnershipPartners(s);
  const me = s.firms[0];
  const sa = (f: EVFirm) => Math.round(18 + 14 * f.brand + 6 * f.quality);
  const synergyAB = s.config.difficulty === 'advanced' || s.config.difficulty === 'expert' ? 72 : 45;
  const g = gameFromLetters([me.name, A.name, B.name], ['Y', 'A', 'B'], {
    Y: sa(me),
    A: sa(A),
    B: sa(B),
    YA: sa(me) + sa(A) + 50,
    YB: sa(me) + sa(B) + 45,
    AB: sa(A) + sa(B) + synergyAB,
    YAB: sa(me) + sa(A) + sa(B) + 110,
  });
  return { game: g, ids: [me.id, A.id, B.id] };
}

/* --------------------------------------------------------------------------
 * AI decision rules (respect information structure: they see only past history,
 * public parameters and their own private type; never the player's current move)
 * ------------------------------------------------------------------------ */
function lastRecord(s: EVState) {
  return s.history[s.history.length - 1];
}
function lastQty(s: EVState, id: string): number | undefined {
  for (let k = s.history.length - 1; k >= 0; k--) {
    const r = s.history[k].firms.find((f) => f.id === id);
    if (r && s.history[k].phase === 'cournot') return r.quantity;
  }
  return undefined;
}
function lastPrice(s: EVState, id: string): number | undefined {
  for (let k = s.history.length - 1; k >= 0; k--) {
    const r = s.history[k].firms.find((f) => f.id === id);
    if (r && s.history[k].phase === 'bertrand') return r.price;
  }
  return undefined;
}

function aiQuantity(s: EVState, f: EVFirm, active: EVFirm[], a: number, rng: RNG, fight: boolean): { q: number; intended?: { low: number; high: number } } {
  if (fight) return { q: f.capacity };
  // forecast rivals' output from history (no access to the current simultaneous move)
  const nash = cournotNash(s, active, a);
  const forecastOf = (o: EVFirm, idx: number) => {
    if (o.isHuman && f.personality === 'adaptive') {
      const last = lastQty(s, o.id);
      if (f.learner.ewmaQ !== null) return f.learner.ewmaQ;
      return last ?? nash.q[idx];
    }
    return lastQty(s, o.id) ?? (o.isHuman ? 0.7 * o.capacity : nash.q[idx]);
  };
  const Qm = active.reduce((sum, o, idx) => (o.id === f.id ? sum : sum + forecastOf(o, idx)), 0);
  const policy = (firm: EVFirm) => {
    const br = bestQuantity(firm, a, s.config.b, Qm);
    let q = br;
    const playerLast = lastQty(s, 'you');
    const playerNashIdx = active.findIndex((o) => o.isHuman);
    const flooded = playerLast !== undefined && playerNashIdx >= 0 && playerLast > 1.2 * nash.q[playerNashIdx];
    switch (firm.personality) {
      case 'aggressive':
        q = 1.25 * br;
        break;
      case 'riskAverse':
        q = 0.85 * br;
        break;
      case 'tft':
      case 'grim':
        q = flooded ? 1.2 * br : br;
        break;
      case 'random':
        q = br * (0.75 + 0.5 * rng.next());
        break;
      case 'behavioural': {
        const own = lastQty(s, firm.id) ?? br;
        const lost = (lastRecord(s)?.firms.find((x) => x.id === firm.id)?.profit ?? 1) < 0;
        q = (0.5 * own + 0.5 * br) * (lost ? 0.85 : 1);
        break;
      }
      default:
        q = br;
    }
    return clamp(q, 0, maxOutput(firm));
  };
  const intendedQ = policy(f);
  let intended: { low: number; high: number } | undefined;
  if (f.id === 'volt') {
    const lowF = { ...f, baseMc: 9.9 };
    const highF = { ...f, baseMc: 12.3 };
    intended = { low: policy(lowF), high: policy(highF) };
  }
  const noisy = clamp(intendedQ * (1 + rng.normal(0, EXEC_NOISE)), 0, maxOutput(f));
  return { q: noisy, intended };
}

const TYPE_COOP = [0.85, 0, 0.2]; // P(cooperate) for disciplined / aggressor; reciprocator handled separately

function aiPrice(s: EVState, f: EVFirm, active: EVFirm[], q: number, rng: RNG): { p: number; stance: 'soft' | 'nash' | 'war' | 'other' } {
  const idx = active.findIndex((x) => x.id === f.id);
  const nash = bertrandNash(s, active, q);
  const pN = nash.prices[idx];
  const m = pN - effectiveMc(f);
  const soft = pN + 0.3 * m;
  const war = effectiveMc(f) + 0.6 * m;
  const last = lastRecord(s);
  const playerCoopLast = last?.phase === 'bertrand' ? last.playerCooperated !== false : true;
  const isLast = q === TOTAL_QUARTERS;
  const prices = active.map((o, k) => lastPrice(s, o.id) ?? nash.prices[k]);
  const br = bestPrice(s, active, prices, idx, q);
  let p = pN;
  switch (f.personality) {
    case 'rational':
      p = br;
      break;
    case 'aggressive':
      p = pN - 0.2 * m;
      break;
    case 'riskAverse':
      p = pN + 0.1 * m;
      break;
    case 'tft':
      p = q === 5 ? soft : playerCoopLast ? soft : pN;
      if (isLast && f.endgameAware) p = br;
      break;
    case 'grim':
      p = f.defected ? pN : soft;
      if (isLast && f.endgameAware) p = br;
      break;
    case 'random':
      p = [soft, pN, war][rng.weighted([0.4, 0.4, 0.2])];
      break;
    case 'behavioural': {
      const own = lastPrice(s, f.id) ?? pN;
      const playerLast = lastPrice(s, 'you');
      const undercut = playerLast !== undefined && playerLast < own - 1.0;
      p = undercut ? war : 0.6 * own + 0.4 * pN;
      break;
    }
    case 'adaptive': {
      // Bayesian opponent-type inference + one-step lookahead with reciprocity
      const post = f.learner.typePosterior;
      const myLastSoft = last?.phase === 'bertrand' ? last.aiStance?.[f.id] === 'soft' : true;
      const pCoopNext = post[0] * TYPE_COOP[0] + post[1] * (myLastSoft ? 0.9 : 0.1) + post[2] * TYPE_COOP[2];
      const iMe = active.findIndex((o) => o.isHuman);
      const playerNash = iMe >= 0 ? nash.prices[iMe] : 0;
      const playerSoft = iMe >= 0 ? playerNash + 0.3 * (playerNash - effectiveMc(active[iMe])) : 0;
      const evalProfit = (myP: number, playerP: number) => {
        const pr = nash.prices.slice();
        // other AIs at their Nash prices (approximation of their behaviour)
        pr[idx] = myP;
        if (iMe >= 0) pr[iMe] = playerP;
        const d = logitSales(logitParams(s, active, q), pr).demand[idx];
        return bertrandFirmResult(f, myP, d).profit;
      };
      const playerBRSoft = iMe >= 0 ? (() => {
        const pr = nash.prices.slice();
        pr[idx] = soft;
        return bestPrice(s, active, pr, iMe, q);
      })() : 0;
      const vSoft = pCoopNext * evalProfit(soft, playerSoft) + (1 - pCoopNext) * evalProfit(soft, playerBRSoft);
      const vNash = pCoopNext * evalProfit(pN, playerSoft) + (1 - pCoopNext) * evalProfit(pN, playerNash);
      // continuation: defecting against a reciprocator costs future cooperation (δ = 0.8)
      const contLoss = isLast ? 0 : 0.8 * post[1] * Math.max(0, evalProfit(soft, playerSoft) - evalProfit(pN, playerNash));
      const exploration = s.config.difficulty === 'expert' ? 0.05 : 0.1;
      let chooseSoft = vSoft >= vNash - contLoss;
      if (rng.bernoulli(exploration)) chooseSoft = !chooseSoft;
      p = chooseSoft ? soft : pN;
      f.learner.predictions.push({ q, predicted: pCoopNext >= 0.5 ? 'disciplined' : 'undercut', actual: '?', correct: false });
      break;
    }
  }
  const stance: 'soft' | 'nash' | 'war' | 'other' = Math.abs(p - soft) < 1e-9 ? 'soft' : Math.abs(p - pN) < 1e-9 ? 'nash' : Math.abs(p - war) < 1e-9 ? 'war' : p >= soft - 0.15 * m ? 'soft' : 'other';
  return { p: clamp(p * (1 + rng.normal(0, 0.01)), effectiveMc(f), effectiveMc(f) + 14 / lambdaAt(s, q)), stance };
}

/* --------------------------------------------------------------------------
 * Forecasts (shown before submission — explicitly labelled as forecasts)
 * ------------------------------------------------------------------------ */
export interface Forecast {
  assumption: string;
  rivalActions: { name: string; value: number }[];
  marketPrice: number;
  sales: number;
  profit: number;
  bestResponse: number;
  bestResponseProfit: number;
  nashAction: number;
}
export function forecastQuarter(s: EVState, d: EVDecision): Forecast | null {
  if (s.finished) return null;
  const st = stageOf(s.quarter);
  const sim = clone(s);
  applyStageEffects(sim, d, true);
  const active = activeFirms(sim);
  const iMe = active.findIndex((f) => f.isHuman);
  if (st.phase === 'cournot') {
    const a = expectedA(sim, s.quarter);
    const nash = cournotNash(sim, active, a);
    const rivalQ = active.map((f, k) => (f.isHuman ? 0 : lastQty(s, f.id) ?? nash.q[k]));
    const myQ = iMe >= 0 ? Math.min(d.quantity ?? 0, maxOutput(active[iMe])) : 0;
    const Qm = rivalQ.reduce((x, y) => x + y, 0);
    const P = invPrice(a, sim.config.b, Qm + myQ);
    const me = active[iMe];
    const profit = me ? cournotFirmResult(me, myQ, P).profit : -MAINT * sim.firms[0].capacity;
    const br = me ? bestQuantity(me, a, sim.config.b, Qm) : 0;
    const brProfit = me ? cournotFirmResult(me, br, invPrice(a, sim.config.b, Qm + br)).profit : 0;
    return {
      assumption: 'Rivals repeat last quarter\'s output (or play the Cournot equilibrium in the first quarter) and demand equals its expected value.',
      rivalActions: active.filter((f) => !f.isHuman).map((f) => ({ name: f.name, value: rivalQ[active.indexOf(f)] })),
      marketPrice: P,
      sales: myQ,
      profit,
      bestResponse: br,
      bestResponseProfit: brProfit,
      nashAction: iMe >= 0 ? nash.q[iMe] : 0,
    };
  }
  const nash = bertrandNash(sim, active, s.quarter);
  const prices = active.map((f, k) => (f.isHuman ? d.price ?? nash.prices[k] : lastPrice(s, f.id) ?? nash.prices[k]));
  const lp = logitParams(sim, active, s.quarter);
  const { demand } = logitSales(lp, prices);
  const me = active[iMe];
  const r = bertrandFirmResult(me, prices[iMe], demand[iMe]);
  const br = bestPrice(sim, active, prices, iMe, s.quarter);
  const pr2 = prices.slice();
  pr2[iMe] = br;
  const brR = bertrandFirmResult(me, br, logitSales(lp, pr2).demand[iMe]);
  return {
    assumption: 'Rivals repeat last quarter\'s price (or the static Bertrand–Nash price if no history) and demand equals its expected value.',
    rivalActions: active.filter((f) => !f.isHuman).map((f) => ({ name: f.name, value: prices[active.indexOf(f)] })),
    marketPrice: prices[iMe],
    sales: r.sales,
    profit: r.profit,
    bestResponse: br,
    bestResponseProfit: brR.profit,
    nashAction: nash.prices[iMe],
  };
}

/** Player's price-discipline reference = static Nash price + 30% of the Nash markup. */
export function playerSoftReference(s: EVState): { nash: number; soft: number; markup: number } {
  const active = activeFirms(s);
  const iMe = active.findIndex((f) => f.isHuman);
  const nash = bertrandNash(s, active, s.quarter);
  const pN = nash.prices[iMe];
  const m = pN - effectiveMc(active[iMe]);
  return { nash: pN, soft: pN + 0.3 * m, markup: m };
}

/* --------------------------------------------------------------------------
 * Stage effects
 * ------------------------------------------------------------------------ */
function addLog(s: EVState, text: string, kind: 'info' | 'good' | 'bad' | 'event' = 'info') {
  s.log.push({ q: s.quarter, text, kind });
}

function applyStageEffects(s: EVState, d: EVDecision, dryRun = false) {
  const me = s.firms[0];
  const prof = PROFILES.find((p) => p.id === s.config.profile)!;
  const q = s.quarter;
  const rng = new RNG(deriveSeed(s.config.seed, `ev-stage-${q}`));
  if (q === 1) {
    const choice = d.entry ?? 'pilot';
    me.capacity = entryCapacity(prof, choice);
    me.entered = choice !== 'delay';
    if (choice === 'delay') me.baseMc = prof.mc - 0.4;
    if (!dryRun) {
      me.cash -= entryCost(s, prof, choice);
      me.capexSpent += choice === 'large' ? 20 * s.config.capexPerUnit : 0;
      const inc = s.firms.find((f) => f.id === 'vahan')!;
      let response: 'accommodate' | 'fight' = 'accommodate';
      let spne = 'n/a';
      let rational = true;
      if (choice !== 'delay') {
        const an = entryAnalysis(s, inc.reputationValue);
        const bi = backwardInduction(an.tree);
        const node = choice === 'large' ? 'incL' : 'incP';
        response = bi.choice[node] === 0 ? 'accommodate' : 'fight';
        spne = response;
        const pIrr = { beginner: 0, intermediate: 0.1, advanced: 0.15, expert: 0.2 }[s.config.difficulty];
        if (inc.personality === 'aggressive' && response === 'accommodate' && s.scenario.irrationalDraw < pIrr) {
          response = 'fight';
          rational = false;
        }
      }
      s.entry = { choice, response, spne, rational };
      addLog(s, choice === 'delay' ? 'You delayed entry to observe the market and adopt cheaper next-generation technology.' : `You chose ${choice === 'large' ? 'a large-scale' : 'a pilot'} entry. Vahan Motors decided to ${response.toUpperCase()}.`, response === 'fight' ? 'bad' : 'info');
      if (!rational) addLog(s, 'Vahan\'s management fought even though accommodating was more profitable — a behavioural (non-rational) reaction.', 'event');
    }
  }
  if (q === 2) {
    if (s.entry?.choice === 'delay') {
      me.capacity = Math.round(prof.baseCapacity * 0.8);
      me.entered = true;
      if (!dryRun) me.cash -= 30;
    }
    const c = d.capacity ?? 'none';
    const add = { aggressive: 25, moderate: 12, limited: 5, flexible: 0, none: 0 }[c];
    me.capacity += add;
    if (c === 'flexible') {
      me.outsourceCap = 20;
      me.outsourcePremium = 2.0;
      me.outsourceFee = 8;
    }
    if (!dryRun) {
      me.cash -= add * s.config.capexPerUnit;
      me.capexSpent += add * s.config.capexPerUnit;
      // rivals invest
      for (const f of s.firms.filter((x) => !x.isHuman)) {
        const inc = { aggressive: 22, rational: 10, adaptive: 12, tft: 8, grim: 8, riskAverse: 4, random: rng.int(0, 20), behavioural: 6 }[f.personality];
        f.capacity += inc;
        f.cash -= inc * s.config.capexPerUnit;
        f.capexSpent += inc * s.config.capexPerUnit;
      }
      addLog(s, `Capacity decision: ${c}. Rivals announced capacity expansions: ${s.firms.filter((x) => !x.isHuman).map((f) => `${f.name} → ${f.capacity.toFixed(0)}`).join(', ')}.`);
    }
  }
  if (q === 4 && !dryRun) {
    const mat = rdMatrix(s);
    const rivalId = rdRivalId(s);
    const rival = s.firms.find((f) => f.id === rivalId)!;
    const dm = dominance(mat);
    let rChoice: 'invest' | 'hold';
    if (rival.personality === 'aggressive') rChoice = 'invest';
    else if (rival.personality === 'riskAverse') rChoice = 'hold';
    else if (dm.colDominant !== null) rChoice = dm.colDominant === 0 ? 'invest' : 'hold';
    else {
      const ne = pureNash(mat);
      rChoice = ne.length ? (ne[0].col === 0 ? 'invest' : 'hold') : rng.bernoulli(0.5) ? 'invest' : 'hold';
    }
    const pChoice = d.rd ?? 'hold';
    s.rdGame = { player: pChoice, rival: rChoice, rivalId, matrix: mat };
    const invest = (f: EVFirm, yes: boolean) => {
      if (!yes) return;
      f.cash -= RD_COST;
      f.rd = 'pending';
    };
    invest(me, pChoice === 'invest');
    invest(rival, rChoice === 'invest');
    for (const f of s.firms.filter((x) => !x.isHuman && x.id !== rivalId)) invest(f, f.personality === 'aggressive' || f.personality === 'adaptive');
    addLog(s, `R&D: you chose to ${pChoice.toUpperCase()}; ${rival.name} chose to ${rChoice.toUpperCase()}. Results arrive in Q6.`);
  }
  if (q === 5) {
    if (!dryRun) {
      if (d.buyResearch) me.cash -= RESEARCH_COST;
      const ev = bayesEvidence(s, !!d.buyResearch);
      s.bayes = { prior: 0.5, posterior: ev.posterior, playerEstimate: d.beliefLowCost ?? 0.5, boughtResearch: !!d.buyResearch, report: d.buyResearch ? researchReport(s) : undefined, trueType: s.firms.find((f) => f.id === 'volt')!.costType as 'low' | 'high' };
      addLog(s, 'The market has matured: buyers now compare differentiated models on price, quality and brand. Competition shifts from output to prices.', 'event');
    }
  }
  if (q === 6 && !dryRun) {
    for (const f of s.firms) {
      if (f.rd !== 'pending') continue;
      const ok = s.scenario.rdDraws[f.id] < RD_P;
      f.rd = ok ? 'success' : 'failed';
      if (ok) {
        f.quality += RD_QUALITY;
        f.baseMc -= RD_MC;
      }
      if (f.isHuman) addLog(s, ok ? 'Your battery R&D succeeded: higher quality and lower unit cost from this quarter.' : 'Your R&D programme failed to deliver this time.', ok ? 'good' : 'bad');
      else if (f.id === s.rdGame?.rivalId) addLog(s, `${f.name}'s R&D ${ok ? 'succeeded' : 'failed'}.`, 'event');
    }
  }
  if (q === 8 && !dryRun) resolvePartnership(s, d);
  if (q === 9) {
    const kind = s.scenario.event;
    const resp = d.disruption ?? 'none';
    applyDisruptionResponse(s, kind, resp, rng, dryRun);
    if (!dryRun && s.disruption) s.disruption.response = resp;
  }
}

function resolvePartnership(s: EVState, d: EVDecision) {
  const { game, ids } = partnershipGame(s);
  const phi = shapley(game);
  const mode = d.partnership?.mode ?? 'alone';
  const labels = game.players;
  const masks = { grand: 0b111, pairA: 0b011, pairB: 0b101, alone: 0b001 } as const;
  const S = masks[mode];
  const partners = ids.map((id) => s.firms.find((f) => f.id === id)!);
  let alloc = [game.v[1], game.v[2], game.v[4]];
  let accepted = mode === 'alone';
  let reason = mode === 'alone' ? 'You chose to build your own network.' : '';
  if (mode !== 'alone') {
    const my = clamp(d.partnership?.myShare ?? phi[0], 0, game.v[S]);
    const rem = game.v[S] - my;
    const proposal = [my, 0, 0];
    if (mode === 'grand') {
      const w1 = Math.max(0.01, phi[1]);
      const w2 = Math.max(0.01, phi[2]);
      proposal[1] = (rem * w1) / (w1 + w2);
      proposal[2] = rem - proposal[1];
    } else if (mode === 'pairA') proposal[1] = rem;
    else proposal[2] = rem;
    // Partners accept iff no blocking coalition among themselves and behavioural fairness holds
    const chk = checkCore(game, proposal);
    const partnerIdx = mode === 'grand' ? [1, 2] : mode === 'pairA' ? [1] : [2];
    const blockingWithoutYou = chk.blocking.filter((b) => !(b.mask & 1) && partnerIdx.some((i) => b.mask & (1 << i)) && (b.mask & ~S) === 0);
    const shapleyS = mode === 'grand' ? phi : (() => {
      // Shapley within the pair
      const a = game.v[1];
      const o = mode === 'pairA' ? game.v[2] : game.v[4];
      const sur = game.v[S] - a - o;
      return [a + sur / 2, mode === 'pairA' ? o + sur / 2 : 0, mode === 'pairB' ? o + sur / 2 : 0];
    })();
    const greedTol = partners.slice(1).map((p) => ({ aggressive: 0.04, adaptive: 0.06, rational: 0.15, riskAverse: 0.12, tft: 0.1, grim: 0.08, random: 0.1, behavioural: 0.03 }[p.personality]));
    const tooGreedy = partnerIdx.some((i) => proposal[i] < shapleyS[i] * (1 - greedTol[i - 1]) && proposal[0] > shapleyS[0]);
    // in a pair, the excluded partner may prefer the AB pair: partner i joins only if share ≥ what AB pair would give (its Shapley in AB)
    const abShare = (i: number) => game.v[1 << i] + (game.v[0b110] - game.v[2] - game.v[4]) / 2;
    const prefersAB = mode !== 'grand' && partnerIdx.some((i) => proposal[i] < abShare(i) - 1e-6);
    if (blockingWithoutYou.length) reason = `Rejected: ${blockingWithoutYou.map((b) => labels.filter((_, k) => b.mask & (1 << k)).join(' + ')).join(', ')} would earn more without you (allocation outside the Core).`;
    else if (prefersAB) reason = 'Rejected: your partner would earn more by allying with the other rival instead (a profitable deviation).';
    else if (tooGreedy) reason = 'Rejected: partners judged your demand unfair relative to marginal contributions (fairness preference).';
    else {
      accepted = true;
      reason = 'Accepted: the allocation is stable against the coalitions your partners could form on their own.';
      alloc = proposal;
      // non-members get their standalone value
      [0, 1, 2].forEach((i) => {
        if (!(S & (1 << i))) alloc[i] = game.v[1 << i];
      });
    }
    if (!accepted) {
      // fallback: you build alone; partners form AB if profitable
      alloc = [game.v[1], game.v[2], game.v[4]];
      if (game.v[0b110] > game.v[2] + game.v[4]) {
        const sur = game.v[0b110] - game.v[2] - game.v[4];
        alloc[1] += sur / 2;
        alloc[2] += sur / 2;
      }
    }
  }
  // Payouts: network value (₹ crore NPV) credited to cash; members get a brand halo
  partners.forEach((f, k) => {
    f.cash += alloc[k];
  });
  const memberMask = accepted ? S : 0b110;
  partners.forEach((f, k) => {
    if (memberMask & (1 << k) && popcount3(memberMask) > 1) {
      f.partner = true;
      f.alphaBonus += 0.12;
    }
  });
  s.partnership = { game, members: [0, 1, 2].filter((k) => memberMask & (1 << k)), labels, allocation: alloc, accepted, mode, shapley: phi, reason };
  addLog(s, `Charging alliance: ${reason} Your share: ₹${alloc[0].toFixed(0)} crore.`, accepted && mode !== 'alone' ? 'good' : 'info');
}
const popcount3 = (m: number) => ((m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1));

export const DISRUPTION_INFO: Record<DisruptionKind, { title: string; text: string; mitigation: string }> = {
  battery: { title: 'Battery cell price spike', text: 'Global lithium prices jump: every manufacturer\'s unit cost rises by ₹1.5 lakh for the rest of the game.', mitigation: 'Sign a long-term cell supply contract: halves your cost increase.' },
  slump: { title: 'Demand slump', text: 'Consumer sentiment weakens: the potential EV market shrinks by 18% for the rest of the game.', mitigation: 'Launch a fleet-sales programme with ride-hailing operators: raises your demand appeal.' },
  entrant: { title: 'New low-cost entrant', text: 'Dragonfly EV, a low-cost importer, enters the market with aggressive pricing.', mitigation: 'Launch a loyalty and service programme: raises your customer appeal.' },
  breakthrough: { title: 'Technology breakthrough', text: 'A cheaper battery chemistry emerges. Firms whose R&D succeeded can adopt it immediately (unit cost −₹0.8 lakh).', mitigation: 'License the technology: unit cost −₹0.5 lakh.' },
  subsidy: { title: 'Subsidy cut', text: 'Purchase subsidies are reduced: buyers become 15% more price-sensitive for the rest of the game.', mitigation: 'Offer in-house financing schemes: raises your customer appeal.' },
};

/** Exogenous shock, announced at the start of Q9 (before the player decides). */
export function announceDisruption(s: EVState) {
  const kind = s.scenario.event;
  s.disruption = { kind, response: 'pending' };
  s.log.push({ q: 9, text: `DISRUPTION — ${DISRUPTION_INFO[kind].title}: ${DISRUPTION_INFO[kind].text}`, kind: 'event' });
  if (kind === 'battery') for (const f of s.firms) f.mcShock += 1.5;
  if (kind === 'breakthrough') for (const f of s.firms) if (f.rd === 'success') f.baseMc -= 0.8;
  if (kind === 'entrant') {
    s.firms.push({
      ...s.firms[1],
      id: 'dragon',
      name: 'Dragonfly EV',
      short: 'DRG',
      profile: 'entrant',
      personality: 'aggressive',
      costType: 'na',
      baseMc: 9.4,
      mcShock: 0,
      cash: 600,
      capacity: 30,
      capexSpent: 0,
      outsourceCap: 0,
      outsourcePremium: 4,
      outsourceFee: 0,
      quality: 0.2,
      brand: 0.2,
      alphaBonus: 0,
      entered: true,
      rd: 'none',
      partner: false,
      reputationValue: 0,
      learner: emptyLearner(),
      defected: false,
    });
  }
  for (const f of s.firms.filter((x) => !x.isHuman && x.personality === 'riskAverse')) f.capacity = Math.round(f.capacity * 0.9);
}

function applyDisruptionResponse(s: EVState, kind: DisruptionKind, resp: DisruptionResponse, _rng: RNG, dryRun: boolean) {
  const me = s.firms[0];
  if (resp === 'mitigate') {
    if (kind === 'battery') me.mcShock -= 0.75;
    if (kind === 'breakthrough' && me.rd !== 'success') me.baseMc -= 0.5;
    if (kind === 'slump' || kind === 'entrant' || kind === 'subsidy') me.alphaBonus += 0.2;
    if (!dryRun) me.cash -= MITIGATE_COST;
  }
  if (resp === 'marketing') {
    me.brand += 0.15;
    if (!dryRun) me.cash -= MARKETING_COST;
  }
  if (resp === 'downsize') {
    const cut = Math.round(me.capacity * 0.25);
    me.capacity -= cut;
    if (!dryRun) {
      me.cash += 0.4 * cut * s.config.capexPerUnit;
      addLog(s, `You sold ${cut} units of capacity at 40% of replacement cost (irreversibility has a price).`, 'info');
    }
  }
  if (!dryRun) addLog(s, `Your response to the disruption: ${resp}.`, 'info');
}

/* --------------------------------------------------------------------------
 * Main transition
 * ------------------------------------------------------------------------ */
export function validateDecision(s: EVState, d: EVDecision): string | null {
  const q = s.quarter;
  if (s.finished) return 'The game is over. Restart to play again.';
  if (q === 1 && !d.entry) return 'Choose an entry strategy.';
  if (q === 2 && !d.capacity) return 'Choose a capacity strategy.';
  if (q === 4 && !d.rd) return 'Decide whether to invest in R&D.';
  if (q === 8 && !d.partnership) return 'Choose how to respond to the alliance proposal.';
  if (q === 9 && !d.disruption) return 'Choose a response to the disruption.';
  if (stageOf(q).phase === 'cournot') {
    if (d.quantity === undefined || !Number.isFinite(d.quantity) || d.quantity < 0) return 'Enter a non-negative production quantity.';
  } else if (d.price === undefined || !Number.isFinite(d.price) || d.price <= 0) return 'Enter a positive price.';
  return null;
}

export function applyDecision(prev: EVState, d: EVDecision): EVState {
  const err = validateDecision(prev, d);
  if (err) throw new Error(err);
  const s = clone(prev);
  const q = s.quarter;
  const st = stageOf(q);
  applyStageEffects(s, d);
  const rng = new RNG(deriveSeed(s.config.seed, `ev-ai-${q}`));
  const me = s.firms[0];
  const active = activeFirms(s);
  const rec: QuarterRecord = {
    q,
    phase: st.phase,
    demandParam: 0,
    expectedDemandParam: 0,
    marketPrice: 0,
    firms: [],
    playerNashProfit: 0,
    playerNashAction: 0,
    playerBRProfit: 0,
    playerBRAction: 0,
    notes: [],
  };
  if (st.phase === 'cournot') {
    const aExp = expectedA(s, q);
    const aReal = realisedA(s, q);
    const fight = s.entry?.response === 'fight' && q <= 2;
    const qs: number[] = [];
    const intended: Record<string, { low: number; high: number } | undefined> = {};
    for (const f of active) {
      if (f.isHuman) {
        qs.push(clamp(d.quantity ?? 0, 0, maxOutput(f)));
        continue;
      }
      const r = aiQuantity(s, f, active, aExp, rng, fight && f.id === 'vahan');
      qs.push(r.q);
      intended[f.id] = r.intended;
    }
    const Q = qs.reduce((x, y) => x + y, 0);
    const P = invPrice(aReal, s.config.b, Q);
    rec.demandParam = aReal;
    rec.expectedDemandParam = aExp;
    rec.marketPrice = P;
    for (const f of s.firms) {
      const k = active.indexOf(f);
      const qty = k >= 0 ? qs[k] : 0;
      const r = k >= 0 ? cournotFirmResult(f, qty, P) : { revenue: 0, variableCost: 0, fixedCost: MAINT * f.capacity, profit: -MAINT * f.capacity };
      f.cash += r.profit;
      rec.firms.push({ id: f.id, quantity: qty, price: P, sales: qty, demand: qty, ...r, share: Q > 0 ? qty / Q : 0, cash: f.cash, capacity: f.capacity, mc: effectiveMc(f), intended: intended[f.id] });
    }
    // Benchmarks
    const iMe = active.findIndex((f) => f.isHuman);
    if (iMe >= 0) {
      const nash = cournotNash(s, active, aExp);
      rec.playerNashAction = nash.q[iMe];
      rec.playerNashProfit = cournotFirmResult(me, nash.q[iMe], nash.P).profit;
      const Qm = Q - qs[iMe];
      const br = bestQuantity(me, aReal, s.config.b, Qm);
      rec.playerBRAction = br;
      rec.playerBRProfit = cournotFirmResult(me, br, invPrice(aReal, s.config.b, Qm + br)).profit;
    } else {
      rec.playerNashProfit = rec.playerBRProfit = rec.firms[0].profit;
    }
    // Learner update (EWMA forecast of the player's output)
    for (const f of active.filter((x) => x.personality === 'adaptive')) {
      const actual = iMe >= 0 ? qs[iMe] : 0;
      const pred = f.learner.ewmaQ ?? lastQty(prev, 'you') ?? actual;
      f.learner.predictions.push({ q, predicted: pred.toFixed(1), actual: actual.toFixed(1), correct: Math.abs(pred - actual) <= 0.15 * Math.max(1, actual) });
      f.learner.ewmaQ = f.learner.ewmaQ === null ? actual : 0.5 * f.learner.ewmaQ + 0.5 * actual;
    }
  } else {
    const Mexp = expectedM(s, q);
    const Mreal = realisedM(s, q);
    const iMe = active.findIndex((f) => f.isHuman);
    const ref = playerSoftReference(s);
    const stances: Record<string, 'soft' | 'nash' | 'war' | 'other'> = {};
    const prices = active.map((f) => {
      if (f.isHuman) return clamp(d.price ?? ref.nash, 0.1, 200);
      const r = aiPrice(s, f, active, q, rng);
      stances[f.id] = r.stance;
      return r.p;
    });
    rec.aiStance = stances;
    const lp = logitParams(s, active, q, Mreal);
    const { demand, shares } = logitSales(lp, prices);
    rec.demandParam = Mreal;
    rec.expectedDemandParam = Mexp;
    let totSales = 0;
    const results = active.map((f, k) => bertrandFirmResult(f, prices[k], demand[k]));
    results.forEach((r) => (totSales += r.sales));
    rec.marketPrice = totSales > 0 ? results.reduce((sum, r, k) => sum + r.sales * prices[k], 0) / totSales : 0;
    for (const f of s.firms) {
      const k = active.indexOf(f);
      if (k < 0) {
        rec.firms.push({ id: f.id, quantity: 0, price: 0, sales: 0, demand: 0, revenue: 0, variableCost: 0, fixedCost: 0, profit: 0, share: 0, cash: f.cash, capacity: f.capacity, mc: effectiveMc(f) });
        continue;
      }
      const r = results[k];
      f.cash += r.profit;
      rec.firms.push({ id: f.id, quantity: r.sales, price: prices[k], sales: r.sales, demand: demand[k], revenue: r.revenue, variableCost: r.variableCost, fixedCost: r.fixedCost, profit: r.profit, share: totSales > 0 ? r.sales / totSales : shares[k], cash: f.cash, capacity: f.capacity, mc: effectiveMc(f) });
    }
    // benchmarks
    const nash = bertrandNash(s, active, q);
    rec.playerNashAction = nash.prices[iMe];
    rec.playerNashProfit = bertrandFirmResult(me, nash.prices[iMe], logitSales(logitParams(s, active, q), nash.prices).demand[iMe]).profit;
    const br = bestPrice(s, active, prices, iMe, q, Mreal);
    const pr2 = prices.slice();
    pr2[iMe] = br;
    rec.playerBRAction = br;
    rec.playerBRProfit = bertrandFirmResult(me, br, logitSales(lp, pr2).demand[iMe]).profit;
    rec.playerSoftRef = ref.soft;
    rec.playerCooperated = prices[iMe] >= ref.soft - 0.15 * ref.markup;
    // memory updates
    for (const f of active.filter((x) => !x.isHuman)) if (!rec.playerCooperated) f.defected = true;
    for (const f of active.filter((x) => x.personality === 'adaptive')) {
      // likelihood of the player's move given each type; reciprocators respond to this AI's PREVIOUS stance
      const myPrev = prev.history[prev.history.length - 1];
      const myLastSoft = myPrev?.phase === 'bertrand' ? myPrev.aiStance?.[f.id] === 'soft' : true;
      const coop = rec.playerCooperated;
      const lik = [coop ? TYPE_COOP[0] : 1 - TYPE_COOP[0], coop ? (myLastSoft ? 0.9 : 0.1) : myLastSoft ? 0.1 : 0.9, coop ? TYPE_COOP[2] : 1 - TYPE_COOP[2]];
      const post = bayesUpdate(f.learner.typePosterior, lik).posterior;
      f.learner.typePosterior = post;
      f.learner.posteriorHistory.push({ q, post });
      const lastPred = f.learner.predictions[f.learner.predictions.length - 1];
      if (lastPred && lastPred.q === q && lastPred.actual === '?') {
        lastPred.actual = coop ? 'disciplined' : 'undercut';
        lastPred.correct = lastPred.predicted === lastPred.actual;
      }
    }
    rec.notes.push(rec.playerCooperated ? 'You priced at or above the price-discipline reference.' : 'You undercut the price-discipline reference — reciprocating rivals will remember.');
  }
  // financing cost on negative cash
  for (const f of s.firms) if (f.cash < 0) f.cash += f.cash * DEBT_RATE;
  s.history.push(rec);
  s.decisions.push({ q, stage: st.title, summary: summarizeDecision(q, d), decision: d });
  const myRec = rec.firms.find((f) => f.id === 'you')!;
  addLog(s, `Q${q} result: ${st.phase === 'cournot' ? `market price ₹${rec.marketPrice.toFixed(2)} lakh` : `your price ₹${myRec.price.toFixed(2)} lakh`}, you sold ${(myRec.sales * 100).toFixed(0)} cars, operating profit ₹${myRec.profit.toFixed(1)} crore.`, myRec.profit >= 0 ? 'good' : 'bad');
  s.quarter = q + 1;
  if (s.quarter === 9) announceDisruption(s);
  if (s.quarter > TOTAL_QUARTERS) {
    s.finished = true;
    addLog(s, 'The final quarter is complete. Your strategic performance report is ready.', 'info');
  }
  return s;
}

export function summarizeDecision(q: number, d: EVDecision): string {
  const parts: string[] = [];
  if (d.entry) parts.push(`Entry: ${d.entry}`);
  if (d.capacity) parts.push(`Capacity: ${d.capacity}`);
  if (d.rd) parts.push(`R&D: ${d.rd}`);
  if (q === 5) parts.push(`Research: ${d.buyResearch ? 'bought' : 'skipped'}; belief P(low-cost) = ${((d.beliefLowCost ?? 0.5) * 100).toFixed(0)}%`);
  if (d.partnership) parts.push(`Alliance: ${d.partnership.mode}${d.partnership.mode !== 'alone' ? ` asking ₹${d.partnership.myShare.toFixed(0)} cr` : ''}`);
  if (d.disruption) parts.push(`Disruption response: ${d.disruption}`);
  if (d.quantity !== undefined && stageOf(q).phase === 'cournot') parts.push(`Output: ${(d.quantity * 100).toFixed(0)} cars`);
  if (d.price !== undefined && stageOf(q).phase === 'bertrand') parts.push(`Price: ₹${d.price.toFixed(2)} lakh`);
  return parts.join(' · ');
}

/* --------------------------------------------------------------------------
 * Valuation, scoring, report
 * ------------------------------------------------------------------------ */
export function companyValue(s: EVState, f: EVFirm): number {
  const recs = s.history.map((r) => r.firms.find((x) => x.id === f.id)).filter(Boolean) as FirmQuarter[];
  const last2 = recs.slice(-2).map((r) => r.profit);
  const terminal = last2.length ? 3 * mean(last2) : 0;
  return f.cash + 0.5 * f.capacity * s.config.capexPerUnit + terminal;
}
export function initialValue(s: EVState): number {
  const prof = PROFILES.find((p) => p.id === s.config.profile)!;
  return prof.cash + 0.5 * prof.baseCapacity * s.config.capexPerUnit;
}

export interface EVScore {
  total: number;
  components: { id: string; label: string; weight: number; score: number; detail: string }[];
  finalValue: number;
  initialValue: number;
  cumulativeProfit: number;
  cumulativeNash: number;
  cumulativeBR: number;
  lossQuarters: number;
  minCash: number;
  finalShare: number;
  rank: number;
  decisionQuality: number;
  benchmarkValue: number;
}
export function scoreEV(s: EVState, benchmarkValue?: number): EVScore {
  const me = s.firms[0];
  const recs = s.history.map((r) => r.firms.find((x) => x.id === 'you')!);
  const cum = recs.reduce((a, r) => a + r.profit, 0);
  const cumN = s.history.reduce((a, r) => a + r.playerNashProfit, 0);
  const cumBR = s.history.reduce((a, r) => a + r.playerBRProfit, 0);
  const fv = companyValue(s, me);
  const iv = initialValue(s);
  const ratio = fv / iv;
  const nashLast2 = s.history.slice(-2).map((r) => r.playerNashProfit);
  const benchValue = benchmarkValue ?? iv + cumN + 3 * (nashLast2.length ? mean(nashLast2) : 0);
  const bRatio = benchValue > 1 ? fv / benchValue : ratio;
  const valueScore = clamp(60 + 100 * (bRatio - 1), 0, 100);
  const profitScore = cumN > 1 ? clamp(70 + 60 * (cum / cumN - 1), 0, 100) : clamp(50 + cum / 20, 0, 100);
  const lossQ = recs.filter((r) => r.profit < 0).length;
  const minCash = Math.min(...recs.map((r) => r.cash), me.cash);
  const sustain = clamp(100 - 12 * lossQ - (minCash < 0 ? 25 : 0) - (minCash < -300 ? 20 : 0), 0, 100);
  const lastRec = s.history[s.history.length - 1];
  const nActive = lastRec ? lastRec.firms.filter((f) => f.sales > 0 || f.id === 'you').length : 4;
  const share = lastRec?.firms.find((f) => f.id === 'you')?.share ?? 0;
  const values = s.firms.map((f) => ({ id: f.id, v: companyValue(s, f) })).sort((a, b) => b.v - a.v);
  const rank = values.findIndex((x) => x.id === 'you') + 1;
  const posScore = clamp(50 + 250 * (share - 1 / Math.max(2, nActive)) + (rank === 1 ? 10 : rank === 2 ? 5 : 0), 0, 100);
  const dq = s.history.map((r) => {
    const act = r.firms.find((x) => x.id === 'you')!.profit;
    if (r.playerBRProfit <= 1) return act >= r.playerBRProfit - 1 ? 1 : 0.5;
    return clamp(act / r.playerBRProfit, 0, 1);
  });
  const decisionQuality = mean(dq) * 100;
  const components = [
    { id: 'value', label: 'Long-term company value', weight: 0.3, score: valueScore, detail: `Final value ₹${fv.toFixed(0)} cr (started at ₹${iv.toFixed(0)} cr). Benchmark: ₹${benchValue.toFixed(0)} cr = ${benchmarkValue !== undefined ? 'value achieved by the theory-guided strategy in the identical scenario (same seed, same rivals)' : 'starting value plus equilibrium profits'}. Score = 60 + 100 × (value ÷ benchmark − 1), capped 0–100.` },
    { id: 'profit', label: 'Profitability vs. equilibrium benchmark', weight: 0.25, score: profitScore, detail: `Cumulative operating profit ₹${cum.toFixed(0)} cr vs. ₹${cumN.toFixed(0)} cr you would earn if everyone played the static Nash equilibrium each quarter. Score = 70 + 60 × (ratio − 1).` },
    { id: 'sustain', label: 'Financial sustainability', weight: 0.15, score: sustain, detail: `${lossQ} loss-making quarter(s); lowest cash ₹${minCash.toFixed(0)} cr. −12 per loss quarter, −25 if cash went negative, −20 more below −₹300 cr.` },
    { id: 'position', label: 'Competitive position', weight: 0.15, score: posScore, detail: `Final market share ${(share * 100).toFixed(1)}% vs. a fair share of ${(100 / Math.max(2, nActive)).toFixed(1)}%; value rank #${rank} of ${s.firms.length}.` },
    { id: 'quality', label: 'Decision quality (game-theoretic)', weight: 0.15, score: decisionQuality, detail: 'Average of (your quarterly profit ÷ best-response profit holding rivals\' actual moves and realised demand fixed). Measures how well you responded to what rivals actually did — separate from luck and from equilibrium play.' },
  ];
  const total = components.reduce((a, c) => a + c.weight * c.score, 0);
  return { total, components, finalValue: fv, initialValue: iv, cumulativeProfit: cum, cumulativeNash: cumN, cumulativeBR: cumBR, lossQuarters: lossQ, minCash, finalShare: share, rank, decisionQuality, benchmarkValue: benchValue };
}

/** Dry-run preview of the state after the current stage's choices (no cash flows, no AI moves). */
export function previewState(s: EVState, d: EVDecision): EVState {
  const sim = clone(s);
  applyStageEffects(sim, d, true);
  return sim;
}
export function maxOutputOf(f: EVFirm): number {
  return f.capacity + f.outsourceCap;
}
