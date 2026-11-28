import { describe, it, expect } from 'vitest';
import { pureNash, mixed2x2, dominance, iteratedElimination, isPrisonersDilemma, type MatrixGame } from '../src/engines/normalForm';
import { backwardInduction, entryGame, isThreatCredible } from '../src/engines/sequential';
import { cournotEquilibrium, cournotBestResponse, bertrandHomogeneousEquilibrium, logitEquilibrium, logitBestResponse, bertrandUndercutPath } from '../src/engines/competition';
import { grimThreshold, playMatch, strategyById, discountedSum, tournament, DEFAULT_PD } from '../src/engines/repeated';
import { bayesUpdate, binaryPosterior, valueOfInformation } from '../src/engines/bayesian';
import { nashBargainingPrice, rubinsteinShare, finiteAlternatingOffers, zopa, nashBargainingSplit } from '../src/engines/bargaining';
import { gameFromLetters, shapley, checkCore, leastCore, coreNonEmpty, corePolygon3, dummyPlayers, shapleyShubik, bestPartition, orderings, isConvex, banzhaf, shapleyWithin } from '../src/engines/cooperative';
import { galeShapley, isStable, blockingPairs } from '../src/engines/matching';
import { solveLP } from '../src/engines/lp';
import { RNG, deriveSeed } from '../src/engines/rng';
import { runReverseAuction, expectedSecondLowest, simulateAuctionFormats } from '../src/engines/auction';
import { mean, percentile, stdev } from '../src/engines/stats';

const PD: MatrixGame = {
  rowLabels: ['Cooperate', 'Defect'],
  colLabels: ['Cooperate', 'Defect'],
  payoffs: [
    [[3, 3], [0, 5]],
    [[5, 0], [1, 1]],
  ],
};

describe('Normal-form games', () => {
  it('finds the unique pure NE of the Prisoner\'s Dilemma and dominant strategies', () => {
    const ne = pureNash(PD);
    expect(ne).toHaveLength(1);
    expect([ne[0].row, ne[0].col]).toEqual([1, 1]);
    const d = dominance(PD);
    expect(d.rowDominant).toBe(1);
    expect(d.colDominant).toBe(1);
    expect(isPrisonersDilemma(PD)).toBe(true);
  });
  it('finds multiple equilibria in a coordination game (Battle of the Sexes)', () => {
    const g: MatrixGame = { rowLabels: ['A', 'B'], colLabels: ['A', 'B'], payoffs: [[[2, 1], [0, 0]], [[0, 0], [1, 2]]] };
    expect(pureNash(g)).toHaveLength(2);
    const m = mixed2x2(g);
    expect(m.kind).toBe('interior');
    if (m.kind === 'interior') {
      expect(m.p).toBeCloseTo(2 / 3, 6);
      expect(m.q).toBeCloseTo(1 / 3, 6);
    }
  });
  it('Matching Pennies has no pure NE and a 50/50 mixed NE', () => {
    const g: MatrixGame = { rowLabels: ['H', 'T'], colLabels: ['H', 'T'], payoffs: [[[1, -1], [-1, 1]], [[-1, 1], [1, -1]]] };
    expect(pureNash(g)).toHaveLength(0);
    const m = mixed2x2(g);
    expect(m.kind).toBe('interior');
    if (m.kind === 'interior') {
      expect(m.p).toBeCloseTo(0.5, 9);
      expect(m.q).toBeCloseTo(0.5, 9);
      expect(m.rowValue).toBeCloseTo(0, 9);
    }
  });
  it('reports no interior mixed NE when a strategy is dominant (never invalid probabilities)', () => {
    const m = mixed2x2(PD);
    expect(m.kind).not.toBe('interior');
  });
  it('iteratively eliminates strictly dominated strategies (3×3)', () => {
    const g: MatrixGame = {
      rowLabels: ['U', 'M', 'D'],
      colLabels: ['L', 'C', 'R'],
      payoffs: [
        [[4, 3], [5, 1], [6, 2]],
        [[2, 1], [8, 4], [3, 6]],
        [[3, 0], [9, 6], [2, 8]],
      ],
    };
    const r = iteratedElimination(g);
    expect(r.rows).toEqual([0]);
    expect(r.cols).toEqual([0]);
    expect(pureNash(g).map((e) => [e.row, e.col])).toEqual([[0, 0]]);
  });
});

describe('Sequential games', () => {
  it('backward induction: entry is accommodated, so the fight threat is not credible', () => {
    const tree = entryGame({ enterAccommodate: [2, 3], enterFight: [-1, -1], stayOut: [0, 6] });
    const bi = backwardInduction(tree);
    expect(bi.choice['inc']).toBe(0);
    expect(bi.choice['root']).toBe(0);
    expect(bi.outcome).toEqual([2, 3]);
    expect(isThreatCredible(tree, 'inc', 1).credible).toBe(false);
  });
  it('a committed incumbent (fighting is cheaper) deters entry', () => {
    const tree = entryGame({ enterAccommodate: [2, 1], enterFight: [-1, 2], stayOut: [0, 6] });
    const bi = backwardInduction(tree);
    expect(bi.choice['inc']).toBe(1);
    expect(bi.choice['root']).toBe(1);
    expect(isThreatCredible(tree, 'inc', 1).credible).toBe(true);
  });
});

describe('Competition models', () => {
  it('symmetric Cournot duopoly P = 100 − Q, c = 20 gives q* = 26.667 each', () => {
    const eq = cournotEquilibrium({ a: 100, b: 1, costs: [20, 20] });
    expect(eq.q[0]).toBeCloseTo(80 / 3, 4);
    expect(eq.q[1]).toBeCloseTo(80 / 3, 4);
    expect(eq.P).toBeCloseTo(100 - 160 / 3, 4);
  });
  it('asymmetric Cournot with a binding capacity and a priced-out firm', () => {
    const eq = cournotEquilibrium({ a: 100, b: 1, costs: [10, 20, 95], capacities: [20, Infinity, Infinity] });
    expect(eq.q[0]).toBeCloseTo(20, 6); // capacity binds
    expect(eq.q[2]).toBe(0); // too costly to produce
    expect(eq.q[1]).toBeCloseTo((100 - 20 - 20) / 2, 6); // BR to 20
    // equilibrium property: each output is a best response
    eq.q.forEach((qi, i) => {
      const Qm = eq.Q - qi;
      expect(cournotBestResponse({ a: 100, b: 1, costs: [10, 20, 95], capacities: [20, Infinity, Infinity] }, i, Qm)).toBeCloseTo(qi, 6);
    });
  });
  it('n-firm symmetric Cournot matches (a − c)/(b(n+1))', () => {
    const eq = cournotEquilibrium({ a: 30, b: 0.1, costs: [10, 10, 10, 10] });
    eq.q.forEach((q) => expect(q).toBeCloseTo(20 / 0.5, 6));
  });
  it('classical Bertrand: equal costs → price = marginal cost, zero profit', () => {
    const r = bertrandHomogeneousEquilibrium(100, 1, 20, 20);
    expect(r.prices).toEqual([20, 20]);
    expect(r.profits).toEqual([0, 0]);
    const r2 = bertrandHomogeneousEquilibrium(100, 1, 20, 30);
    expect(r2.prices[0]).toBe(30);
    expect(r2.profits[0]).toBeCloseTo((30 - 20) * 70, 6);
    const path = bertrandUndercutPath(60, [20, 20], 1, 200);
    expect(path[path.length - 1].p1).toBeLessThanOrEqual(21);
  });
  it('logit differentiated Bertrand equilibrium satisfies the markup FOC and best responses', () => {
    const p = { M: 1000, lambda: 0.5, alphas: [3, 3.5, 2.5], costs: [10, 11, 9] };
    const eq = logitEquilibrium(p);
    expect(eq.converged).toBe(true);
    eq.prices.forEach((pr, i) => {
      expect(pr - p.costs[i]).toBeCloseTo(1 / (p.lambda * (1 - eq.shares[i])), 3);
      expect(logitBestResponse(p, eq.prices, i)).toBeCloseTo(pr, 3);
    });
  });
});

describe('Repeated games', () => {
  it('grim-trigger threshold δ* = (T−R)/(T−P)', () => {
    expect(grimThreshold(DEFAULT_PD)).toBeCloseTo(0.5, 9);
  });
  it('discounted payoffs', () => {
    expect(discountedSum([3, 3, 3], 0.5)).toBeCloseTo(3 + 1.5 + 0.75, 9);
  });
  it('Tit-for-Tat copies the previous move', () => {
    const m = playMatch(strategyById('tft'), strategyById('alld'), { horizon: 5, seed: 1 });
    expect(m.movesA).toEqual(['C', 'D', 'D', 'D', 'D']);
    const m2 = playMatch(strategyById('tft'), strategyById('tft'), { horizon: 6, seed: 1 });
    expect(m2.cooperationRate).toBe(1);
  });
  it('Grim Trigger punishes forever after one defection', () => {
    const m = playMatch(strategyById('grim'), strategyById('pavlov'), { horizon: 4, seed: 2 });
    expect(m.movesA[0]).toBe('C');
    const m2 = playMatch(strategyById('grim'), strategyById('random'), { horizon: 30, seed: 3 });
    const first = m2.movesB.indexOf('D');
    if (first >= 0) expect(m2.movesA.slice(first + 1).every((x) => x === 'D')).toBe(true);
  });
  it('tournament is deterministic for a seed', () => {
    const a = tournament(['tft', 'alld', 'grim', 'random'], { horizon: 10, seed: 7, reps: 3 });
    const b = tournament(['tft', 'alld', 'grim', 'random'], { horizon: 10, seed: 7, reps: 3 });
    expect(a.rows).toEqual(b.rows);
  });
});

describe('Bayesian updating', () => {
  it('computes posteriors correctly', () => {
    // prior 0.5, P(pass|good)=0.9, P(pass|bad)=0.3 → 0.45/(0.45+0.15)=0.75
    expect(binaryPosterior(0.5, 0.9, 0.3)).toBeCloseTo(0.75, 9);
    const s = bayesUpdate([0.2, 0.8], [0.8, 0.1]);
    expect(s.posterior[0]).toBeCloseTo(0.16 / 0.24, 9);
  });
  it('handles impossible evidence safely', () => {
    const s = bayesUpdate([1, 0], [0, 1]);
    expect(s.impossible).toBe(true);
    expect(s.posterior).toEqual([1, 0]);
  });
  it('value of information is non-negative', () => {
    const r = valueOfInformation([0.5, 0.5], [[10, -5], [0, 0]], [[0.9, 0.2], [0.1, 0.8]]);
    expect(r.voi).toBeGreaterThanOrEqual(0);
  });
});

describe('Bargaining', () => {
  it('symmetric Nash bargaining price between 60 and 100 is 80', () => {
    expect(nashBargainingPrice(100, 60, 0.5).price).toBeCloseTo(80, 9);
    expect(nashBargainingPrice(100, 60, 0.75).price).toBeCloseTo(70, 9);
  });
  it('no ZOPA ⇒ no agreement', () => {
    expect(zopa(50, 60).exists).toBe(false);
    expect(nashBargainingPrice(50, 60).feasible).toBe(false);
    expect(nashBargainingSplit(10, 4, 4).x1).toBeCloseTo(5, 9);
  });
  it('zero surplus bargaining gives the reservation price', () => {
    expect(nashBargainingPrice(60, 60).price).toBeCloseTo(60, 9);
  });
  it('Rubinstein shares and finite-horizon convergence', () => {
    const r = rubinsteinShare(0.9, 0.9);
    expect(r.proposer).toBeCloseTo(1 / 1.9, 9);
    const f = finiteAlternatingOffers(200, 0.9, 0.9, 0);
    expect(f.share0).toBeCloseTo(1 / 1.9, 4);
    const one = finiteAlternatingOffers(1, 0.9, 0.9, 0);
    expect(one.share0).toBe(1); // ultimatum
    const two = finiteAlternatingOffers(2, 0.9, 0.8, 0);
    expect(two.share0).toBeCloseTo(1 - 0.8, 9);
    expect(rubinsteinShare(1, 0.9).valid).toBe(false);
  });
});

describe('Cooperative games', () => {
  const L = ['A', 'B', 'C'];
  it('Example A: Shapley = (180, 150, 120) and it lies in the Core', () => {
    const g = gameFromLetters(L, L, { A: 100, B: 80, C: 60, AB: 300, AC: 260, BC: 220, ABC: 450 });
    const phi = shapley(g);
    expect(phi[0]).toBeCloseTo(180, 9);
    expect(phi[1]).toBeCloseTo(150, 9);
    expect(phi[2]).toBeCloseTo(120, 9);
    expect(phi.reduce((a, b) => a + b, 0)).toBeCloseTo(450, 9); // efficiency
    expect(checkCore(g, phi).inCore).toBe(true);
    expect(coreNonEmpty(g)).toBe(true);
    expect(corePolygon3(g).length).toBeGreaterThanOrEqual(3);
    // average of marginal contributions over 6 orderings equals Shapley
    const ords = orderings(g);
    expect(ords).toHaveLength(6);
    const avgA = ords.reduce((s, o) => s + o.marginals[0], 0) / 6;
    expect(avgA).toBeCloseTo(180, 9);
  });
  it('Example B: empty Core detected by LP', () => {
    const g = gameFromLetters(L, L, { A: 0, B: 0, C: 0, AB: 310, AC: 310, BC: 310, ABC: 450 });
    const lc = leastCore(g);
    expect(lc.coreNonEmpty).toBe(false);
    expect(lc.epsilon).toBeCloseTo(10, 6); // each pair needs 310; best is 300 each ⇒ ε = 10
    expect(corePolygon3(g)).toHaveLength(0);
    const phi = shapley(g);
    expect(phi.every((x) => Math.abs(x - 150) < 1e-9)).toBe(true); // symmetry
    expect(checkCore(g, phi).blocking.length).toBe(3);
  });
  it('Example C: Shapley outside a non-empty Core; blocking coalitions AB and AC', () => {
    const g = gameFromLetters(L, L, { A: 0, B: 0, C: 0, AB: 90, AC: 90, BC: 0, ABC: 100 });
    expect(coreNonEmpty(g)).toBe(true);
    expect(checkCore(g, [80, 10, 10]).inCore).toBe(true);
    const phi = shapley(g);
    expect(phi[0]).toBeCloseTo(190 / 3, 6);
    expect(phi[1]).toBeCloseTo(55 / 3, 6);
    expect(phi[2]).toBeCloseTo(55 / 3, 6);
    const chk = checkCore(g, phi);
    expect(chk.inCore).toBe(false);
    const names = chk.blocking.map((b) => b.mask).sort();
    expect(names).toEqual([3, 5]); // AB = 0b011, AC = 0b101
    expect(isConvex(g)).toBe(false);
  });
  it('dummy player receives exactly its standalone value; symmetric players are treated equally', () => {
    const g = gameFromLetters(['A', 'B', 'D'], ['A', 'B', 'D'], { A: 10, B: 10, D: 5, AB: 50, AD: 15, BD: 15, ABD: 55 });
    expect(dummyPlayers(g)).toEqual([2]);
    const phi = shapley(g);
    expect(phi[2]).toBeCloseTo(5, 9);
    expect(phi[0]).toBeCloseTo(phi[1], 9);
  });
  it('additivity: Shapley(v + w) = Shapley(v) + Shapley(w)', () => {
    const g1 = gameFromLetters(L, L, { A: 1, B: 2, C: 3, AB: 7, AC: 5, BC: 9, ABC: 15 });
    const g2 = gameFromLetters(L, L, { A: 0, B: 4, C: 1, AB: 6, AC: 2, BC: 8, ABC: 12 });
    const sumG = { ...g1, v: g1.v.map((x, i) => x + g2.v[i]) };
    const a = shapley(g1);
    const b = shapley(g2);
    shapley(sumG).forEach((x, i) => expect(x).toBeCloseTo(a[i] + b[i], 9));
  });
  it('blocking coalitions and individual rationality violations', () => {
    const g = gameFromLetters(L, L, { A: 100, B: 80, C: 60, AB: 300, AC: 260, BC: 220, ABC: 450 });
    const chk = checkCore(g, [90, 200, 160]);
    expect(chk.irViolations.map((v) => v.player)).toEqual([0]);
    // excesses: {A} = 10, {A,B} = 300 − 290 = 10, {A,C} = 260 − 250 = 10
    expect(chk.blocking.map((b) => b.mask).sort((a, b) => a - b)).toEqual([0b001, 0b011, 0b101]);
    chk.blocking.forEach((b) => expect(b.excess).toBeCloseTo(10, 9));
  });
  it('Shapley–Shubik: weights (50, 49, 1), quota 51 → (2/3, 1/6, 1/6)', () => {
    const ss = shapleyShubik({ players: ['X', 'Y', 'Z'], weights: [50, 49, 1], quota: 51 });
    expect(ss.index[0]).toBeCloseTo(2 / 3, 9);
    expect(ss.index[1]).toBeCloseTo(1 / 6, 9);
    expect(ss.index[2]).toBeCloseTo(1 / 6, 9);
    const bz = banzhaf({ players: ['X', 'Y', 'Z'], weights: [50, 49, 1], quota: 51 });
    expect(bz[0]).toBeCloseTo(0.6, 9);
  });
  it('best partition can beat the grand coalition in non-superadditive games', () => {
    const g = gameFromLetters(['A', 'B', 'C', 'D'], ['A', 'B', 'C', 'D'], { A: 0, B: 0, C: 0, D: 0, AB: 100, CD: 100, ABCD: 150 });
    const bp = bestPartition(g);
    expect(bp.value).toBeCloseTo(200, 9);
  });
  it('Shapley within a sub-coalition', () => {
    const g = gameFromLetters(L, L, { A: 100, B: 80, C: 60, AB: 300, AC: 260, BC: 220, ABC: 450 });
    const s = shapleyWithin(g, 0b011);
    expect(s[0]).toBeCloseTo(160, 9);
    expect(s[1]).toBeCloseTo(140, 9);
    expect(s[2]).toBe(0);
  });
});

describe('LP solver', () => {
  it('solves a simple LP', () => {
    // max x + y s.t. x + 2y ≤ 4, 3x + y ≤ 6 → min −x − y ; optimum x=1.6,y=1.2
    const r = solveLP({ c: [-1, -1], A: [[1, 2], [3, 1]], b: [4, 6], ops: ['<=', '<='] });
    expect(r.status).toBe('optimal');
    if (r.status === 'optimal') expect(r.value).toBeCloseTo(-2.8, 9);
  });
  it('detects infeasibility', () => {
    const r = solveLP({ c: [1], A: [[1], [1]], b: [5, 3], ops: ['>=', '<='] });
    expect(r.status).toBe('infeasible');
  });
});

describe('Stable matching', () => {
  const P = [
    [0, 1, 2],
    [1, 0, 2],
    [0, 1, 2],
  ];
  const R = [
    [1, 0, 2],
    [0, 1, 2],
    [0, 1, 2],
  ];
  it('Gale–Shapley produces a stable matching from either side', () => {
    const a = galeShapley(P, R);
    expect(isStable(P, R, a.proposerMatch)).toBe(true);
    const b = galeShapley(R, P);
    expect(isStable(R, P, b.proposerMatch)).toBe(true);
  });
  it('proposer-optimal: the classic 3×3 example', () => {
    const men = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
    const women = [[1, 2, 0], [2, 0, 1], [0, 1, 2]];
    const m = galeShapley(men, women);
    expect(m.proposerMatch).toEqual([0, 1, 2]); // every man gets first choice
    const w = galeShapley(women, men);
    expect(w.proposerMatch).toEqual([1, 2, 0]); // every woman gets first choice
  });
  it('identifies blocking pairs in an unstable matching', () => {
    const bp = blockingPairs(P, R, [2, 1, 0]);
    expect(bp.length).toBeGreaterThan(0);
  });
});

describe('Auctions, RNG, stats', () => {
  it('second-price reverse auction pays the second-lowest cost', () => {
    const r = runReverseAuction('second', [50, 40, 70], 30, 80);
    expect(r.winner).toBe(1);
    expect(r.pricePaid).toBe(50);
  });
  it('revenue equivalence (approximately, Monte Carlo)', () => {
    const s = simulateAuctionFormats(4, 0, 100, 4000, 11);
    expect(mean(s.firstPrice)).toBeCloseTo(expectedSecondLowest(4, 0, 100), -1);
    expect(mean(s.secondPrice)).toBeCloseTo(expectedSecondLowest(4, 0, 100), -1);
    expect(stdev(s.firstPrice)).toBeLessThan(stdev(s.secondPrice));
  });
  it('seeded RNG is deterministic and differs across seeds', () => {
    const a = new RNG(42);
    const b = new RNG(42);
    const c = new RNG(43);
    const xa = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(xa);
    expect(c.next()).not.toBe(xa[0]);
    expect(deriveSeed(1, 'x')).toBe(deriveSeed(1, 'x'));
    expect(deriveSeed(1, 'x')).not.toBe(deriveSeed(1, 'y'));
  });
  it('percentiles', () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([0, 10], 25)).toBeCloseTo(2.5, 9);
  });
});
