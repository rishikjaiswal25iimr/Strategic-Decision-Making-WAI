/**
 * Automated procurement strategies (decision rules) for Simulation Mode, counterfactuals and benchmarks.
 * They observe only what the player observes (public profiles, beliefs, bids, history).
 */
import { nashBargainingPrice } from '../../engines/bargaining';
import {
  applySCDecision,
  availableCapacity,
  buyerBatna,
  createSCGame,
  defaultAllocation,
  demandAt,
  effortAnalysis,
  negotiationAccept,
  negotiationOffer,
  negotiationWalk,
  quotedPrice,
  startNegotiation,
  type RelationAction,
  type SCConfig,
  type SCDecision,
  type SCState,
  type ScreenAction,
  type Supplier,
} from './engine';

export type SCPolicyId = 'lowest' | 'quality' | 'diversified' | 'aggressive' | 'partnership' | 'adaptive';
export const SC_POLICIES: { id: SCPolicyId; label: string; description: string }[] = [
  { id: 'lowest', label: 'Lowest-price sourcing', description: 'No verification, award to the lowest bid, cheapest-first allocation, no safety stock or penalties, squeezes suppliers.' },
  { id: 'quality', label: 'Quality-first sourcing', description: 'Audits and samples every shortlisted supplier, awards to the most reliable near-lowest bid, strong penalties and bonuses, safety stock.' },
  { id: 'diversified', label: 'Diversified sourcing', description: 'Spreads volume over 3+ suppliers, moderate verification and safety stock, honours commitments.' },
  { id: 'aggressive', label: 'Aggressive negotiation', description: 'Opens low and concedes slowly, squeezes suppliers each month, light verification.' },
  { id: 'partnership', label: 'Long-term partnerships', description: 'Long contracts with bonuses, rewards and supplier development, fair savings split.' },
  { id: 'adaptive', label: 'Risk-adjusted adaptive', description: 'Uses Bayesian beliefs and expected total cost of ownership at every stage; screens where information is most valuable; incentive-compatible contract; Nash-bargaining targets.' },
];

const supOf = (s: SCState, id: string) => s.suppliers.find((x) => x.id === id)!;
function expectedUnitCost(s: SCState, sp: Supplier, price: number) {
  const b = sp.belief;
  const defect = b * 0.02 + (1 - b) * 0.09;
  const late = b * 0.05 + (1 - b) * 0.25;
  return price + defect * (0.3 * s.config.escapeCostPerUnit + 0.7 * (50 + 0.5 * (s.config.spotPrice - price))) + late * 0.4 * Math.max(0, s.config.spotPrice - price);
}

function allocate(s: SCState, order: string[], shareCap = 1): Record<string, number> {
  const D = demandAt(s, s.month);
  const alloc: Record<string, number> = {};
  let rem = D;
  for (const id of order) {
    if (rem <= 1e-9) break;
    const q = Math.min(rem, availableCapacity(s, id), shareCap * D);
    if (q > 0) {
      alloc[id] = Math.round(q * 10) / 10;
      rem -= alloc[id];
    }
  }
  if (rem > 1e-6) for (const id of s.shortlist) {
    if (rem <= 1e-9) break;
    const used = alloc[id] ?? 0;
    const q = Math.min(rem, availableCapacity(s, id) - used);
    if (q > 0) {
      alloc[id] = Math.round((used + q) * 10) / 10;
      rem -= q;
    }
  }
  return alloc;
}

export function scPolicyDecision(s: SCState, id: SCPolicyId): SCDecision {
  const m = s.month;
  const d: SCDecision = {};
  const byBelief = [...s.suppliers].sort((a, b) => b.belief - a.belief);
  if (m === 1) {
    if (id === 'lowest' || id === 'aggressive') d.shortlist = [...s.suppliers].sort((a, b) => b.capacity - a.capacity).slice(0, 5).map((x) => x.id);
    else if (id === 'quality') d.shortlist = byBelief.slice(0, 4).map((x) => x.id);
    else d.shortlist = byBelief.slice(0, 5).map((x) => x.id);
  }
  if (m === 2) {
    const fmt = id === 'quality' || id === 'adaptive' ? 'second' : 'first';
    d.auction = { format: fmt, reserve: id === 'lowest' || id === 'aggressive' ? 1000 : 1050, award: 'lowest' };
  }
  if (m === 3) {
    const sc: Record<string, ScreenAction[]> = {};
    for (const sid of s.shortlist) {
      const sp = supOf(s, sid);
      if (id === 'quality') sc[sid] = ['audit', 'sample', 'financial', 'warranty'];
      else if (id === 'diversified') sc[sid] = ['sample', 'certVerify', 'warranty'];
      else if (id === 'aggressive') sc[sid] = ['certVerify'];
      else if (id === 'partnership') sc[sid] = ['audit', 'warranty'];
      else if (id === 'adaptive') {
        // value of information is highest when beliefs are uncertain and the supplier is a candidate
        const candidate = s.auction?.awardedTo === sid || (s.auction?.bids.find((b) => b.supplierId === sid)?.bid ?? 9999) < (s.auction?.price ?? 0) * 1.08;
        sc[sid] = sp.belief > 0.25 && sp.belief < 0.85 && candidate ? ['audit', 'warranty', 'financial'] : ['warranty'];
      }
    }
    d.screening = sc;
  }
  if (m === 5) {
    const bids = (s.auction?.bids ?? []).filter((b) => b.bid !== null) as { supplierId: string; bid: number }[];
    const lowest = Math.min(...bids.map((b) => b.bid));
    let primaryId: string | undefined;
    if (id === 'quality') primaryId = bids.filter((b) => b.bid <= lowest * 1.08).sort((a, b) => supOf(s, b.supplierId).belief - supOf(s, a.supplierId).belief)[0]?.supplierId;
    if (id === 'adaptive' || id === 'partnership') primaryId = bids.map((b) => ({ id: b.supplierId, e: expectedUnitCost(s, supOf(s, b.supplierId), b.supplierId === s.auction?.awardedTo ? s.auction.awardPrice ?? b.bid : b.bid) })).sort((a, b) => a.e - b.e)[0]?.id;
    if (id === 'lowest' || id === 'aggressive') d.contract = { qualityPenalty: 0, latePenaltyPct: 0, bonus: 0, duration: 3, useWarranty: false };
    else if (id === 'quality') d.contract = { qualityPenalty: 200, latePenaltyPct: 5, bonus: 10, duration: 8, useWarranty: true };
    else if (id === 'partnership') d.contract = { qualityPenalty: 100, latePenaltyPct: 2, bonus: 20, duration: 8, useWarranty: true };
    else if (id === 'diversified') d.contract = { qualityPenalty: 100, latePenaltyPct: 2, bonus: 0, duration: 6, useWarranty: true };
    else {
      // cheapest incentive-compatible contract for the primary supplier (rational effort = high)
      const prim = s.auction?.awardedTo ? supOf(s, s.auction.awardedTo) : null;
      const options = [
        { qualityPenalty: 0, latePenaltyPct: 0, bonus: 0 },
        { qualityPenalty: 100, latePenaltyPct: 2, bonus: 0 },
        { qualityPenalty: 100, latePenaltyPct: 2, bonus: 10 },
        { qualityPenalty: 200, latePenaltyPct: 5, bonus: 10 },
        { qualityPenalty: 200, latePenaltyPct: 5, bonus: 20 },
      ];
      let pick = options[3];
      if (prim) for (const o of options) {
        const ea = effortAnalysis(s, prim, { ...o, duration: 8, price: s.auction?.awardPrice ?? 900 });
        if (ea.chooseHigh) {
          pick = o;
          break;
        }
      }
      d.contract = { ...pick, duration: 8, useWarranty: true };
    }
    if (d.contract && primaryId) d.contract.primaryId = primaryId;
  }
  if (m >= 5 && m !== 11) {
    const pool = Array.from(new Set([...s.contracts.map((c) => c.supplierId), ...s.shortlist]));
    if (id === 'lowest' || id === 'aggressive') d.allocation = allocate(s, pool.sort((a, b) => quotedPrice(s, a) - quotedPrice(s, b)));
    else if (id === 'diversified') d.allocation = allocate(s, pool.sort((a, b) => expectedUnitCost(s, supOf(s, a), quotedPrice(s, a)) - expectedUnitCost(s, supOf(s, b), quotedPrice(s, b))), 0.4);
    else if (id === 'quality') d.allocation = allocate(s, pool.sort((a, b) => supOf(s, b).belief - supOf(s, a).belief));
    else if (id === 'partnership') d.allocation = defaultAllocation(s);
    else d.allocation = allocate(s, pool.sort((a, b) => expectedUnitCost(s, supOf(s, a), quotedPrice(s, a)) - expectedUnitCost(s, supOf(s, b), quotedPrice(s, b))), 0.6);
    d.safetyStock = id === 'lowest' || id === 'aggressive' ? 0 : id === 'quality' ? 2 : 1.5;
    d.spotCover = id !== 'lowest';
  }
  if (m >= 7 && m <= 9) {
    const prim = s.contracts.find((c) => c.role === 'primary');
    const sp = prim ? supOf(s, prim.supplierId) : null;
    let rel: RelationAction = 'honour';
    if (id === 'lowest' || id === 'aggressive') rel = 'squeeze';
    else if (id === 'partnership') rel = m === 7 ? 'develop' : 'reward';
    else if (id === 'quality') rel = 'penalize';
    else if (id === 'adaptive') rel = sp && sp.belief < 0.6 && !sp.developed ? 'develop' : 'honour';
    d.relation = rel;
    if (sp?.holdupPending) d.holdupResponse = id === 'partnership' || id === 'adaptive' ? 'accept' : 'reject';
  }
  if (m === 10) {
    const kind = s.disruption?.kind;
    if (id === 'lowest' || id === 'aggressive') d.disruption = 'none';
    else if (id === 'adaptive') d.disruption = kind === 'transport' ? 'expedite' : kind === 'breakdown' || kind === 'shortage' ? 'backup' : 'stock';
    else d.disruption = 'backup';
  }
  if (m === 11) d.matching = { method: id === 'lowest' ? 'greedy' : 'plants' };
  if (m === 12) {
    const cs = s.coop!;
    d.coop = { myShare: id === 'aggressive' || id === 'lowest' ? cs.shapley[0] * 1.3 : id === 'partnership' ? cs.shapley[0] * 0.95 : cs.shapley[0] };
  }
  return d;
}

/** Negotiation behaviour for a policy (multi-step). */
export function scPolicyNegotiate(s0: SCState, id: SCPolicyId): SCState {
  let s = s0;
  const others = s.shortlist.filter((x) => x !== s.auction?.awardedTo);
  const targetId = (id === 'quality' || id === 'adaptive' || id === 'partnership' ? others.sort((a, b) => supOf(s, b).belief - supOf(s, a).belief) : others.sort((a, b) => (s.auction?.bids.find((x) => x.supplierId === a)?.bid ?? 9999) - (s.auction?.bids.find((x) => x.supplierId === b)?.bid ?? 9999)))[0] ?? s.shortlist[0];
  const batna = buyerBatna(s, targetId);
  s = startNegotiation(s, targetId);
  const bid = s.auction?.bids.find((b) => b.supplierId === targetId)?.bid ?? null;
  // estimate of the supplier's reservation price: its bid shaded back (first price) or bid itself (truthful second-price)
  const estRs = bid ? (s.auction?.format === 'second' ? bid : bid * 0.96) : batna.price * 0.85;
  let offer = id === 'aggressive' || id === 'lowest' ? estRs * 0.95 : id === 'partnership' ? nashBargainingPrice(batna.price, estRs, 0.4).price : nashBargainingPrice(batna.price, estRs, 0.5).price;
  if (!Number.isFinite(offer)) offer = batna.price * 0.95;
  let guard = 0;
  while (s.negotiation?.status === 'open' && guard++ < 10) {
    const ask = s.negotiation.supplierAsk;
    if (ask <= offer + 1 && ask <= batna.price) {
      s = negotiationAccept(s);
      break;
    }
    if (offer >= batna.price) {
      s = negotiationWalk(s);
      break;
    }
    s = negotiationOffer(s, Math.round(offer));
    const step = id === 'aggressive' || id === 'lowest' ? 0.015 : 0.03;
    offer = Math.min(batna.price, offer * (1 + step));
  }
  return s;
}

export function scPolicyStep(s: SCState, id: SCPolicyId): SCState {
  if (s.month === 4 && (!s.negotiation || s.negotiation.status === 'open')) {
    s = scPolicyNegotiate(s, id);
  }
  return applySCDecision(s, scPolicyDecision(s, id));
}

export function runSCPolicy(cfg: Partial<SCConfig>, id: SCPolicyId): SCState {
  let s = createSCGame(cfg);
  let guard = 0;
  while (!s.finished && guard++ < 20) s = scPolicyStep(s, id);
  return s;
}
