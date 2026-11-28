/** Simulation-mode parameter definitions (units, ranges, defaults) for each game. */
export interface ParamDef {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  default: number;
  help: string;
}
export const EV_PARAMS: ParamDef[] = [
  { key: 'a0', label: 'Demand intercept (a)', unit: '₹ lakh', min: 26, max: 40, step: 1, default: 32, help: 'Maximum price buyers would pay in the quantity-competition phase: P = a − bQ.' },
  { key: 'b', label: 'Demand sensitivity (b)', unit: '₹ lakh per 100 cars', min: 0.06, max: 0.16, step: 0.01, default: 0.1, help: 'How fast price falls as total output rises.' },
  { key: 'growth', label: 'Market growth', unit: '% per quarter', min: 0, max: 0.1, step: 0.01, default: 0.04, help: 'Quarterly growth of demand.' },
  { key: 'demandVol', label: 'Demand uncertainty', unit: 'σ (fraction)', min: 0, max: 0.2, step: 0.01, default: 0.05, help: 'Standard deviation of random demand shocks.' },
  { key: 'lambda', label: 'Price sensitivity (λ)', unit: 'per ₹ lakh', min: 0.2, max: 0.6, step: 0.01, default: 0.35, help: 'Logit price sensitivity in the differentiated pricing phase (lower = more differentiation).' },
  { key: 'marketSize0', label: 'Potential market (pricing phase)', unit: '100 cars / quarter', min: 100, max: 220, step: 5, default: 150, help: 'Number of potential buyers in quarter 5.' },
  { key: 'capexPerUnit', label: 'Capacity cost', unit: '₹ cr per 100-car capacity', min: 3, max: 10, step: 0.5, default: 6, help: 'Investment cost of capacity.' },
  { key: 'nRivals', label: 'Number of rivals', unit: 'firms', min: 2, max: 3, step: 1, default: 3, help: 'Computer-controlled competitors.' },
];
export const SC_PARAMS: ParamDef[] = [
  { key: 'demand', label: 'Monthly demand', unit: 'thousand units', min: 6, max: 14, step: 1, default: 10, help: 'Castings required per month.' },
  { key: 'nSuppliers', label: 'Number of suppliers', unit: 'suppliers', min: 5, max: 8, step: 1, default: 6, help: 'Suppliers in the market.' },
  { key: 'priorReliable', label: 'Share of reliable suppliers', unit: 'probability', min: 0.2, max: 0.9, step: 0.05, default: 0.55, help: 'Prior probability that a supplier is reliable.' },
  { key: 'spotPrice', label: 'Spot price', unit: '₹ per unit', min: 1100, max: 1600, step: 25, default: 1250, help: 'Emergency spot-market price.' },
  { key: 'disruptionCostPerUnit', label: 'Shortage cost', unit: '₹ per unit short', min: 1000, max: 5000, step: 250, default: 2500, help: 'Lost contribution when production stops for lack of parts.' },
  { key: 'escapeCostPerUnit', label: 'Escaped-defect cost', unit: '₹ per unit', min: 1000, max: 6000, step: 250, default: 3000, help: 'Warranty/field cost of a defect that passes inspection.' },
  { key: 'auditCost', label: 'Audit cost', unit: '₹ lakh', min: 0.5, max: 10, step: 0.5, default: 3, help: 'Cost of one factory audit.' },
];
export const CC_PARAMS: ParamDef[] = [
  { key: 'synergyScale', label: 'Synergy level', unit: '× scenario surplus', min: 0, max: 2, step: 0.1, default: 1, help: 'Scales every coalition\'s value above the sum of its members\' standalone values.' },
  { key: 'delayCost', label: 'Negotiation delay cost', unit: 'fraction per round', min: 0, max: 0.1, step: 0.01, default: 0.02, help: 'Share of coalition value lost per rejected negotiation round.' },
  { key: 'quota', label: 'Voting threshold', unit: 'share of weight', min: 0.5, max: 0.9, step: 0.01, default: 0.66, help: 'Approval threshold in the consortium board.' },
  { key: 'shockProb', label: 'Shock probability', unit: 'probability', min: 0, max: 1, step: 0.05, default: 1, help: 'Chance the stage-7 shock occurs.' },
  { key: 'playerIndex', label: 'Company you represent', unit: 'index', min: 0, max: 3, step: 1, default: 0, help: 'Which company the automated strategy plays.' },
];
