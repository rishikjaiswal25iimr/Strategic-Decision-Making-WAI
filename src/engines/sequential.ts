/**
 * Finite extensive-form games of perfect information, solved by backward induction.
 */
export interface TerminalNode {
  kind: 'terminal';
  id: string;
  payoffs: number[]; // indexed by player
  label?: string;
}
export interface DecisionNode {
  kind: 'decision';
  id: string;
  player: number;
  label?: string;
  children: { action: string; node: GameNode }[];
}
export type GameNode = TerminalNode | DecisionNode;

export interface BIResult {
  /** value vector at each node */
  values: Record<string, number[]>;
  /** chosen action index at each decision node (first among ties) */
  choice: Record<string, number>;
  /** all optimal actions at each decision node (ties) */
  ties: Record<string, number[]>;
  /** node ids along the equilibrium path */
  path: string[];
  /** equilibrium payoff vector */
  outcome: number[];
}

const TOL = 1e-9;

export function backwardInduction(root: GameNode): BIResult {
  const values: Record<string, number[]> = {};
  const choice: Record<string, number> = {};
  const ties: Record<string, number[]> = {};
  const solve = (n: GameNode): number[] => {
    if (n.kind === 'terminal') {
      values[n.id] = n.payoffs;
      return n.payoffs;
    }
    const childVals = n.children.map((c) => solve(c.node));
    let best = -Infinity;
    for (const v of childVals) best = Math.max(best, v[n.player]);
    const opt = childVals.map((v, i) => (v[n.player] >= best - TOL ? i : -1)).filter((i) => i >= 0);
    ties[n.id] = opt;
    choice[n.id] = opt[0];
    values[n.id] = childVals[opt[0]];
    return values[n.id];
  };
  const outcome = solve(root);
  const path: string[] = [];
  let cur: GameNode = root;
  for (;;) {
    path.push(cur.id);
    if (cur.kind === 'terminal') break;
    cur = cur.children[choice[cur.id]].node;
  }
  return { values, choice, ties, path, outcome };
}

export function findNode(root: GameNode, id: string): GameNode | null {
  if (root.id === id) return root;
  if (root.kind === 'terminal') return null;
  for (const c of root.children) {
    const f = findNode(c.node, id);
    if (f) return f;
  }
  return null;
}

/** All decision nodes of a player (used to print a complete contingent strategy). */
export function decisionNodes(root: GameNode, player?: number): DecisionNode[] {
  const out: DecisionNode[] = [];
  const walk = (n: GameNode) => {
    if (n.kind === 'terminal') return;
    if (player === undefined || n.player === player) out.push(n);
    n.children.forEach((c) => walk(c.node));
  };
  walk(root);
  return out;
}

/**
 * Credibility of a threatened action at a node: a threat is credible only if carrying
 * it out is (weakly) optimal for the threatening player once that node is reached.
 */
export function isThreatCredible(root: GameNode, nodeId: string, threatenedAction: number): { credible: boolean; threatPayoff: number; bestPayoff: number } {
  const bi = backwardInduction(root);
  const node = findNode(root, nodeId);
  if (!node || node.kind === 'terminal') return { credible: false, threatPayoff: NaN, bestPayoff: NaN };
  const tp = bi.values[node.children[threatenedAction].node.id][node.player];
  const bp = bi.values[node.id][node.player];
  return { credible: tp >= bp - TOL, threatPayoff: tp, bestPayoff: bp };
}

/** Classic entry-deterrence tree helper (entrant moves first, incumbent responds). */
export function entryGame(p: { enterAccommodate: [number, number]; enterFight: [number, number]; stayOut: [number, number] }, names = ['Entrant', 'Incumbent']): GameNode {
  return {
    kind: 'decision',
    id: 'root',
    player: 0,
    label: names[0],
    children: [
      {
        action: 'Enter',
        node: {
          kind: 'decision',
          id: 'inc',
          player: 1,
          label: names[1],
          children: [
            { action: 'Accommodate', node: { kind: 'terminal', id: 'EA', payoffs: p.enterAccommodate } },
            { action: 'Fight', node: { kind: 'terminal', id: 'EF', payoffs: p.enterFight } },
          ],
        },
      },
      { action: 'Stay out', node: { kind: 'terminal', id: 'SO', payoffs: p.stayOut } },
    ],
  };
}
