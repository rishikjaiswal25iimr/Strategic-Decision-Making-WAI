/**
 * Bayesian updating over a discrete set of types.
 * posterior(t | s) = P(s | t) · prior(t) / Σ_u P(s | u) · prior(u)
 */
export interface BayesStep {
  signal: string;
  likelihoods: number[]; // P(signal | type) for each type
  prior: number[];
  posterior: number[];
  evidence: number; // P(signal)
  impossible: boolean;
}

export function normalize(ps: number[]): number[] {
  const s = ps.reduce((a, b) => a + Math.max(0, b), 0);
  if (s <= 0) return ps.map(() => 1 / ps.length);
  return ps.map((p) => Math.max(0, p) / s);
}

export function bayesUpdate(prior: number[], likelihoods: number[], signal = ''): BayesStep {
  const p = normalize(prior);
  const l = likelihoods.map((x) => Math.min(1, Math.max(0, x)));
  const joint = p.map((pi, i) => pi * l[i]);
  const evidence = joint.reduce((a, b) => a + b, 0);
  if (evidence <= 1e-15) {
    // Impossible evidence under the model: keep prior, flag it.
    return { signal, likelihoods: l, prior: p, posterior: p.slice(), evidence: 0, impossible: true };
  }
  return { signal, likelihoods: l, prior: p, posterior: joint.map((j) => j / evidence), evidence, impossible: false };
}

/** Sequentially apply a list of signals. */
export function bayesSequence(prior: number[], signals: { signal: string; likelihoods: number[] }[]): BayesStep[] {
  const steps: BayesStep[] = [];
  let cur = prior;
  for (const s of signals) {
    const st = bayesUpdate(cur, s.likelihoods, s.signal);
    steps.push(st);
    cur = st.posterior;
  }
  return steps;
}

/** Binary type (Good/Bad) convenience: returns P(Good | signal). */
export function binaryPosterior(priorGood: number, pSignalGivenGood: number, pSignalGivenBad: number): number {
  return bayesUpdate([priorGood, 1 - priorGood], [pSignalGivenGood, pSignalGivenBad]).posterior[0];
}

/**
 * Expected value of (perfect or imperfect) information for a binary decision:
 * choose action maximising expected payoff, with payoff[action][type].
 */
export function valueOfInformation(prior: number[], payoff: number[][], signalLik: number[][]): { withoutInfo: number; withInfo: number; voi: number } {
  const ev = (belief: number[]) => Math.max(...payoff.map((row) => row.reduce((s, x, t) => s + x * belief[t], 0)));
  const withoutInfo = ev(prior);
  // signalLik[s][t] = P(signal s | type t)
  let withInfo = 0;
  for (let s = 0; s < signalLik.length; s++) {
    const step = bayesUpdate(prior, signalLik[s]);
    if (step.evidence > 0) withInfo += step.evidence * ev(step.posterior);
  }
  return { withoutInfo, withInfo, voi: withInfo - withoutInfo };
}

/** Brier score of a probability forecast for a binary event (lower is better). */
export function brier(forecast: number, outcome: boolean): number {
  return (forecast - (outcome ? 1 : 0)) ** 2;
}
