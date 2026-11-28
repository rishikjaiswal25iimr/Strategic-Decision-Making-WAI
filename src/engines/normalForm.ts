/**
 * Two-player normal-form (matrix) games.
 * payoffs[i][j] = [row player's payoff, column player's payoff]
 * when Row plays strategy i and Column plays strategy j.
 */
export type Payoff2 = [number, number];
export interface MatrixGame {
  rowLabels: string[];
  colLabels: string[];
  payoffs: Payoff2[][];
  rowPlayer?: string;
  colPlayer?: string;
}

const TOL = 1e-9;

export function rowBestResponses(g: MatrixGame, j: number): number[] {
  let best = -Infinity;
  for (let i = 0; i < g.rowLabels.length; i++) best = Math.max(best, g.payoffs[i][j][0]);
  return g.rowLabels.map((_, i) => i).filter((i) => g.payoffs[i][j][0] >= best - TOL);
}
export function colBestResponses(g: MatrixGame, i: number): number[] {
  let best = -Infinity;
  for (let j = 0; j < g.colLabels.length; j++) best = Math.max(best, g.payoffs[i][j][1]);
  return g.colLabels.map((_, j) => j).filter((j) => g.payoffs[i][j][1] >= best - TOL);
}

export interface PureNE {
  row: number;
  col: number;
  payoff: Payoff2;
}
export function pureNash(g: MatrixGame): PureNE[] {
  const out: PureNE[] = [];
  for (let i = 0; i < g.rowLabels.length; i++)
    for (let j = 0; j < g.colLabels.length; j++) {
      if (rowBestResponses(g, j).includes(i) && colBestResponses(g, i).includes(j)) out.push({ row: i, col: j, payoff: g.payoffs[i][j] });
    }
  return out;
}

/** Is row strategy a strictly dominated by b (within the given surviving columns)? */
function rowStrictlyDominates(g: MatrixGame, b: number, a: number, cols: number[]): boolean {
  return cols.every((j) => g.payoffs[b][j][0] > g.payoffs[a][j][0] + TOL);
}
function colStrictlyDominates(g: MatrixGame, b: number, a: number, rows: number[]): boolean {
  return rows.every((i) => g.payoffs[i][b][1] > g.payoffs[i][a][1] + TOL);
}

export interface Dominance {
  rowDominant: number | null;
  colDominant: number | null;
  rowDominated: { strategy: number; by: number }[];
  colDominated: { strategy: number; by: number }[];
}
export function dominance(g: MatrixGame): Dominance {
  const rows = g.rowLabels.map((_, i) => i);
  const cols = g.colLabels.map((_, j) => j);
  const rowDominated: Dominance['rowDominated'] = [];
  const colDominated: Dominance['colDominated'] = [];
  for (const a of rows) for (const b of rows) if (a !== b && rowStrictlyDominates(g, b, a, cols)) {
    rowDominated.push({ strategy: a, by: b });
    break;
  }
  for (const a of cols) for (const b of cols) if (a !== b && colStrictlyDominates(g, b, a, rows)) {
    colDominated.push({ strategy: a, by: b });
    break;
  }
  const rowDominant = rows.find((b) => rows.every((a) => a === b || rowStrictlyDominates(g, b, a, cols)));
  const colDominant = cols.find((b) => cols.every((a) => a === b || colStrictlyDominates(g, b, a, rows)));
  return {
    rowDominant: rows.length > 1 && rowDominant !== undefined ? rowDominant : null,
    colDominant: cols.length > 1 && colDominant !== undefined ? colDominant : null,
    rowDominated,
    colDominated,
  };
}

export interface IEDSStep {
  player: 'row' | 'col';
  removed: number;
  dominatedBy: number;
}
/** Iterated elimination of strictly dominated (pure) strategies. */
export function iteratedElimination(g: MatrixGame): { steps: IEDSStep[]; rows: number[]; cols: number[] } {
  let rows = g.rowLabels.map((_, i) => i);
  let cols = g.colLabels.map((_, j) => j);
  const steps: IEDSStep[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const a of rows) {
      const b = rows.find((x) => x !== a && rowStrictlyDominates(g, x, a, cols));
      if (b !== undefined) {
        steps.push({ player: 'row', removed: a, dominatedBy: b });
        rows = rows.filter((x) => x !== a);
        changed = true;
        break;
      }
    }
    if (changed) continue;
    for (const a of cols) {
      const b = cols.find((x) => x !== a && colStrictlyDominates(g, x, a, rows));
      if (b !== undefined) {
        steps.push({ player: 'col', removed: a, dominatedBy: b });
        cols = cols.filter((x) => x !== a);
        changed = true;
        break;
      }
    }
  }
  return { steps, rows, cols };
}

export type MixedResult =
  | { kind: 'interior'; p: number; q: number; rowValue: number; colValue: number }
  | { kind: 'none'; reason: string }
  | { kind: 'degenerate'; reason: string };

/**
 * Fully mixed equilibrium of a 2×2 game via the indifference principle.
 * p = Pr(Row plays strategy 0), q = Pr(Column plays strategy 0).
 * Only reported when both probabilities lie strictly inside (0, 1).
 */
export function mixed2x2(g: MatrixGame): MixedResult {
  if (g.rowLabels.length !== 2 || g.colLabels.length !== 2) return { kind: 'none', reason: 'Closed-form mixing implemented for 2×2 games only.' };
  const A = g.payoffs.map((r) => r.map((c) => c[0]));
  const B = g.payoffs.map((r) => r.map((c) => c[1]));
  // Column's q makes Row indifferent: q*A00 + (1-q)*A01 = q*A10 + (1-q)*A11
  const dq = A[0][0] - A[0][1] - A[1][0] + A[1][1];
  // Row's p makes Column indifferent: p*B00 + (1-p)*B10 = p*B01 + (1-p)*B11
  const dp = B[0][0] - B[1][0] - B[0][1] + B[1][1];
  if (Math.abs(dq) < TOL || Math.abs(dp) < TOL)
    return { kind: 'degenerate', reason: 'A player is indifferent in a way that gives a continuum (or no) mixed equilibria; the indifference equation has no unique solution.' };
  const q = (A[1][1] - A[0][1]) / dq;
  const p = (B[1][1] - B[1][0]) / dp;
  if (q <= TOL || q >= 1 - TOL || p <= TOL || p >= 1 - TOL)
    return { kind: 'none', reason: 'The indifference conditions give probabilities outside (0, 1), so no fully mixed equilibrium exists. Equilibrium play is in pure strategies.' };
  const rowValue = q * A[0][0] + (1 - q) * A[0][1];
  const colValue = p * B[0][0] + (1 - p) * B[1][0];
  return { kind: 'interior', p, q, rowValue, colValue };
}

export function expectedPayoffs(g: MatrixGame, rowMix: number[], colMix: number[]): Payoff2 {
  let r = 0;
  let c = 0;
  for (let i = 0; i < rowMix.length; i++)
    for (let j = 0; j < colMix.length; j++) {
      r += rowMix[i] * colMix[j] * g.payoffs[i][j][0];
      c += rowMix[i] * colMix[j] * g.payoffs[i][j][1];
    }
  return [r, c];
}

/** Classify a symmetric 2×2 game with labels [Cooperate, Defect]. */
export function isPrisonersDilemma(g: MatrixGame): boolean {
  if (g.rowLabels.length !== 2 || g.colLabels.length !== 2) return false;
  const R = g.payoffs[0][0][0];
  const S = g.payoffs[0][1][0];
  const T = g.payoffs[1][0][0];
  const P = g.payoffs[1][1][0];
  return T > R && R > P && P > S;
}

export function paretoOptimalCells(g: MatrixGame): [number, number][] {
  const cells: [number, number][] = [];
  for (let i = 0; i < g.rowLabels.length; i++) for (let j = 0; j < g.colLabels.length; j++) cells.push([i, j]);
  return cells.filter(([i, j]) => {
    const [a, b] = g.payoffs[i][j];
    return !cells.some(([k, l]) => {
      const [c, d] = g.payoffs[k][l];
      return c >= a - TOL && d >= b - TOL && (c > a + TOL || d > b + TOL);
    });
  });
}
