/**
 * Monte Carlo simulation runner. Every run executes the real game engine with an automated
 * strategy (decision rules). Run i uses seed (base + i) for every strategy ⇒ common random numbers.
 */
import { summarize, type Summary } from '../engines/stats';
import { runEVPolicy, EV_POLICIES, type EVPolicyId } from '../games/ev-wars/policies';
import { companyValue, scoreEV, type EVConfig } from '../games/ev-wars/engine';
import { runSCPolicy, SC_POLICIES, type SCPolicyId } from '../games/supplychain-wars/policies';
import { scoreSC, type SCConfig } from '../games/supplychain-wars/engine';
import { runCCPolicy, CC_POLICIES, type CCPolicyId } from '../games/coalition-crisis/policies';
import { scoreCC, type CCConfig } from '../games/coalition-crisis/engine';
import type { Difficulty } from '../types/common';

export type GameId = 'ev' | 'sc' | 'cc';
export interface SimConfig {
  game: GameId;
  strategies: string[];
  runs: number;
  seed: number;
  params: Record<string, number | string>;
}
export interface Outcome {
  seed: number;
  primary: number;
  metrics: Record<string, number>;
}
export interface StrategyResult {
  strategy: string;
  label: string;
  outcomes: Outcome[];
  summary: Summary;
  metricSummaries: Record<string, Summary>;
}
export interface SimResult {
  config: SimConfig;
  primaryLabel: string;
  higherIsBetter: boolean;
  results: StrategyResult[];
  metricLabels: Record<string, string>;
}

export const GAME_META: Record<GameId, { primaryLabel: string; higherIsBetter: boolean; metricLabels: Record<string, string>; policies: { id: string; label: string; description: string }[] }> = {
  ev: {
    primaryLabel: 'Final company value (₹ cr)',
    higherIsBetter: true,
    metricLabels: { cumProfit: 'Cumulative operating profit (₹ cr)', score: 'Performance score (0–100)', share: 'Final market share', minCash: 'Lowest cash balance (₹ cr)', lossQuarters: 'Loss-making quarters', regret: 'Total regret vs best response (₹ cr)', coopRate: 'Price-discipline rate' },
    policies: EV_POLICIES,
  },
  sc: {
    primaryLabel: 'Total procurement cost (₹ lakh)',
    higherIsBetter: false,
    metricLabels: { fulfilment: 'Demand fulfilment', otif: 'OTIF', ppm: 'Escaped defects (ppm)', score: 'Performance score (0–100)', savings: 'Savings vs legacy', negotiated: 'Negotiation success (1 = deal)', health: 'Relationship health' },
    policies: SC_POLICIES,
  },
  cc: {
    primaryLabel: 'Your payoff (₹ cr)',
    higherIsBetter: true,
    metricLabels: { stable: 'Final allocation in the Core (1 = yes)', efficiency: 'Value efficiency', score: 'Performance score (0–100)', breakdowns: 'Negotiation breakdowns', grand: 'Grand coalition formed (1 = yes)' },
    policies: CC_POLICIES,
  },
};

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export function runOne(game: GameId, strategy: string, seed: number, params: Record<string, number | string>): Outcome {
  const difficulty = (params.difficulty as Difficulty) || 'intermediate';
  if (game === 'ev') {
    const cfg: Partial<EVConfig> = {
      seed,
      difficulty,
      profile: (params.profile as EVConfig['profile']) || 'established',
      a0: num(params.a0, 32),
      b: num(params.b, 0.1),
      growth: num(params.growth, 0.04),
      demandVol: num(params.demandVol, 0.05),
      lambda: num(params.lambda, 0.35),
      marketSize0: num(params.marketSize0, 150),
      capexPerUnit: num(params.capexPerUnit, 6),
      nRivals: num(params.nRivals, 3) <= 2 ? 2 : 3,
    };
    const s = runEVPolicy(cfg, strategy as EVPolicyId);
    const me = s.firms[0];
    const recs = s.history.map((r) => r.firms.find((f) => f.id === 'you')!);
    const bq = s.history.filter((r) => r.phase === 'bertrand');
    const sc = scoreEV(s);
    return {
      seed,
      primary: companyValue(s, me),
      metrics: {
        cumProfit: recs.reduce((a, r) => a + r.profit, 0),
        score: sc.total,
        share: sc.finalShare,
        minCash: sc.minCash,
        lossQuarters: sc.lossQuarters,
        regret: s.history.reduce((a, r) => a + (r.playerBRProfit - r.firms.find((f) => f.id === 'you')!.profit), 0),
        coopRate: bq.length ? bq.filter((r) => r.playerCooperated).length / bq.length : 0,
      },
    };
  }
  if (game === 'sc') {
    const cfg: Partial<SCConfig> = {
      seed,
      difficulty,
      demand: num(params.demand, 10),
      nSuppliers: num(params.nSuppliers, 6),
      priorReliable: num(params.priorReliable, 0.55),
      spotPrice: num(params.spotPrice, 1250),
      disruptionCostPerUnit: num(params.disruptionCostPerUnit, 2500),
      escapeCostPerUnit: num(params.escapeCostPerUnit, 3000),
      auditCost: num(params.auditCost, 3),
    };
    const s = runSCPolicy(cfg, strategy as SCPolicyId);
    const r = scoreSC(s);
    return {
      seed,
      primary: r.metrics.tco,
      metrics: { fulfilment: r.metrics.fulfilment, otif: r.metrics.otif, ppm: r.metrics.escapedPpm, score: r.total, savings: r.metrics.savingsPct, negotiated: s.negotiationOutcome?.status === 'agreed' ? 1 : 0, health: r.metrics.avgHealth },
    };
  }
  const cfg: Partial<CCConfig> = {
    seed,
    difficulty,
    scenarioId: (params.scenarioId as string) || 'expressway',
    playerIndex: num(params.playerIndex, 0),
    delayCost: num(params.delayCost, 0.02),
    synergyScale: num(params.synergyScale, 1),
    shockProb: num(params.shockProb, 1),
    quota: params.quota !== undefined ? num(params.quota, 0.66) : undefined,
    randomize: true,
  };
  const s = runCCPolicy(cfg, strategy as CCPolicyId);
  const r = scoreCC(s);
  return { seed, primary: r.payoff, metrics: { stable: r.inCore ? 1 : 0, efficiency: r.efficiency, score: r.total, breakdowns: s.breakdowns, grand: s.coalition === (1 << s.game.n) - 1 ? 1 : 0 } };
}

export function summarizeResult(cfg: SimConfig, perStrategy: Outcome[][]): SimResult {
  const meta = GAME_META[cfg.game];
  const results: StrategyResult[] = cfg.strategies.map((st, k) => {
    const outcomes = perStrategy[k];
    const metricSummaries: Record<string, Summary> = {};
    for (const key of Object.keys(meta.metricLabels)) metricSummaries[key] = summarize(outcomes.map((o) => o.metrics[key] ?? 0));
    return { strategy: st, label: meta.policies.find((p) => p.id === st)?.label ?? st, outcomes, summary: summarize(outcomes.map((o) => o.primary)), metricSummaries };
  });
  return { config: cfg, primaryLabel: meta.primaryLabel, higherIsBetter: meta.higherIsBetter, results, metricLabels: meta.metricLabels };
}

/** Synchronous batch (used by tests; the UI uses the Web Worker with progress and cancellation). */
export function runSimulation(cfg: SimConfig): SimResult {
  const per: Outcome[][] = cfg.strategies.map(() => []);
  for (let i = 0; i < cfg.runs; i++) cfg.strategies.forEach((st, k) => per[k].push(runOne(cfg.game, st, cfg.seed + i, cfg.params)));
  return summarizeResult(cfg, per);
}

export interface SensitivityConfig {
  game: GameId;
  strategy: string;
  seed: number;
  runsPerCell: number;
  params: Record<string, number | string>;
  x: { key: string; values: number[] };
  y?: { key: string; values: number[] };
}
export interface SensitivityResult {
  config: SensitivityConfig;
  cells: { x: number; y: number | null; mean: number; sd: number }[];
}
export function runSensitivityCell(c: SensitivityConfig, xv: number, yv: number | null): { mean: number; sd: number } {
  const vals: number[] = [];
  for (let i = 0; i < c.runsPerCell; i++) {
    const params = { ...c.params, [c.x.key]: xv, ...(c.y && yv !== null ? { [c.y.key]: yv } : {}) };
    vals.push(runOne(c.game, c.strategy, c.seed + i, params).primary);
  }
  const s = summarize(vals);
  return { mean: s.mean, sd: s.sd };
}
