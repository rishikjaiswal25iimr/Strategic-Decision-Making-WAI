/**
 * One-to-one two-sided matching (Gale–Shapley deferred acceptance).
 * proposerPrefs[i] = ordered list of receiver indices (most preferred first).
 * receiverPrefs[j] = ordered list of proposer indices.
 * Agents unlisted in a preference list are considered unacceptable.
 */
export interface DAEvent {
  step: number;
  proposer: number;
  receiver: number;
  result: 'held' | 'rejected' | 'replaced';
  displaced?: number;
}
export interface DAResult {
  proposerMatch: (number | null)[]; // receiver matched to each proposer
  receiverMatch: (number | null)[];
  events: DAEvent[];
  rounds: number;
}

export function galeShapley(proposerPrefs: number[][], receiverPrefs: number[][]): DAResult {
  const nP = proposerPrefs.length;
  const nR = receiverPrefs.length;
  const rank = receiverPrefs.map((pref) => {
    const r = new Map<number, number>();
    pref.forEach((p, k) => r.set(p, k));
    return r;
  });
  const next = new Array(nP).fill(0);
  const pm: (number | null)[] = new Array(nP).fill(null);
  const rm: (number | null)[] = new Array(nR).fill(null);
  const events: DAEvent[] = [];
  let step = 0;
  let rounds = 0;
  // Round-based (all free proposers propose simultaneously each round) for clearer visualisation
  for (;;) {
    const free = [...Array(nP).keys()].filter((i) => pm[i] === null && next[i] < proposerPrefs[i].length);
    if (!free.length) break;
    rounds++;
    for (const i of free) {
      const j = proposerPrefs[i][next[i]++];
      step++;
      const ri = rank[j].get(i);
      if (ri === undefined) {
        events.push({ step, proposer: i, receiver: j, result: 'rejected' });
        continue;
      }
      const cur = rm[j];
      if (cur === null) {
        rm[j] = i;
        pm[i] = j;
        events.push({ step, proposer: i, receiver: j, result: 'held' });
      } else if (ri < (rank[j].get(cur) ?? Infinity)) {
        rm[j] = i;
        pm[i] = j;
        pm[cur] = null;
        events.push({ step, proposer: i, receiver: j, result: 'replaced', displaced: cur });
      } else {
        events.push({ step, proposer: i, receiver: j, result: 'rejected' });
      }
    }
  }
  return { proposerMatch: pm, receiverMatch: rm, events, rounds };
}

function prefers(pref: number[], a: number | null, b: number | null): boolean {
  // does the agent strictly prefer a to b? (null = unmatched; unlisted = unacceptable)
  const ra = a === null ? Infinity : pref.indexOf(a) < 0 ? Infinity : pref.indexOf(a);
  const rb = b === null ? Infinity : pref.indexOf(b) < 0 ? Infinity : pref.indexOf(b);
  if (a !== null && pref.indexOf(a) < 0) return false;
  return ra < rb;
}

/** Blocking pairs (i, j): both strictly prefer each other to their current partners. */
export function blockingPairs(proposerPrefs: number[][], receiverPrefs: number[][], proposerMatch: (number | null)[]): [number, number][] {
  const nR = receiverPrefs.length;
  const rm: (number | null)[] = new Array(nR).fill(null);
  proposerMatch.forEach((j, i) => {
    if (j !== null) rm[j] = i;
  });
  const out: [number, number][] = [];
  for (let i = 0; i < proposerPrefs.length; i++)
    for (let j = 0; j < nR; j++) {
      if (proposerMatch[i] === j) continue;
      if (prefers(proposerPrefs[i], j, proposerMatch[i]) && prefers(receiverPrefs[j], i, rm[j])) out.push([i, j]);
    }
  return out;
}

export function isStable(proposerPrefs: number[][], receiverPrefs: number[][], proposerMatch: (number | null)[]): boolean {
  return blockingPairs(proposerPrefs, receiverPrefs, proposerMatch).length === 0;
}

/** Rank (0 = first choice) each agent obtains; null if unmatched. */
export function matchRanks(prefs: number[][], match: (number | null)[]): (number | null)[] {
  return match.map((m, i) => (m === null ? null : prefs[i].indexOf(m)));
}

/** Greedy "highest joint score first" matching for comparison (not generally stable). */
export function greedyMatching(score: number[][]): (number | null)[] {
  const nP = score.length;
  const nR = score[0]?.length ?? 0;
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < nP; i++) for (let j = 0; j < nR; j++) pairs.push([score[i][j], i, j]);
  pairs.sort((a, b) => b[0] - a[0]);
  const pm: (number | null)[] = new Array(nP).fill(null);
  const usedR = new Set<number>();
  for (const [, i, j] of pairs) {
    if (pm[i] === null && !usedR.has(j)) {
      pm[i] = j;
      usedR.add(j);
    }
  }
  return pm;
}

/** Convert a utility matrix into a strict preference ordering (descending utility, ties by index). */
export function prefsFromUtility(u: number[][]): number[][] {
  return u.map((row) => row.map((x, j) => [x, j] as [number, number]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, j]) => j));
}
