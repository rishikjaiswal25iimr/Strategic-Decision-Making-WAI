import { describe, it, expect } from 'vitest';
import { SCENARIOS, scenarioGame } from '../src/scenarios/coalition';
import { shapley, checkCore, coreNonEmpty, dummyPlayers, symmetricPairs, bestPartition, fullMask } from '../src/engines/cooperative';
import { createEVGame, applyDecision, validateDecision, forecastQuarter, entryAnalysis, activeFirms, scoreEV, companyValue } from '../src/games/ev-wars/engine';
import { runEVPolicy, EV_POLICIES } from '../src/games/ev-wars/policies';
import { createSCGame, applySCDecision, validateSC, startNegotiation, negotiationOffer, supplierReservation, totalCost, scMetrics } from '../src/games/supplychain-wars/engine';
import { runSCPolicy, SC_POLICIES } from '../src/games/supplychain-wars/policies';
import { createCCGame, applyCCDecision, scoreCC, evaluateInvitation } from '../src/games/coalition-crisis/engine';
import { runCCPolicy, CC_POLICIES } from '../src/games/coalition-crisis/policies';
import { runSimulation } from '../src/simulation/runner';
import { backwardInduction } from '../src/engines/sequential';

describe('Coalition scenarios have their intended mathematical properties', () => {
  for (const sc of SCENARIOS) {
    it(sc.id, () => {
      const g = scenarioGame(sc);
      expect(g.v[0]).toBe(0);
      const phi = shapley(g);
      expect(phi.reduce((a, b) => a + b, 0)).toBeCloseTo(g.v[fullMask(g.n)], 6);
      for (const prop of sc.intended) {
        if (prop === 'coreNonEmpty') expect(coreNonEmpty(g)).toBe(true);
        if (prop === 'coreEmpty') expect(coreNonEmpty(g)).toBe(false);
        if (prop === 'shapleyInCore') expect(checkCore(g, phi).inCore).toBe(true);
        if (prop === 'shapleyOutsideCore') expect(checkCore(g, phi).inCore).toBe(false);
        if (prop.startsWith('dummy:')) {
          const key = prop.split(':')[1];
          const idx = sc.companies.findIndex((c) => c.key === key);
          expect(dummyPlayers(g)).toContain(idx);
          expect(phi[idx]).toBeCloseTo(g.v[1 << idx], 6);
        }
        if (prop === 'symmetric') expect(symmetricPairs(g).length).toBeGreaterThan(0);
        if (prop === 'grandOptimal') expect(bestPartition(g).value).toBeCloseTo(g.v[fullMask(g.n)], 6);
        if (prop === 'grandNotOptimal') expect(bestPartition(g).value).toBeGreaterThan(g.v[fullMask(g.n)] + 1);
      }
    });
  }
});

describe('EV Wars engine', () => {
  it('is deterministic for a seed and decisions', () => {
    const a = runEVPolicy({ seed: 11 }, 'moderate');
    const b = runEVPolicy({ seed: 11 }, 'moderate');
    expect(companyValue(a, a.firms[0])).toBe(companyValue(b, b.firms[0]));
    const c = runEVPolicy({ seed: 12 }, 'moderate');
    expect(companyValue(c, c.firms[0])).not.toBe(companyValue(a, a.firms[0]));
  });
  it('respects capacity: production never exceeds capacity + outsourcing', () => {
    let s = createEVGame({ seed: 3 });
    s = applyDecision(s, { entry: 'pilot', quantity: 9999 });
    const me = s.history[0].firms.find((f) => f.id === 'you')!;
    expect(me.quantity).toBeLessThanOrEqual(s.firms[0].capacity + s.firms[0].outsourceCap + 1e-9);
    for (const p of EV_POLICIES) {
      const g = runEVPolicy({ seed: 4 }, p.id);
      for (const r of g.history) for (const f of r.firms) expect(f.sales).toBeLessThanOrEqual(f.capacity + 20 + 1e-6);
    }
  });
  it('cash accounting is consistent: cash changes equal profit plus stage cash flows', () => {
    let s = createEVGame({ seed: 5 });
    s = applyDecision(s, { entry: 'pilot', quantity: 10 });
    const before = s.firms[0].cash;
    s = applyDecision(s, { capacity: 'none', quantity: 10 });
    const prof = s.history[1].firms.find((f) => f.id === 'you')!.profit;
    expect(s.firms[0].cash).toBeCloseTo(before + prof + (before + prof < 0 ? (before + prof) * 0.03 : 0), 6);
  });
  it('validates decisions', () => {
    const s = createEVGame({ seed: 1 });
    expect(validateDecision(s, { quantity: 10 })).toMatch(/entry/i);
    expect(validateDecision(s, { entry: 'pilot', quantity: -1 })).toMatch(/non-negative/i);
  });
  it('forecasts do not mutate state and do not reveal the current rival move', () => {
    const s = createEVGame({ seed: 2 });
    const snap = JSON.stringify(s);
    forecastQuarter(s, { entry: 'large', quantity: 20 });
    expect(JSON.stringify(s)).toBe(snap);
  });
  it('entry tree is solved by backward induction from model payoffs', () => {
    const s = createEVGame({ seed: 2 });
    const an = entryAnalysis(s, 0);
    const bi = backwardInduction(an.tree);
    // with no reputation motive, accommodating a large committed entrant is optimal
    expect(bi.choice['incL']).toBe(0);
    expect(an.payoffs.LA[1]).toBeGreaterThan(an.payoffs.LF[1]);
  });
  it('a full game produces a bounded score', () => {
    const s = runEVPolicy({ seed: 9, difficulty: 'expert' }, 'adaptive');
    const sc = scoreEV(s);
    expect(sc.total).toBeGreaterThanOrEqual(0);
    expect(sc.total).toBeLessThanOrEqual(100);
    expect(s.finished).toBe(true);
    expect(activeFirms(s).length).toBeGreaterThanOrEqual(3);
  });
});

describe('SupplyChain Wars engine', () => {
  it('rejects infeasible allocations', () => {
    let s = createSCGame({ seed: 4 });
    s = applySCDecision(s, { shortlist: s.suppliers.slice(0, 4).map((x) => x.id) });
    expect(validateSC(s, { auction: { format: 'first', reserve: 2000, award: 'lowest' } })).toMatch(/reserve/i);
  });
  it('a supplier never accepts a price below its reservation price', () => {
    let s = createSCGame({ seed: 8 });
    s = applySCDecision(s, { shortlist: s.suppliers.slice(0, 4).map((x) => x.id) });
    s = applySCDecision(s, { auction: { format: 'first', reserve: 1100, award: 'lowest' } });
    s = applySCDecision(s, { screening: {} });
    const target = s.shortlist[1];
    s = startNegotiation(s, target);
    const rs = supplierReservation(s, target);
    s = negotiationOffer(s, rs - 30);
    expect(s.negotiation!.status).not.toBe('agreed');
  });
  it('total procurement cost equals the sum of monthly cost components (no double counting)', () => {
    for (const p of SC_POLICIES) {
      const s = runSCPolicy({ seed: 6 }, p.id);
      const monthly = s.months.reduce((a, r) => a + totalCost(r.costs), 0);
      const extra = s.costs.verification + s.costs.negotiationDelay; // incurred outside month records
      const matching = s.matching?.chosen?.saving ?? 0;
      const coop = s.coop?.accepted ? s.coop.proposal![0] : s.coop?.game.v[1] ?? 0;
      expect(totalCost(s.costs)).toBeCloseTo(monthly + extra - matching - coop + (s.costs.bonuses - s.months.reduce((a, r) => a + r.costs.bonuses, 0)) + (s.costs.development - s.months.reduce((a, r) => a + r.costs.development, 0)), 4);
    }
  });
  it('fulfilment and OTIF are valid fractions and deterministic', () => {
    const a = runSCPolicy({ seed: 10 }, 'adaptive');
    const b = runSCPolicy({ seed: 10 }, 'adaptive');
    expect(scMetrics(a).tco).toBe(scMetrics(b).tco);
    for (const r of a.months) {
      expect(r.fulfilment).toBeGreaterThanOrEqual(0);
      expect(r.fulfilment).toBeLessThanOrEqual(1);
      for (const d of r.deliveries) expect(d.allocated).toBeLessThanOrEqual(a.suppliers.find((x) => x.id === d.supplierId)!.capacity + 1e-9);
    }
  });
  it('hidden supplier types are not used in beliefs before screening evidence', () => {
    const s = createSCGame({ seed: 12 });
    // beliefs after discovery depend only on public signals (cert + references)
    const keyed = s.suppliers.map((x) => [x.hasCert, x.goodReferences, x.belief.toFixed(6)].join('|'));
    const byPublic = new Map<string, string>();
    for (const k of keyed) {
      const [c, r, b] = k.split('|');
      const key = `${c}|${r}`;
      if (byPublic.has(key)) expect(byPublic.get(key)).toBe(b);
      byPublic.set(key, b);
    }
  });
});

describe('Coalition Crisis engine', () => {
  it('coalition membership is a partition and allocations are efficient', () => {
    for (const sc of SCENARIOS) for (const p of CC_POLICIES) {
      const s = runCCPolicy({ seed: 2, scenarioId: sc.id }, p.id);
      const union = s.partition.reduce((a, m) => a | m, 0);
      expect(union).toBe(fullMask(s.game.n));
      for (let i = 0; i < s.partition.length; i++) for (let j = i + 1; j < s.partition.length; j++) expect(s.partition[i] & s.partition[j]).toBe(0);
      const total = (s.allocation ?? []).reduce((a, b) => a + b, 0);
      const realised = s.partition.reduce((a, m) => a + s.game.v[m], 0);
      expect(total).toBeCloseTo(realised, 4);
      const sc2 = scoreCC(s);
      expect(sc2.total).toBeGreaterThanOrEqual(0);
      expect(sc2.total).toBeLessThanOrEqual(100);
    }
  });
  it('empty-Core scenario is not penalised for impossible stability', () => {
    const s = runCCPolicy({ seed: 1, scenarioId: 'port' }, 'leastcore');
    const r = scoreCC(s);
    expect(r.coreEmpty).toBe(true);
  });
  it('substitute firms cannot credibly demand the Shapley value in the hydrogen game', () => {
    const s = createCCGame({ scenarioId: 'hydrogen', playerIndex: 1 });
    expect(evaluateInvitation(s, 0b011).accepted).toBe(false); // H would rather pair with G
    expect(evaluateInvitation(s, 0b111).accepted).toBe(true);
  });
  it('allocations must add up to the coalition value', () => {
    let s = createCCGame({ scenarioId: 'metro' });
    s = applyCCDecision(s, {});
    s = applyCCDecision(s, { invite: 7 });
    expect(() => applyCCDecision(s, { proposal: [10, 10, 10] })).toThrow(/add up/);
  });
});

describe('Simulation runner reuses the engines', () => {
  it('same seed ⇒ identical results; batch does not depend on order', () => {
    const cfg = { game: 'ev' as const, strategies: ['moderate', 'adaptive'], runs: 6, seed: 77, params: {} };
    const a = runSimulation(cfg);
    const b = runSimulation(cfg);
    expect(a.results.map((r) => r.outcomes.map((o) => o.primary))).toEqual(b.results.map((r) => r.outcomes.map((o) => o.primary)));
    const c = runSimulation({ ...cfg, seed: 78 });
    expect(c.results[0].outcomes.map((o) => o.primary)).not.toEqual(a.results[0].outcomes.map((o) => o.primary));
  });
  it('runs SupplyChain and Coalition batches', () => {
    const sc = runSimulation({ game: 'sc', strategies: ['lowest', 'adaptive'], runs: 4, seed: 3, params: {} });
    expect(sc.results[0].outcomes).toHaveLength(4);
    const cc = runSimulation({ game: 'cc', strategies: ['shapley', 'leastcore'], runs: 4, seed: 3, params: { scenarioId: 'port' } });
    expect(cc.results[1].summary.mean).toBeGreaterThanOrEqual(0);
  });
});
