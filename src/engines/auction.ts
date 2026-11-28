import { RNG } from './rng';

/**
 * Procurement (reverse) auctions: the buyer purchases from the LOWEST bidder.
 * Independent private costs, risk-neutral suppliers, costs i.i.d. Uniform[cLo, cHi].
 *
 * First-price (pay-as-bid) reverse auction — symmetric BNE bid:
 *   b(c) = c + (cHi − c) / n          (bid shading above cost)
 * Second-price (Vickrey) reverse auction — winner is paid the second-lowest bid;
 *   bidding one's true cost is weakly dominant.
 * Revenue (cost) equivalence: expected payment in both formats = E[2nd lowest cost]
 *   = cLo + 2(cHi − cLo)/(n + 1).
 * A reserve price r (maximum acceptable price) excludes suppliers with cost > r.
 */
export function firstPriceReverseBid(cost: number, n: number, _cLo: number, cHi: number, reserve?: number): number {
  if (n <= 1) return reserve ?? cHi; // a lone bidder bids the buyer's maximum
  const top = reserve !== undefined ? Math.min(reserve, cHi) : cHi;
  // With a binding reserve r: b(c) = c + (r − c)·((cHi − r)/(cHi − c))^{n−1}... we use the standard
  // closed form for the no-reserve case and cap at the reserve (an approximation documented in-app).
  const b = cost + (cHi - cost) / n;
  return Math.min(Math.max(cost, b), top);
}
export function expectedSecondLowest(n: number, cLo: number, cHi: number): number {
  return cLo + (2 * (cHi - cLo)) / (n + 1);
}
export function expectedLowest(n: number, cLo: number, cHi: number): number {
  return cLo + (cHi - cLo) / (n + 1);
}

export interface ReverseAuctionOutcome {
  winner: number | null;
  pricePaid: number | null;
  bids: (number | null)[]; // null = did not bid (cost above reserve)
}
export function runReverseAuction(format: 'first' | 'second', costs: number[], cLo: number, cHi: number, reserve?: number): ReverseAuctionOutcome {
  const n = costs.length;
  const bids = costs.map((c) => (reserve !== undefined && c > reserve ? null : format === 'first' ? firstPriceReverseBid(c, n, cLo, cHi, reserve) : c));
  const valid = bids.map((b, i) => [b, i] as [number | null, number]).filter((x): x is [number, number] => x[0] !== null).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (!valid.length) return { winner: null, pricePaid: null, bids };
  const winner = valid[0][1];
  let pricePaid: number;
  if (format === 'first') pricePaid = valid[0][0];
  else pricePaid = valid.length > 1 ? valid[1][0] : reserve ?? valid[0][0];
  return { winner, pricePaid, bids };
}

/** Monte Carlo comparison of the two formats (demonstrates revenue equivalence & variance difference). */
export function simulateAuctionFormats(n: number, cLo: number, cHi: number, runs: number, seed: number) {
  const rng = new RNG(seed);
  const fp: number[] = [];
  const sp: number[] = [];
  for (let r = 0; r < runs; r++) {
    const costs = Array.from({ length: n }, () => rng.uniform(cLo, cHi));
    fp.push(runReverseAuction('first', costs, cLo, cHi).pricePaid ?? cHi);
    sp.push(runReverseAuction('second', costs, cLo, cHi).pricePaid ?? cHi);
  }
  return { firstPrice: fp, secondPrice: sp, theory: expectedSecondLowest(n, cLo, cHi) };
}

/* ---------------- Keynes beauty contest / guess-2/3-of-the-average ---------------- */
/** Level-k guesses: level 0 guesses 50 on average; level k best-responds to level k−1. */
export function levelKGuess(k: number, factor = 2 / 3, level0 = 50): number {
  return level0 * factor ** k;
}
export function beautyContest(levelShares: number[], factor: number, seed: number, players = 100) {
  const rng = new RNG(seed);
  const guesses: { level: number; guess: number }[] = [];
  for (let p = 0; p < players; p++) {
    const level = rng.weighted(levelShares);
    const base = level === 0 ? rng.uniform(0, 100) : levelKGuess(level, factor);
    guesses.push({ level, guess: Math.min(100, Math.max(0, base + (level === 0 ? 0 : rng.normal(0, 2)))) });
  }
  const avg = guesses.reduce((s, g) => s + g.guess, 0) / players;
  const target = factor * avg;
  return { guesses, average: avg, target, nashEquilibrium: 0 };
}
