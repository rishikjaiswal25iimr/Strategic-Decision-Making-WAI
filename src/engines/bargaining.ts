/**
 * Bargaining benchmarks for a buyer–seller negotiation over a price with
 * transferable monetary surplus.
 * buyerMax  = buyer's reservation price (walk-away price, already reflects the buyer's BATNA)
 * sellerMin = seller's reservation price (walk-away price, reflects seller's BATNA / cost)
 */
export interface ZOPA {
  exists: boolean;
  low: number; // sellerMin
  high: number; // buyerMax
  surplus: number;
}
export function zopa(buyerMax: number, sellerMin: number): ZOPA {
  return { exists: buyerMax >= sellerMin - 1e-9, low: sellerMin, high: buyerMax, surplus: Math.max(0, buyerMax - sellerMin) };
}

/**
 * (Weighted) Nash Bargaining Solution: maximise (gB)^α (gS)^(1−α) with gB + gS = surplus.
 * ⇒ buyer gain = α·S, seller gain = (1−α)·S, price = buyerMax − α·S.
 * α is the buyer's bargaining weight (0.5 = symmetric NBS).
 */
export function nashBargainingPrice(buyerMax: number, sellerMin: number, buyerWeight = 0.5): { price: number; buyerGain: number; sellerGain: number; feasible: boolean } {
  const z = zopa(buyerMax, sellerMin);
  if (!z.exists) return { price: NaN, buyerGain: 0, sellerGain: 0, feasible: false };
  const a = Math.min(1, Math.max(0, buyerWeight));
  const buyerGain = a * z.surplus;
  return { price: buyerMax - buyerGain, buyerGain, sellerGain: z.surplus - buyerGain, feasible: true };
}

/** Generic two-party NBS over a fixed pie with disagreement payoffs d1, d2 (TU). */
export function nashBargainingSplit(pie: number, d1: number, d2: number, w1 = 0.5): { x1: number; x2: number; feasible: boolean } {
  const S = pie - d1 - d2;
  if (S < -1e-9) return { x1: d1, x2: d2, feasible: false };
  return { x1: d1 + w1 * S, x2: d2 + (1 - w1) * S, feasible: true };
}

/**
 * Rubinstein (1982) alternating-offers, infinite horizon, discount factors δ1 (proposer) and δ2 (responder).
 * SPNE: immediate agreement; proposer receives (1 − δ2)/(1 − δ1·δ2) of the pie.
 * Assumptions: fixed pie, perfect information, both players strictly impatient (δ < 1), no outside options.
 */
export function rubinsteinShare(deltaProposer: number, deltaResponder: number): { proposer: number; responder: number; valid: boolean } {
  const d1 = deltaProposer;
  const d2 = deltaResponder;
  if (!(d1 >= 0 && d1 < 1 && d2 >= 0 && d2 < 1)) return { proposer: NaN, responder: NaN, valid: false };
  const p = (1 - d2) / (1 - d1 * d2);
  return { proposer: p, responder: 1 - p, valid: true };
}

export interface FiniteBargainStep {
  round: number; // 1-based
  proposer: 0 | 1;
  proposerShare: number; // share of the (undiscounted) pie the proposer demands in that round's SPNE continuation
}
/**
 * Finite-horizon alternating offers solved by backward induction.
 * In round t (1..T) player `proposer` offers; the pie shrinks by the responder's discount each round.
 * If no agreement after round T both get 0. Player 0 proposes in odd rounds when `firstProposer` = 0.
 * Returns the equilibrium share of player 0 and the continuation table.
 */
export function finiteAlternatingOffers(T: number, delta0: number, delta1: number, firstProposer: 0 | 1 = 0): { share0: number; share1: number; steps: FiniteBargainStep[] } {
  // v[t] = share the proposer in round t obtains (as a share of the pie available in round t)
  const steps: FiniteBargainStep[] = [];
  let nextProposerShare = 1; // in the last round the proposer takes everything
  const proposerOf = (t: number): 0 | 1 => (((t - 1) % 2 === 0 ? firstProposer : 1 - firstProposer) as 0 | 1);
  const shares: number[] = new Array(T + 1).fill(0);
  shares[T] = 1;
  for (let t = T - 1; t >= 1; t--) {
    const responder = 1 - proposerOf(t);
    const dResp = responder === 0 ? delta0 : delta1;
    // responder accepts if offered ≥ what it gets as next-round proposer, discounted
    shares[t] = 1 - dResp * nextProposerShare;
    nextProposerShare = shares[t];
  }
  if (T >= 1) nextProposerShare = shares[1];
  for (let t = 1; t <= T; t++) steps.push({ round: t, proposer: proposerOf(t), proposerShare: shares[t] });
  const share0 = proposerOf(1) === 0 ? shares[1] : 1 - shares[1];
  return { share0, share1: 1 - share0, steps };
}

/** Ultimatum game: subgame-perfect prediction (with a smallest money unit) vs. a behavioural responder. */
export function ultimatumPrediction(pie: number, unit = 1): { offer: number; note: string } {
  return { offer: Math.min(unit, pie), note: 'With purely money-maximising players, the responder accepts any positive offer, so the proposer offers the smallest unit.' };
}
/** Probability a fairness-minded responder accepts an offer share s ∈ [0,1] (logistic around a threshold). */
export function behaviouralAcceptProb(share: number, threshold = 0.3, steepness = 18): number {
  return 1 / (1 + Math.exp(-steepness * (share - threshold)));
}
