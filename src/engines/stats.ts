export const EPS = 1e-9;

export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}
export function mean(xs: readonly number[]): number {
  return xs.length ? sum(xs) / xs.length : 0;
}
/** Sample standard deviation (n − 1 denominator). */
export function stdev(xs: readonly number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) s += (x - m) ** 2;
  return Math.sqrt(s / (xs.length - 1));
}
/** Linear-interpolated percentile, p in [0, 100]. */
export function percentile(xs: readonly number[], p: number): number {
  if (!xs.length) return 0;
  const a = xs.slice().sort((x, y) => x - y);
  const idx = (Math.min(100, Math.max(0, p)) / 100) * (a.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return a[lo] + (a[hi] - a[lo]) * (idx - lo);
}
export function median(xs: readonly number[]): number {
  return percentile(xs, 50);
}
export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
export function round(x: number, d = 2): number {
  const f = 10 ** d;
  return Math.round(x * f) / f;
}
export function approxEq(a: number, b: number, tol = 1e-6): boolean {
  return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
}

export interface Summary {
  n: number;
  mean: number;
  median: number;
  sd: number;
  min: number;
  max: number;
  p5: number;
  p25: number;
  p75: number;
  p95: number;
}
export function summarize(xs: readonly number[]): Summary {
  return {
    n: xs.length,
    mean: mean(xs),
    median: median(xs),
    sd: stdev(xs),
    min: xs.length ? Math.min(...xs) : 0,
    max: xs.length ? Math.max(...xs) : 0,
    p5: percentile(xs, 5),
    p25: percentile(xs, 25),
    p75: percentile(xs, 75),
    p95: percentile(xs, 95),
  };
}

export interface Bin {
  x0: number;
  x1: number;
  mid: number;
  count: number;
  share: number;
}
export function histogram(xs: readonly number[], bins = 24, lo?: number, hi?: number): Bin[] {
  if (!xs.length) return [];
  let a = lo ?? Math.min(...xs);
  let b = hi ?? Math.max(...xs);
  if (Math.abs(b - a) < EPS) {
    a -= 0.5;
    b += 0.5;
  }
  const w = (b - a) / bins;
  const out: Bin[] = Array.from({ length: bins }, (_, i) => ({ x0: a + i * w, x1: a + (i + 1) * w, mid: a + (i + 0.5) * w, count: 0, share: 0 }));
  for (const x of xs) {
    let i = Math.floor((x - a) / w);
    if (i >= bins) i = bins - 1;
    if (i < 0) i = 0;
    out[i].count++;
  }
  for (const o of out) o.share = o.count / xs.length;
  return out;
}

/** Golden-section maximisation of a unimodal function on [lo, hi]. */
export function argmaxGolden(f: (x: number) => number, lo: number, hi: number, iters = 60): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < iters; i++) {
    if (fc < fd) {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    } else {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    }
  }
  const x = (a + b) / 2;
  // guard: compare with boundaries for non-interior optima
  const cands = [lo, x, hi];
  let best = x;
  let bv = -Infinity;
  for (const cnd of cands) {
    const v = f(cnd);
    if (v > bv + 1e-12) {
      bv = v;
      best = cnd;
    }
  }
  return best;
}
