import { RNG } from './rng';

export type Move = 'C' | 'D';
export interface PDPayoffs {
  T: number; // temptation
  R: number; // reward for mutual cooperation
  P: number; // punishment for mutual defection
  S: number; // sucker's payoff
}
export const DEFAULT_PD: PDPayoffs = { T: 5, R: 3, P: 1, S: 0 };

export function stagePayoff(pd: PDPayoffs, a: Move, b: Move): [number, number] {
  if (a === 'C' && b === 'C') return [pd.R, pd.R];
  if (a === 'C' && b === 'D') return [pd.S, pd.T];
  if (a === 'D' && b === 'C') return [pd.T, pd.S];
  return [pd.P, pd.P];
}

/**
 * Grim-trigger cooperation condition in the indefinitely repeated PD:
 * cooperating forever gives R/(1−δ); a one-shot deviation gives T + δP/(1−δ).
 * Cooperation is a SPNE iff δ ≥ (T − R)/(T − P).
 */
export function grimThreshold(pd: PDPayoffs): number {
  return (pd.T - pd.R) / (pd.T - pd.P);
}
/**
 * Tit-for-Tat as a Nash equilibrium (vs. the best of always-defect and alternating):
 * δ ≥ max((T−R)/(T−P), (T−R)/(R−S)).
 */
export function tftThreshold(pd: PDPayoffs): number {
  return Math.max((pd.T - pd.R) / (pd.T - pd.P), (pd.T - pd.R) / (pd.R - pd.S));
}

export function discountedSum(stream: number[], delta: number): number {
  let v = 0;
  let d = 1;
  for (const x of stream) {
    v += d * x;
    d *= delta;
  }
  return v;
}

export interface StrategyContext {
  round: number; // 0-based
  my: Move[];
  their: Move[];
  rng: RNG;
  horizon: number | null; // known final round count (finite games) or null
}
export interface RepeatedStrategy {
  id: string;
  name: string;
  description: string;
  play: (ctx: StrategyContext) => Move;
}

export const STRATEGIES: RepeatedStrategy[] = [
  { id: 'allc', name: 'Always Cooperate', description: 'Cooperates unconditionally.', play: () => 'C' },
  { id: 'alld', name: 'Always Defect', description: 'Defects unconditionally — the one-shot dominant strategy.', play: () => 'D' },
  {
    id: 'tft',
    name: 'Tit-for-Tat',
    description: 'Cooperates first, then copies the opponent\'s previous move.',
    play: ({ round, their }) => (round === 0 ? 'C' : their[round - 1]),
  },
  {
    id: 'grim',
    name: 'Grim Trigger',
    description: 'Cooperates until the opponent defects once, then defects forever.',
    play: ({ their }) => (their.includes('D') ? 'D' : 'C'),
  },
  {
    id: 'pavlov',
    name: 'Win-Stay, Lose-Shift',
    description: 'Repeats its last move after a good outcome (R or T), switches after a bad one (P or S).',
    play: ({ round, my, their }) => {
      if (round === 0) return 'C';
      const good = their[round - 1] === 'C';
      return good ? my[round - 1] : my[round - 1] === 'C' ? 'D' : 'C';
    },
  },
  {
    id: 'gtft',
    name: 'Generous Tit-for-Tat',
    description: 'Like Tit-for-Tat but forgives a defection 30% of the time.',
    play: ({ round, their, rng }) => (round === 0 ? 'C' : their[round - 1] === 'D' ? (rng.bernoulli(0.3) ? 'C' : 'D') : 'C'),
  },
  {
    id: 'tf2t',
    name: 'Tit-for-Two-Tats',
    description: 'Defects only after two consecutive opponent defections.',
    play: ({ round, their }) => (round >= 2 && their[round - 1] === 'D' && their[round - 2] === 'D' ? 'D' : 'C'),
  },
  {
    id: 'random',
    name: 'Random (50/50)',
    description: 'Mixes cooperation and defection with equal probability.',
    play: ({ rng }) => (rng.bernoulli(0.5) ? 'C' : 'D'),
  },
  {
    id: 'endgame',
    name: 'TFT with End-game Defection',
    description: 'Plays Tit-for-Tat but defects in the known final round (backward-induction logic).',
    play: ({ round, their, horizon }) => (horizon !== null && round === horizon - 1 ? 'D' : round === 0 ? 'C' : their[round - 1]),
  },
];

export function strategyById(id: string): RepeatedStrategy {
  return STRATEGIES.find((s) => s.id === id) ?? STRATEGIES[2];
}

export interface MatchResult {
  movesA: Move[];
  movesB: Move[];
  payoffsA: number[];
  payoffsB: number[];
  totalA: number;
  totalB: number;
  discountedA: number;
  discountedB: number;
  rounds: number;
  cooperationRate: number;
}

/**
 * Play a repeated PD. If `horizon` is a number the game is finite and known.
 * If `horizon` is null the game is indefinite: after every round it continues with
 * probability `continueProb` (capped by `maxRounds`). Payoffs are discounted by `delta`.
 * `noise` is the probability that an intended move is flipped (implementation error).
 */
export function playMatch(
  a: RepeatedStrategy,
  b: RepeatedStrategy,
  opts: { pd?: PDPayoffs; horizon: number | null; continueProb?: number; delta?: number; seed: number; noise?: number; maxRounds?: number },
): MatchResult {
  const pd = opts.pd ?? DEFAULT_PD;
  const rng = new RNG(opts.seed);
  const rngA = new RNG(opts.seed * 7 + 1);
  const rngB = new RNG(opts.seed * 13 + 3);
  const movesA: Move[] = [];
  const movesB: Move[] = [];
  const payoffsA: number[] = [];
  const payoffsB: number[] = [];
  const maxR = opts.maxRounds ?? 200;
  const noise = opts.noise ?? 0;
  for (let r = 0; r < maxR; r++) {
    if (opts.horizon !== null && r >= opts.horizon) break;
    let ma = a.play({ round: r, my: movesA, their: movesB, rng: rngA, horizon: opts.horizon });
    let mb = b.play({ round: r, my: movesB, their: movesA, rng: rngB, horizon: opts.horizon });
    if (noise > 0) {
      if (rng.bernoulli(noise)) ma = ma === 'C' ? 'D' : 'C';
      if (rng.bernoulli(noise)) mb = mb === 'C' ? 'D' : 'C';
    }
    const [pa, pb] = stagePayoff(pd, ma, mb);
    movesA.push(ma);
    movesB.push(mb);
    payoffsA.push(pa);
    payoffsB.push(pb);
    if (opts.horizon === null && !rng.bernoulli(opts.continueProb ?? 0.9)) break;
  }
  const delta = opts.delta ?? 1;
  const coop = [...movesA, ...movesB].filter((m) => m === 'C').length;
  return {
    movesA,
    movesB,
    payoffsA,
    payoffsB,
    totalA: payoffsA.reduce((s, x) => s + x, 0),
    totalB: payoffsB.reduce((s, x) => s + x, 0),
    discountedA: discountedSum(payoffsA, delta),
    discountedB: discountedSum(payoffsB, delta),
    rounds: movesA.length,
    cooperationRate: movesA.length ? coop / (2 * movesA.length) : 0,
  };
}

export interface TournamentRow {
  id: string;
  name: string;
  total: number;
  average: number;
  cooperationRate: number;
}
/** Round-robin tournament (each pair once, plus self-play), averaged over repetitions. */
export function tournament(
  ids: string[],
  opts: { pd?: PDPayoffs; horizon: number | null; continueProb?: number; delta?: number; seed: number; noise?: number; reps?: number },
): { rows: TournamentRow[]; matrix: number[][] } {
  const strats = ids.map(strategyById);
  const n = strats.length;
  const matrix = Array.from({ length: n }, () => new Array(n).fill(0));
  const totals = new Array(n).fill(0);
  const games = new Array(n).fill(0);
  const coop = new Array(n).fill(0);
  const reps = opts.reps ?? 5;
  for (let rep = 0; rep < reps; rep++) {
    for (let i = 0; i < n; i++)
      for (let j = i; j < n; j++) {
        const m = playMatch(strats[i], strats[j], { ...opts, seed: opts.seed + rep * 1000 + i * 37 + j * 101 });
        const sa = opts.delta !== undefined && opts.delta < 1 ? m.discountedA : m.totalA / Math.max(1, m.rounds);
        const sb = opts.delta !== undefined && opts.delta < 1 ? m.discountedB : m.totalB / Math.max(1, m.rounds);
        matrix[i][j] += sa / reps;
        if (i !== j) matrix[j][i] += sb / reps;
        totals[i] += sa;
        games[i]++;
        coop[i] += m.movesA.filter((x) => x === 'C').length / Math.max(1, m.rounds);
        if (i !== j) {
          totals[j] += sb;
          games[j]++;
          coop[j] += m.movesB.filter((x) => x === 'C').length / Math.max(1, m.rounds);
        }
      }
  }
  const rows = strats
    .map((s, i) => ({ id: s.id, name: s.name, total: totals[i], average: totals[i] / Math.max(1, games[i]), cooperationRate: coop[i] / Math.max(1, games[i]) }))
    .sort((x, y) => y.average - x.average);
  return { rows, matrix };
}
