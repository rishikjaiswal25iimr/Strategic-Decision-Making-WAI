import { solveLP, type Op } from './lp';

/**
 * Transferable-utility cooperative games in characteristic-function form.
 * A coalition is a bitmask over players 0..n−1; v[mask] is its value; v[0] = 0.
 */
export interface TUGame {
  n: number;
  players: string[];
  v: number[]; // length 2^n
}

const TOL = 1e-7;

export const fullMask = (n: number) => (1 << n) - 1;
export const members = (mask: number, n: number): number[] => [...Array(n).keys()].filter((i) => mask & (1 << i));
export const popcount = (m: number): number => {
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
};
export function coalitionName(mask: number, g: Pick<TUGame, 'n' | 'players'>, short = false): string {
  if (mask === 0) return '∅';
  const ms = members(mask, g.n).map((i) => (short ? g.players[i].charAt(0) : g.players[i]));
  return short ? ms.join('') : `{${ms.join(', ')}}`;
}

/** Build a game from a record like { "A": 100, "AB": 300, ... } using single-letter player keys. */
export function gameFromLetters(players: string[], letters: string[], values: Record<string, number>): TUGame {
  const n = players.length;
  const v = new Array(1 << n).fill(0);
  for (let m = 1; m < 1 << n; m++) {
    const key = members(m, n)
      .map((i) => letters[i])
      .join('');
    v[m] = values[key] ?? 0;
  }
  return { n, players, v };
}

const fact = (k: number): number => (k <= 1 ? 1 : k * fact(k - 1));

/** Exact Shapley value: φ_i = Σ_{S ∌ i} |S|!(n−|S|−1)!/n! · [v(S∪{i}) − v(S)]. */
export function shapley(g: TUGame): number[] {
  const { n, v } = g;
  const nf = fact(n);
  const phi = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const bit = 1 << i;
    for (let S = 0; S < 1 << n; S++) {
      if (S & bit) continue;
      const s = popcount(S);
      const w = (fact(s) * fact(n - s - 1)) / nf;
      phi[i] += w * (v[S | bit] - v[S]);
    }
  }
  return phi;
}

export interface OrderingRow {
  order: number[];
  marginals: number[]; // indexed by player
}
/** All n! arrival orders with each player's marginal contribution (n ≤ 6). */
export function orderings(g: TUGame): OrderingRow[] {
  const { n, v } = g;
  const out: OrderingRow[] = [];
  const perm = (arr: number[], rest: number[]) => {
    if (!rest.length) {
      const marg = new Array(n).fill(0);
      let S = 0;
      for (const i of arr) {
        marg[i] = v[S | (1 << i)] - v[S];
        S |= 1 << i;
      }
      out.push({ order: arr, marginals: marg });
      return;
    }
    rest.forEach((r, k) => perm([...arr, r], [...rest.slice(0, k), ...rest.slice(k + 1)]));
  };
  perm([], [...Array(n).keys()]);
  return out;
}

export const coalitionSum = (x: number[], mask: number): number => x.reduce((s, xi, i) => (mask & (1 << i) ? s + xi : s), 0);

export interface CoreCheck {
  efficient: boolean;
  efficiencyGap: number; // Σx − v(N)
  individuallyRational: boolean;
  irViolations: { player: number; shortfall: number }[];
  blocking: { mask: number; excess: number }[]; // coalitions S ≠ N with v(S) − x(S) > 0, sorted by excess desc
  inCore: boolean;
  maxExcess: number; // max over proper coalitions of v(S) − x(S)
  slacks: { mask: number; slack: number }[]; // x(S) − v(S) for every proper coalition
}
/** Check an allocation against efficiency, individual rationality and coalition rationality. */
export function checkCore(g: TUGame, x: number[]): CoreCheck {
  const N = fullMask(g.n);
  const total = x.reduce((a, b) => a + b, 0);
  const efficiencyGap = total - g.v[N];
  const irViolations: CoreCheck['irViolations'] = [];
  for (let i = 0; i < g.n; i++) {
    const sh = g.v[1 << i] - x[i];
    if (sh > TOL) irViolations.push({ player: i, shortfall: sh });
  }
  const blocking: CoreCheck['blocking'] = [];
  const slacks: CoreCheck['slacks'] = [];
  let maxExcess = -Infinity;
  for (let S = 1; S < N; S++) {
    const e = g.v[S] - coalitionSum(x, S);
    slacks.push({ mask: S, slack: -e });
    maxExcess = Math.max(maxExcess, e);
    if (e > TOL) blocking.push({ mask: S, excess: e });
  }
  blocking.sort((a, b) => b.excess - a.excess);
  const efficient = Math.abs(efficiencyGap) <= TOL * Math.max(1, Math.abs(g.v[N]));
  return {
    efficient,
    efficiencyGap,
    individuallyRational: irViolations.length === 0,
    irViolations,
    blocking,
    inCore: efficient && blocking.length === 0,
    maxExcess: g.n > 1 ? maxExcess : 0,
    slacks,
  };
}

export interface LeastCore {
  epsilon: number; // minimal max-excess; ≤ 0 ⇔ Core non-empty
  allocation: number[];
  coreNonEmpty: boolean;
}
/**
 * Least core via linear programming:
 *   min ε  s.t.  x(S) + ε ≥ v(S) for all ∅ ≠ S ⊊ N,  x(N) = v(N),  x, ε free.
 * The Core is non-empty iff the optimal ε ≤ 0. (Standard LP characterisation; equivalent to Bondareva–Shapley balancedness.)
 */
export function leastCore(g: TUGame): LeastCore {
  const n = g.n;
  const N = fullMask(n);
  if (n === 1) return { epsilon: 0, allocation: [g.v[1]], coreNonEmpty: true };
  const A: number[][] = [];
  const b: number[] = [];
  const ops: Op[] = [];
  for (let S = 1; S < N; S++) {
    const row = new Array(n + 1).fill(0);
    for (let i = 0; i < n; i++) if (S & (1 << i)) row[i] = 1;
    row[n] = 1;
    A.push(row);
    b.push(g.v[S]);
    ops.push('>=');
  }
  const eq = new Array(n + 1).fill(0);
  for (let i = 0; i < n; i++) eq[i] = 1;
  A.push(eq);
  b.push(g.v[N]);
  ops.push('=');
  const c = new Array(n + 1).fill(0);
  c[n] = 1;
  const res = solveLP({ c, A, b, ops, free: new Array(n + 1).fill(true) });
  if (res.status !== 'optimal') {
    // Should not happen (the problem is always feasible & bounded below); fall back gracefully.
    return { epsilon: Infinity, allocation: new Array(n).fill(g.v[N] / n), coreNonEmpty: false };
  }
  const eps = res.x[n];
  return { epsilon: eps, allocation: res.x.slice(0, n), coreNonEmpty: eps <= 1e-7 };
}

export function coreNonEmpty(g: TUGame): boolean {
  return leastCore(g).coreNonEmpty;
}

/** Find a Core allocation closest (in max-excess sense) — returns least-core point. */
export function coreAllocation(g: TUGame): number[] | null {
  const lc = leastCore(g);
  return lc.coreNonEmpty ? lc.allocation : null;
}

/* ------------------------- 3-player Core geometry ------------------------- */
type Pt = [number, number];
function clip(poly: Pt[], a: number, b: number, c: number): Pt[] {
  // keep points with a*x + b*y <= c
  const out: Pt[] = [];
  for (let k = 0; k < poly.length; k++) {
    const P = poly[k];
    const Q = poly[(k + 1) % poly.length];
    const fp = a * P[0] + b * P[1] - c;
    const fq = a * Q[0] + b * Q[1] - c;
    if (fp <= 1e-9) out.push(P);
    if ((fp < -1e-9 && fq > 1e-9) || (fp > 1e-9 && fq < -1e-9)) {
      const t = fp / (fp - fq);
      out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]);
    }
  }
  return out;
}
function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) if (!out.some((q) => Math.abs(q[0] - p[0]) < 1e-6 && Math.abs(q[1] - p[1]) < 1e-6)) out.push(p);
  return out;
}
/**
 * Core of a 3-player game as a polygon of allocations (x1, x2, x3), computed by
 * intersecting the efficiency plane with all coalition half-spaces.
 * Returns [] if the Core is empty.
 */
export function corePolygon3(g: TUGame): number[][] {
  if (g.n !== 3) return [];
  const V = g.v[7];
  const v = g.v;
  const big = Math.abs(V) * 10 + 1e4;
  let poly: Pt[] = [
    [-big, -big],
    [big, -big],
    [big, big],
    [-big, big],
  ];
  // x1 ≥ v1  → −x1 ≤ −v1
  poly = clip(poly, -1, 0, -v[1]);
  // x2 ≥ v2
  poly = clip(poly, 0, -1, -v[2]);
  // x3 ≥ v3 → V − x1 − x2 ≥ v3 → x1 + x2 ≤ V − v3
  poly = clip(poly, 1, 1, V - v[4]);
  // x1 + x2 ≥ v12
  poly = clip(poly, -1, -1, -v[3]);
  // x1 + x3 ≥ v13 → x2 ≤ V − v13
  poly = clip(poly, 0, 1, V - v[5]);
  // x2 + x3 ≥ v23 → x1 ≤ V − v23
  poly = clip(poly, 1, 0, V - v[6]);
  return dedupe(poly).map(([a, b]) => [a, b, V - a - b]);
}
/** Imputation triangle vertices (efficient + individually rational), or [] if Σ v_i > v(N). */
export function imputationTriangle3(g: TUGame): number[][] {
  const V = g.v[7];
  const [a, b, c] = [g.v[1], g.v[2], g.v[4]];
  if (a + b + c > V + 1e-9) return [];
  return [
    [V - b - c, b, c],
    [a, V - a - c, c],
    [a, b, V - a - b],
  ];
}

/* ------------------------- Properties & benchmarks ------------------------- */
export function isSuperadditive(g: TUGame): boolean {
  const N = fullMask(g.n);
  for (let S = 1; S < N; S++)
    for (let T = 1; T < N; T++) if ((S & T) === 0 && g.v[S | T] < g.v[S] + g.v[T] - TOL) return false;
  return true;
}
/** Convex (supermodular) games: Shapley value is guaranteed to lie in the Core. */
export function isConvex(g: TUGame): boolean {
  const N = fullMask(g.n);
  for (let S = 0; S <= N; S++) for (let T = 0; T <= N; T++) if (g.v[S | T] + g.v[S & T] < g.v[S] + g.v[T] - TOL) return false;
  return true;
}
export function dummyPlayers(g: TUGame): number[] {
  const out: number[] = [];
  for (let i = 0; i < g.n; i++) {
    const bit = 1 << i;
    let dummy = true;
    for (let S = 0; S < 1 << g.n; S++) if (!(S & bit) && Math.abs(g.v[S | bit] - g.v[S] - g.v[bit]) > TOL) dummy = false;
    if (dummy) out.push(i);
  }
  return out;
}
export function symmetricPairs(g: TUGame): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < g.n; i++)
    for (let j = i + 1; j < g.n; j++) {
      const bi = 1 << i;
      const bj = 1 << j;
      let sym = true;
      for (let S = 0; S < 1 << g.n; S++) if (!(S & bi) && !(S & bj) && Math.abs(g.v[S | bi] - g.v[S | bj]) > TOL) sym = false;
      if (sym) out.push([i, j]);
    }
  return out;
}
export function equalSplit(g: TUGame, mask = fullMask(g.n)): number[] {
  const ms = members(mask, g.n);
  return [...Array(g.n).keys()].map((i) => (ms.includes(i) ? g.v[mask] / ms.length : 0));
}
/** Split v(mask) proportionally to standalone values (equal split if all standalone values are 0). */
export function proportionalSplit(g: TUGame, mask = fullMask(g.n)): number[] {
  const ms = members(mask, g.n);
  const tot = ms.reduce((s, i) => s + Math.max(0, g.v[1 << i]), 0);
  if (tot <= TOL) return equalSplit(g, mask);
  return [...Array(g.n).keys()].map((i) => (ms.includes(i) ? (g.v[mask] * Math.max(0, g.v[1 << i])) / tot : 0));
}

/** Restrict the game to the members of `mask` (a sub-game with its own player indexing). */
export function subgame(g: TUGame, mask: number): { game: TUGame; index: number[] } {
  const idx = members(mask, g.n);
  const k = idx.length;
  const v = new Array(1 << k).fill(0);
  for (let m = 1; m < 1 << k; m++) {
    let big = 0;
    for (let t = 0; t < k; t++) if (m & (1 << t)) big |= 1 << idx[t];
    v[m] = g.v[big];
  }
  return { game: { n: k, players: idx.map((i) => g.players[i]), v }, index: idx };
}
/** Shapley value of the sub-game on `mask`, mapped back to full player indexing (0 for non-members). */
export function shapleyWithin(g: TUGame, mask: number): number[] {
  const { game, index } = subgame(g, mask);
  const phi = shapley(game);
  const out = new Array(g.n).fill(0);
  index.forEach((i, t) => (out[i] = phi[t]));
  return out;
}

/** Value-maximising coalition structure (partition of N) via subset DP. */
export function bestPartition(g: TUGame, universe = fullMask(g.n)): { value: number; parts: number[] } {
  const memo = new Map<number, { value: number; parts: number[] }>();
  const f = (mask: number): { value: number; parts: number[] } => {
    if (mask === 0) return { value: 0, parts: [] };
    const hit = memo.get(mask);
    if (hit) return hit;
    const low = mask & -mask;
    let best = { value: -Infinity, parts: [] as number[] };
    for (let sub = mask; sub; sub = (sub - 1) & mask) {
      if (!(sub & low)) continue;
      const rest = f(mask ^ sub);
      const val = g.v[sub] + rest.value;
      if (val > best.value + 1e-12) best = { value: val, parts: [sub, ...rest.parts] };
    }
    memo.set(mask, best);
    return best;
  };
  return f(universe);
}

/* ------------------------- Voting power ------------------------- */
export interface VotingGame {
  players: string[];
  weights: number[];
  quota: number;
}
export function votingAsTU(vg: VotingGame): TUGame {
  const n = vg.players.length;
  const v = new Array(1 << n).fill(0);
  for (let m = 1; m < 1 << n; m++) v[m] = coalitionSum(vg.weights, m) >= vg.quota - 1e-9 ? 1 : 0;
  return { n, players: vg.players, v };
}
/** Shapley–Shubik index = Shapley value of the simple (0/1) voting game; also returns pivot counts. */
export function shapleyShubik(vg: VotingGame): { index: number[]; pivots: number[]; orders: number } {
  const g = votingAsTU(vg);
  const index = shapley(g);
  const n = g.n;
  const orders = fact(n);
  return { index, pivots: index.map((x) => Math.round(x * orders)), orders };
}
/** Normalised Banzhaf index (for comparison). */
export function banzhaf(vg: VotingGame): number[] {
  const g = votingAsTU(vg);
  const n = g.n;
  const swings = new Array(n).fill(0);
  for (let S = 1; S < 1 << n; S++) {
    if (!g.v[S]) continue;
    for (let i = 0; i < n; i++) if (S & (1 << i) && !g.v[S ^ (1 << i)]) swings[i]++;
  }
  const tot = swings.reduce((a, b) => a + b, 0);
  return swings.map((s) => (tot ? s / tot : 0));
}
export function minimalWinningCoalitions(vg: VotingGame): number[] {
  const g = votingAsTU(vg);
  const out: number[] = [];
  for (let S = 1; S < 1 << g.n; S++) {
    if (!g.v[S]) continue;
    if (members(S, g.n).every((i) => !g.v[S ^ (1 << i)])) out.push(S);
  }
  return out;
}
