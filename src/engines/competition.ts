
/* ---------------------------------------------------------------------------
 * COURNOT: inverse demand P = max(0, a − bQ), constant marginal costs,
 * optional capacity limits. Quantities are non-negative.
 * ------------------------------------------------------------------------- */
export interface CournotParams {
  a: number;
  b: number;
  costs: number[];
  capacities?: number[]; // Infinity if absent
  fixedCosts?: number[];
}

export function price(a: number, b: number, Q: number): number {
  return Math.max(0, a - b * Q);
}

export function cournotProfit(p: CournotParams, q: number[], i: number): number {
  const Q = q.reduce((s, x) => s + x, 0);
  return (price(p.a, p.b, Q) - p.costs[i]) * q[i] - (p.fixedCosts?.[i] ?? 0);
}

/** Best response of firm i to rivals' total output Qminus (capacity-aware). */
export function cournotBestResponse(p: CournotParams, i: number, Qminus: number): number {
  const cap = p.capacities?.[i] ?? Infinity;
  const q = (p.a - p.costs[i] - p.b * Qminus) / (2 * p.b);
  return Math.min(cap, Math.max(0, q));
}

export interface CournotEq {
  q: number[];
  Q: number;
  P: number;
  profits: number[];
  binding: ('none' | 'zero' | 'capacity')[];
  converged: boolean;
}

/**
 * Exact Cournot–Nash equilibrium with non-negativity and capacity constraints,
 * found with an active-set method on the linear best-response system.
 */
export function cournotEquilibrium(p: CournotParams): CournotEq {
  const n = p.costs.length;
  const cap = (i: number) => p.capacities?.[i] ?? Infinity;
  const fixed: (null | number)[] = new Array(n).fill(null); // null = interior
  let q = new Array(n).fill(0);
  let converged = false;
  for (let iter = 0; iter < 100; iter++) {
    const F = [...Array(n).keys()].filter((i) => fixed[i] === null);
    const Qfix = [...Array(n).keys()].filter((i) => fixed[i] !== null).reduce((s, i) => s + (fixed[i] as number), 0);
    const m = F.length;
    const SF = m ? (F.reduce((s, i) => s + (p.a - p.costs[i]), 0) - m * p.b * Qfix) / (p.b * (m + 1)) : 0;
    q = q.map((_, i) => (fixed[i] === null ? (p.a - p.costs[i] - p.b * Qfix) / p.b - SF : (fixed[i] as number)));
    let changed = false;
    // fix violators
    for (const i of F) {
      if (q[i] < -1e-12) {
        fixed[i] = 0;
        changed = true;
      } else if (q[i] > cap(i) + 1e-12) {
        fixed[i] = cap(i);
        changed = true;
      }
    }
    if (changed) continue;
    // release fixed firms whose best response is now strictly interior
    for (let i = 0; i < n; i++) {
      if (fixed[i] === null) continue;
      const Qm = q.reduce((s, x, j) => (j === i ? s : s + x), 0);
      const raw = (p.a - p.costs[i] - p.b * Qm) / (2 * p.b);
      if ((fixed[i] === 0 && raw > 1e-9) || (fixed[i] === cap(i) && raw < cap(i) - 1e-9)) {
        fixed[i] = null;
        changed = true;
        break;
      }
    }
    if (!changed) {
      converged = true;
      break;
    }
  }
  // Safety net: verify best responses; fall back to damped best-response iteration
  const isEq = () => q.every((qi, i) => Math.abs(cournotBestResponse(p, i, q.reduce((s, x, j) => (j === i ? s : s + x), 0)) - qi) < 1e-6);
  if (!converged || !isEq()) {
    for (let k = 0; k < 5000; k++) {
      const nq = q.map((qi, i) => 0.5 * qi + 0.5 * cournotBestResponse(p, i, q.reduce((s, x, j) => (j === i ? s : s + x), 0)));
      q = nq;
    }
    converged = isEq();
  }
  q = q.map((x, i) => Math.min(cap(i), Math.max(0, x)));
  const Q = q.reduce((s, x) => s + x, 0);
  const P = price(p.a, p.b, Q);
  return {
    q,
    Q,
    P,
    profits: q.map((_, i) => cournotProfit(p, q, i)),
    binding: q.map((x, i) => (x <= 1e-9 ? 'zero' : x >= cap(i) - 1e-9 ? 'capacity' : 'none')),
    converged,
  };
}

/** Joint-profit-maximising (monopoly/cartel) output for the given cost set: lowest-cost firm produces. */
export function monopolyBenchmark(a: number, b: number, c: number): { Q: number; P: number; profit: number } {
  const Q = Math.max(0, (a - c) / (2 * b));
  const P = price(a, b, Q);
  return { Q, P, profit: (P - c) * Q };
}
/** Perfect competition benchmark: P = c. */
export function competitiveBenchmark(a: number, b: number, c: number): { Q: number; P: number } {
  return { Q: Math.max(0, (a - c) / b), P: c };
}

/* ---------------------------------------------------------------------------
 * CLASSICAL BERTRAND: homogeneous product, unlimited capacity, simultaneous prices.
 * Lowest price takes the whole market; ties split equally.
 * Demand Q = max(0, (a − P)/b).
 * ------------------------------------------------------------------------- */
export function bertrandHomogeneousOutcome(a: number, b: number, prices: number[], costs: number[]) {
  const pmin = Math.min(...prices);
  const winners = prices.map((p, i) => (Math.abs(p - pmin) < 1e-9 ? i : -1)).filter((i) => i >= 0);
  const Q = Math.max(0, (a - pmin) / b);
  const q = prices.map((_, i) => (winners.includes(i) ? Q / winners.length : 0));
  return { q, P: pmin, profits: q.map((qi, i) => (prices[i] - costs[i]) * qi), winners };
}

/**
 * Bertrand–Nash equilibrium (continuous prices) for two firms.
 * Equal costs: p1 = p2 = c (zero profit: the "Bertrand paradox").
 * Unequal costs (c1 < c2): low-cost firm prices at (just under) min(c2, monopoly price)
 * and serves the market; the high-cost firm prices at its cost and sells nothing.
 */
export function bertrandHomogeneousEquilibrium(a: number, b: number, c1: number, c2: number) {
  if (Math.abs(c1 - c2) < 1e-9) return { prices: [c1, c2], profits: [0, 0], note: 'Equal costs: both firms price at marginal cost and earn zero economic profit.' };
  const lowIdx = c1 < c2 ? 0 : 1;
  const cl = Math.min(c1, c2);
  const ch = Math.max(c1, c2);
  const pm = (a + cl) / 2;
  const pl = Math.min(ch, pm);
  const Q = Math.max(0, (a - pl) / b);
  const prices = lowIdx === 0 ? [pl, ch] : [ch, pl];
  const profits = lowIdx === 0 ? [(pl - cl) * Q, 0] : [0, (pl - cl) * Q];
  return {
    prices,
    profits,
    note: pm < ch ? 'The low-cost firm can charge its unconstrained monopoly price and still undercut its rival.' : 'The low-cost firm limit-prices at (just below) the rival\'s marginal cost and serves the whole market.',
  };
}

/** Discrete-tick undercutting dynamics (for illustrating convergence to P ≈ MC). */
export function bertrandUndercutPath(start: number, costs: [number, number], tick: number, rounds: number) {
  const path: { round: number; p1: number; p2: number }[] = [];
  let p1 = start;
  let p2 = start;
  for (let r = 0; r < rounds; r++) {
    path.push({ round: r + 1, p1, p2 });
    // firm 1 best-responds to p2: undercut by a tick if still above its cost, else price at cost
    const np1 = p2 - tick >= costs[0] + 1e-9 ? p2 - tick : Math.max(costs[0], p2 <= costs[0] ? costs[0] : p2);
    const np2 = np1 - tick >= costs[1] + 1e-9 ? np1 - tick : Math.max(costs[1], np1 <= costs[1] ? costs[1] : np1);
    if (Math.abs(np1 - p1) < 1e-9 && Math.abs(np2 - p2) < 1e-9) break;
    p1 = np1;
    p2 = np2;
  }
  return path;
}

/* ---------------------------------------------------------------------------
 * DIFFERENTIATED BERTRAND (multinomial logit with an outside option).
 * utility_i = alpha_i − lambda · p_i; share_i = e^{u_i} / (1 + Σ e^{u_j}).
 * Sales_i = min(M · share_i, K_i)   (excess demand is lost — a simplification).
 * Optional: units above in-house capacity `inHouse_i` (up to K_i) cost an extra premium.
 * ------------------------------------------------------------------------- */
export interface LogitParams {
  M: number; // potential market size
  lambda: number; // price sensitivity (per price unit)
  alphas: number[]; // quality + brand appeal
  costs: number[];
  capacities?: number[]; // maximum sales (Infinity if absent)
  inHouse?: number[]; // in-house capacity; units beyond it cost `premiums`
  premiums?: number[];
}

export function logitShares(p: LogitParams, prices: number[]): number[] {
  const ex = prices.map((pr, i) => Math.exp(p.alphas[i] - p.lambda * pr));
  const den = 1 + ex.reduce((s, x) => s + x, 0);
  return ex.map((x) => x / den);
}
export function logitSales(p: LogitParams, prices: number[]): { demand: number[]; sales: number[]; shares: number[] } {
  const shares = logitShares(p, prices);
  const demand = shares.map((s) => s * p.M);
  const sales = demand.map((d, i) => Math.min(d, p.capacities?.[i] ?? Infinity));
  return { demand, sales, shares };
}
function unitProfit(p: LogitParams, i: number, price: number, demand: number): number {
  const sales = Math.min(demand, p.capacities?.[i] ?? Infinity);
  const inH = p.inHouse?.[i] ?? Infinity;
  const out = Math.max(0, sales - inH);
  return (price - p.costs[i]) * sales - (p.premiums?.[i] ?? 0) * out;
}
export function logitProfit(p: LogitParams, prices: number[], i: number): number {
  const { demand } = logitSales(p, prices);
  return unitProfit(p, i, prices[i], demand[i]);
}

/**
 * Exact best response of firm i given rivals' prices.
 * Profit is piecewise in price (capacity kinks); within each piece (p − m)·s(p) is
 * quasi-concave, so the optimum is an interior FOC solution λ(p − m)(1 − s) = 1 or a kink.
 */
export function logitBestResponse(p: LogitParams, prices: number[], i: number, pMax?: number): number {
  const lam = p.lambda;
  const a = p.alphas[i];
  const c = p.costs[i];
  const hi = pMax ?? c + 50 / lam;
  let E = 0;
  for (let j = 0; j < prices.length; j++) if (j !== i) E += Math.exp(p.alphas[j] - lam * prices[j]);
  const share = (pr: number) => {
    const e = Math.exp(a - lam * pr);
    return e / (1 + E + e);
  };
  const demandAt = (pr: number) => p.M * share(pr);
  const focOpt = (m: number) => {
    // g(p) = λ(p − m)(1 − s(p)) − 1 is increasing in p
    let lo = m;
    let up = m + 50 / lam;
    for (let k = 0; k < 80; k++) {
      const mid = 0.5 * (lo + up);
      if (lam * (mid - m) * (1 - share(mid)) - 1 > 0) up = mid;
      else lo = mid;
    }
    return 0.5 * (lo + up);
  };
  const priceForDemand = (K: number) => {
    if (!(K < p.M) || K <= 0) return -Infinity;
    const e = (K * (1 + E)) / (p.M - K);
    return (a - Math.log(e)) / lam;
  };
  const cands = [focOpt(c)];
  const prem = p.premiums?.[i] ?? 0;
  if (prem > 0) cands.push(focOpt(c + prem));
  const capT = p.capacities?.[i] ?? Infinity;
  const capI = p.inHouse?.[i] ?? Infinity;
  if (Number.isFinite(capT)) cands.push(priceForDemand(capT));
  if (Number.isFinite(capI)) cands.push(priceForDemand(capI));
  let best = c;
  let bv = -Infinity;
  for (const raw of cands) {
    if (!Number.isFinite(raw)) continue;
    const pr = Math.min(hi, Math.max(c, raw));
    const v = unitProfit(p, i, pr, demandAt(pr));
    if (v > bv + 1e-12) {
      bv = v;
      best = pr;
    }
  }
  return best;
}
export function logitEquilibrium(p: LogitParams, start?: number[]): { prices: number[]; profits: number[]; shares: number[]; sales: number[]; converged: boolean } {
  const pr = start ? start.slice() : p.costs.map((c) => c + 1 / p.lambda);
  let converged = false;
  for (let it = 0; it < 500; it++) {
    let maxd = 0;
    for (let i = 0; i < pr.length; i++) {
      const br = logitBestResponse(p, pr, i);
      maxd = Math.max(maxd, Math.abs(br - pr[i]));
      pr[i] = br;
    }
    if (maxd < 1e-7) {
      converged = true;
      break;
    }
  }
  const { sales, shares } = logitSales(p, pr);
  return { prices: pr, profits: pr.map((_, i) => logitProfit(p, pr, i)), shares, sales, converged };
}
