/**
 * Coalition Crisis scenario library. Every characteristic function is hand-designed and its
 * intended properties are verified by automated tests (tests/games.test.ts). ₹ crore. Fictional companies.
 */
import { gameFromLetters, type TUGame } from '../engines/cooperative';

export interface CompanyDef {
  key: string; // single letter
  name: string;
  sector: string;
  capability: string;
  votingWeight: number; // board seats / capital share
  personality: 'rational' | 'cooperative' | 'opportunist' | 'behavioural' | 'adaptive';
  prefersOption: 'X' | 'Y';
}
export interface CoalitionScenario {
  id: string;
  title: string;
  tagline: string;
  description: string;
  companies: CompanyDef[];
  values: Record<string, number>;
  intended: string[]; // properties checked by tests
  quota: number; // governance approval threshold (share of weight)
  shock: { kind: 'costOverrun' | 'outsideOffer' | 'newPartner'; target: string; text: string; magnitude: number };
  teaching: string;
}

export const SCENARIOS: CoalitionScenario[] = [
  {
    id: 'expressway',
    title: 'The ₹1,000 Crore Expressway Deal',
    tagline: 'Four firms, one smart expressway, a ₹1,000 crore prize.',
    description: 'A state authority will award a smart-expressway concession to the consortium that can design, build, finance and operate it. Alone, each firm can only bid for smaller packages.',
    companies: [
      { key: 'C', name: 'Bharat Infra Builders', sector: 'Construction', capability: 'Heavy civil works and land execution', votingWeight: 35, personality: 'rational', prefersOption: 'X' },
      { key: 'T', name: 'Nexa Systems', sector: 'Technology', capability: 'Tolling, traffic AI and sensors', votingWeight: 25, personality: 'opportunist', prefersOption: 'Y' },
      { key: 'F', name: 'Sagar Capital', sector: 'Finance', capability: 'Project finance and guarantees', votingWeight: 30, personality: 'adaptive', prefersOption: 'Y' },
      { key: 'L', name: 'Konkan Logistics', sector: 'Logistics', capability: 'Fleet and material logistics', votingWeight: 10, personality: 'cooperative', prefersOption: 'X' },
    ],
    // Base game on C,T,F plus a dummy player L adding exactly 50 everywhere
    values: (() => {
      const base: Record<string, number> = { C: 150, T: 100, F: 80, CT: 450, CF: 380, TF: 300, CTF: 950 };
      const out: Record<string, number> = { L: 50 };
      for (const [k, v] of Object.entries(base)) {
        out[k] = v;
        const withL = (k + 'L').split('').sort((a, b) => 'CTFL'.indexOf(a) - 'CTFL'.indexOf(b)).join('');
        out[withL] = v + 50;
      }
      return out;
    })(),
    intended: ['coreNonEmpty', 'shapleyInCore', 'dummy:L', 'grandOptimal'],
    quota: 0.66,
    shock: { kind: 'outsideOffer', target: 'T', text: 'A rival consortium offers Nexa Systems ₹420 crore to switch sides — its outside option jumps.', magnitude: 420 },
    teaching: 'A well-behaved (convex-like) game: the Shapley value is fair AND stable. Konkan Logistics is a dummy player: it adds exactly its standalone value to every coalition, so it receives exactly that.',
  },
  {
    id: 'metro',
    title: 'Metro Signalling Joint Venture',
    tagline: 'Three partners, a non-empty Core and a fair split inside it.',
    description: 'Three firms can jointly win a metro signalling contract. Every pair also has a viable smaller bid.',
    companies: [
      { key: 'A', name: 'Aravali Engineering', sector: 'Engineering', capability: 'Systems integration', votingWeight: 40, personality: 'rational', prefersOption: 'X' },
      { key: 'B', name: 'Bodhi Technologies', sector: 'Technology', capability: 'Signalling software', votingWeight: 35, personality: 'behavioural', prefersOption: 'Y' },
      { key: 'D', name: 'Damodar Finance', sector: 'Finance', capability: 'Working capital and bonds', votingWeight: 25, personality: 'cooperative', prefersOption: 'Y' },
    ],
    values: { A: 200, B: 160, D: 120, AB: 600, AD: 520, BD: 440, ABD: 900 },
    intended: ['coreNonEmpty', 'shapleyInCore', 'grandOptimal'],
    quota: 0.6,
    shock: { kind: 'costOverrun', target: 'A', text: 'Tunnel re-routing raises costs: every coalition containing Aravali Engineering loses 12% of its value.', magnitude: 0.12 },
    teaching: 'The course\'s Example A scaled by 2: the Shapley value (360, 300, 240) lies inside the Core.',
  },
  {
    id: 'port',
    title: 'Port Automation Bid',
    tagline: 'Every pair is strong — too strong. The Core is empty.',
    description: 'Three equally capable firms bid for a port automation contract. Any two of them can win a large share of the work on their own.',
    companies: [
      { key: 'P', name: 'Paradip Automation', sector: 'Automation', capability: 'Crane robotics', votingWeight: 34, personality: 'opportunist', prefersOption: 'X' },
      { key: 'Q', name: 'Quila Ports', sector: 'Port operations', capability: 'Terminal operations', votingWeight: 33, personality: 'rational', prefersOption: 'Y' },
      { key: 'R', name: 'Revati Digital', sector: 'Technology', capability: 'Port community software', votingWeight: 33, personality: 'adaptive', prefersOption: 'Y' },
    ],
    values: { P: 0, Q: 0, R: 0, PQ: 620, PR: 620, QR: 620, PQR: 900 },
    intended: ['coreEmpty', 'symmetric'],
    quota: 0.6,
    shock: { kind: 'costOverrun', target: 'P', text: 'Steel prices rise: every coalition containing Paradip Automation loses 8% of its value.', magnitude: 0.08 },
    teaching: 'Each pair needs 620 but the three pairs together need 1,860 > 2 × 900 = 1,800. No efficient allocation can satisfy every pair: the Core is empty, so some coalition can always block. The least-core spreads the unavoidable shortfall evenly.',
  },
  {
    id: 'hydrogen',
    title: 'Green Hydrogen Hub',
    tagline: 'A fair split that is not stable: the Shapley value lies outside the Core.',
    description: 'A land-and-grid owner is essential; two technology providers are substitutes.',
    companies: [
      { key: 'H', name: 'Himalaya Power & Land', sector: 'Infrastructure owner', capability: 'Land, water rights, grid connection', votingWeight: 50, personality: 'rational', prefersOption: 'X' },
      { key: 'E', name: 'Electra Electrolysers', sector: 'Technology', capability: 'Electrolyser stacks', votingWeight: 25, personality: 'behavioural', prefersOption: 'Y' },
      { key: 'G', name: 'Gati Hydrogen Systems', sector: 'Technology', capability: 'Compression and storage', votingWeight: 25, personality: 'opportunist', prefersOption: 'Y' },
    ],
    values: { H: 0, E: 0, G: 0, HE: 900, HG: 900, EG: 0, HEG: 1000 },
    intended: ['coreNonEmpty', 'shapleyOutsideCore', 'symmetric'],
    quota: 0.51,
    shock: { kind: 'newPartner', target: 'G', text: 'Gati receives a government grant that makes it more valuable to any coalition it joins (+₹60 crore).', magnitude: 60 },
    teaching: 'The course\'s Example C scaled by 10. The Shapley value (633, 183, 183) is fair but outside the Core: H+E (or H+G) could earn 900 alone but receive only 817 together. Core allocations give H at least 900.',
  },
  {
    id: 'defence',
    title: 'Defence Electronics Programme',
    tagline: 'Bigger is not always better: two smaller alliances beat the grand coalition.',
    description: 'Two pairs of firms have natural fits; putting all four together creates coordination costs and security-clearance friction.',
    companies: [
      { key: 'K', name: 'Kaveri Avionics', sector: 'Avionics', capability: 'Flight computers', votingWeight: 30, personality: 'rational', prefersOption: 'X' },
      { key: 'N', name: 'Nilgiri Radars', sector: 'Radar', capability: 'AESA radar modules', votingWeight: 25, personality: 'cooperative', prefersOption: 'X' },
      { key: 'S', name: 'Satpura Composites', sector: 'Materials', capability: 'Composite airframes', votingWeight: 25, personality: 'opportunist', prefersOption: 'Y' },
      { key: 'V', name: 'Vidarbha Engines', sector: 'Propulsion', capability: 'Engine integration', votingWeight: 20, personality: 'adaptive', prefersOption: 'Y' },
    ],
    values: { K: 60, N: 50, S: 40, V: 40, KN: 400, SV: 380, KS: 150, KV: 140, NS: 130, NV: 120, KNS: 460, KNV: 450, KSV: 430, NSV: 420, KNSV: 700 },
    intended: ['grandNotOptimal'],
    quota: 0.66,
    shock: { kind: 'costOverrun', target: 'K', text: 'Export-control delays: coalitions containing Kaveri Avionics lose 10% of value.', magnitude: 0.1 },
    teaching: 'The game is not superadditive: v(KN) + v(SV) = 780 > v(KNSV) = 700. The value-maximising coalition structure is {K, N} and {S, V}.',
  },
];

export function scenarioGame(sc: CoalitionScenario): TUGame {
  return gameFromLetters(
    sc.companies.map((c) => c.name),
    sc.companies.map((c) => c.key),
    sc.values,
  );
}
