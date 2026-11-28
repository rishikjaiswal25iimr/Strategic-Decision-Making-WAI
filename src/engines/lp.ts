/**
 * Small dense two-phase simplex solver (Bland's anti-cycling rule).
 * Intended for the modest LPs used in the app (Core / least-core with ≤ 6 players
 * ⇒ ≤ 63 constraints). Minimises c·x subject to rows `A x (op) b`.
 * Variables are non-negative unless listed in `free`.
 */
export type Op = '<=' | '>=' | '=';
export interface LPProblem {
  c: number[];
  A: number[][];
  b: number[];
  ops: Op[];
  free?: boolean[];
}
export type LPResult =
  | { status: 'optimal'; x: number[]; value: number }
  | { status: 'infeasible' }
  | { status: 'unbounded' };

const TOL = 1e-9;

export function solveLP(p: LPProblem): LPResult {
  const nOrig = p.c.length;
  const free = p.free ?? new Array(nOrig).fill(false);
  // Column mapping for free-variable splitting x = x⁺ − x⁻
  const colMap: { pos: number; neg: number }[] = [];
  let nv = 0;
  for (let j = 0; j < nOrig; j++) {
    if (free[j]) {
      colMap.push({ pos: nv, neg: nv + 1 });
      nv += 2;
    } else {
      colMap.push({ pos: nv, neg: -1 });
      nv += 1;
    }
  }
  const m = p.A.length;
  const rows: number[][] = [];
  const ops: Op[] = [];
  const rhs: number[] = [];
  for (let i = 0; i < m; i++) {
    const r = new Array(nv).fill(0);
    for (let j = 0; j < nOrig; j++) {
      const a = p.A[i][j] ?? 0;
      r[colMap[j].pos] += a;
      if (colMap[j].neg >= 0) r[colMap[j].neg] -= a;
    }
    let op = p.ops[i];
    let bi = p.b[i];
    if (bi < 0) {
      for (let j = 0; j < nv; j++) r[j] = -r[j];
      bi = -bi;
      op = op === '<=' ? '>=' : op === '>=' ? '<=' : '=';
    }
    rows.push(r);
    ops.push(op);
    rhs.push(bi);
  }
  // Count extra columns
  let nSlack = 0;
  let nArt = 0;
  for (const op of ops) {
    if (op === '<=') nSlack++;
    else if (op === '>=') {
      nSlack++;
      nArt++;
    } else nArt++;
  }
  const N = nv + nSlack + nArt;
  const T: number[][] = [];
  const basis: number[] = [];
  let sIdx = nv;
  let aIdx = nv + nSlack;
  const artCols: number[] = [];
  for (let i = 0; i < m; i++) {
    const row = new Array(N + 1).fill(0);
    for (let j = 0; j < nv; j++) row[j] = rows[i][j];
    row[N] = rhs[i];
    if (ops[i] === '<=') {
      row[sIdx] = 1;
      basis.push(sIdx);
      sIdx++;
    } else if (ops[i] === '>=') {
      row[sIdx] = -1;
      sIdx++;
      row[aIdx] = 1;
      basis.push(aIdx);
      artCols.push(aIdx);
      aIdx++;
    } else {
      row[aIdx] = 1;
      basis.push(aIdx);
      artCols.push(aIdx);
      aIdx++;
    }
    T.push(row);
  }
  const isArt = new Array(N).fill(false);
  for (const a of artCols) isArt[a] = true;

  const pivot = (r: number, c: number) => {
    const pr = T[r];
    const pv = pr[c];
    for (let j = 0; j <= N; j++) pr[j] /= pv;
    for (let i = 0; i < T.length; i++) {
      if (i === r) continue;
      const f = T[i][c];
      if (Math.abs(f) > 0) {
        const row = T[i];
        for (let j = 0; j <= N; j++) row[j] -= f * pr[j];
      }
    }
    basis[r] = c;
  };

  /** Run simplex minimising cost vector over allowed columns. Returns false if unbounded. */
  const runSimplex = (cost: number[], allowed: (j: number) => boolean): boolean => {
    for (let iter = 0; iter < 5000; iter++) {
      // reduced costs
      let enter = -1;
      for (let j = 0; j < N; j++) {
        if (!allowed(j)) continue;
        if (basis.includes(j)) continue;
        let rc = cost[j];
        for (let i = 0; i < T.length; i++) rc -= cost[basis[i]] * T[i][j];
        if (rc < -TOL) {
          enter = j; // Bland: first improving column
          break;
        }
      }
      if (enter < 0) return true;
      let leave = -1;
      let best = Infinity;
      for (let i = 0; i < T.length; i++) {
        const a = T[i][enter];
        if (a > TOL) {
          const ratio = T[i][N] / a;
          if (ratio < best - TOL || (Math.abs(ratio - best) <= TOL && leave >= 0 && basis[i] < basis[leave])) {
            best = ratio;
            leave = i;
          }
        }
      }
      if (leave < 0) return false;
      pivot(leave, enter);
    }
    return true;
  };

  // Phase 1
  if (artCols.length) {
    const cost1 = new Array(N).fill(0);
    for (const a of artCols) cost1[a] = 1;
    runSimplex(cost1, () => true);
    let infeas = 0;
    for (let i = 0; i < T.length; i++) if (isArt[basis[i]]) infeas += T[i][N];
    if (infeas > 1e-7) return { status: 'infeasible' };
    // Drive remaining artificial variables out of the basis
    for (let i = T.length - 1; i >= 0; i--) {
      if (!isArt[basis[i]]) continue;
      let col = -1;
      for (let j = 0; j < N; j++) if (!isArt[j] && Math.abs(T[i][j]) > TOL) {
        col = j;
        break;
      }
      if (col >= 0) pivot(i, col);
      else {
        T.splice(i, 1);
        basis.splice(i, 1);
      }
    }
  }
  // Phase 2
  const cost2 = new Array(N).fill(0);
  for (let j = 0; j < nOrig; j++) {
    cost2[colMap[j].pos] += p.c[j];
    if (colMap[j].neg >= 0) cost2[colMap[j].neg] -= p.c[j];
  }
  const ok = runSimplex(cost2, (j) => !isArt[j]);
  if (!ok) return { status: 'unbounded' };
  const xs = new Array(N).fill(0);
  for (let i = 0; i < T.length; i++) xs[basis[i]] = T[i][N];
  const x = colMap.map((cm) => xs[cm.pos] - (cm.neg >= 0 ? xs[cm.neg] : 0));
  const value = p.c.reduce((a, cj, j) => a + cj * x[j], 0);
  return { status: 'optimal', x, value };
}
