import type { GameNode } from '../../engines/sequential';
import { backwardInduction } from '../../engines/sequential';

interface Laid {
  node: GameNode;
  x: number;
  y: number;
  parent?: { x: number; y: number; action: string; onPath: boolean };
}
/** SVG extensive-form tree with backward-induction highlighting. */
export function GameTree({ root, playerNames, showSolution = true, highlight, fmtPayoff = (v) => v.toFixed(0) }: { root: GameNode; playerNames: string[]; showSolution?: boolean; highlight?: string[]; fmtPayoff?: (v: number) => string }) {
  const bi = backwardInduction(root);
  const leaves: GameNode[] = [];
  const depthOf = new Map<string, number>();
  const walk = (n: GameNode, d: number) => {
    depthOf.set(n.id, d);
    if (n.kind === 'terminal') leaves.push(n);
    else n.children.forEach((c) => walk(c.node, d + 1));
  };
  walk(root, 0);
  const maxDepth = Math.max(...depthOf.values());
  const W = 640;
  const rowH = 92;
  const H = (maxDepth + 1) * rowH + 50;
  const leafX = new Map<string, number>();
  leaves.forEach((l, i) => leafX.set(l.id, 40 + ((W - 80) * (i + 0.5)) / leaves.length));
  const xOf = (n: GameNode): number => (n.kind === 'terminal' ? leafX.get(n.id)! : n.children.reduce((a, c) => a + xOf(c.node), 0) / n.children.length);
  const laid: Laid[] = [];
  const pathSet = new Set(bi.path);
  const place = (n: GameNode, parent?: Laid['parent']) => {
    const p = { node: n, x: xOf(n), y: 30 + depthOf.get(n.id)! * rowH, parent };
    laid.push(p);
    if (n.kind === 'decision')
      n.children.forEach((c, i) => place(c.node, { x: p.x, y: p.y, action: c.action, onPath: showSolution && pathSet.has(n.id) && bi.choice[n.id] === i }));
  };
  place(root);
  const optEdge = (l: Laid) => {
    if (!l.parent || !showSolution) return false;
    return l.parent.onPath;
  };
  const isChosenAtNode = (l: Laid) => {
    if (!showSolution || !l.parent) return false;
    const par = laid.find((q) => q.x === l.parent!.x && q.y === l.parent!.y && q.node.kind === 'decision');
    if (!par || par.node.kind !== 'decision') return false;
    const idx = par.node.children.findIndex((c) => c.node.id === l.node.id);
    return bi.choice[par.node.id] === idx;
  };
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[520px]" role="img" aria-label="Game tree solved by backward induction">
        {laid.map((l) =>
          l.parent ? (
            <g key={`e-${l.node.id}`}>
              <line x1={l.parent.x} y1={l.parent.y} x2={l.x} y2={l.y} stroke={optEdge(l) ? 'var(--accent, #0A8FB0)' : isChosenAtNode(l) ? '#B7791F' : '#94A3B8'} strokeWidth={optEdge(l) ? 3.5 : isChosenAtNode(l) ? 2.2 : 1.4} strokeDasharray={isChosenAtNode(l) || optEdge(l) ? undefined : '4 3'} />
              <text x={(l.parent.x + l.x) / 2 + (l.x < l.parent.x ? -6 : 6)} y={(l.parent.y + l.y) / 2 - 4} textAnchor={l.x < l.parent.x ? 'end' : 'start'} fontSize="12" className="fill-ink dark:fill-slate-200" fontWeight={600}>
                {l.parent.action}
              </text>
            </g>
          ) : null,
        )}
        {laid.map((l) =>
          l.node.kind === 'decision' ? (
            <g key={l.node.id}>
              <circle cx={l.x} cy={l.y} r={15} className="fill-white stroke-ink dark:fill-night-3 dark:stroke-slate-300" strokeWidth={1.5} />
              <text x={l.x} y={l.y + 4} textAnchor="middle" fontSize="11" fontWeight={700} className="fill-ink dark:fill-white">
                {(playerNames[l.node.player] ?? `P${l.node.player + 1}`).slice(0, 3)}
              </text>
            </g>
          ) : (
            <g key={l.node.id}>
              <rect x={l.x - 44} y={l.y - 4} width={88} height={34} rx={6} className={highlight?.includes(l.node.id) ? 'fill-amber-50 stroke-warn dark:fill-amber-900/30' : pathSet.has(l.node.id) && showSolution ? 'accent-soft' : 'fill-paper dark:fill-night-3'} stroke={pathSet.has(l.node.id) && showSolution ? 'var(--accent, #0A8FB0)' : '#94A3B8'} strokeWidth={pathSet.has(l.node.id) && showSolution ? 2 : 1} />
              <text x={l.x} y={l.y + 10} textAnchor="middle" fontSize="11.5" fontWeight={700} className="fill-ink dark:fill-white">
                {l.node.payoffs.map(fmtPayoff).join(' , ')}
              </text>
              <text x={l.x} y={l.y + 24} textAnchor="middle" fontSize="9.5" className="fill-ink-3 dark:fill-slate-400">
                ({playerNames.map((p) => p.slice(0, 3)).join(', ')})
              </text>
            </g>
          ),
        )}
      </svg>
      {showSolution && (
        <div className="muted mt-1 flex flex-wrap gap-4 text-[12px]">
          <span><span className="accent-bg mr-1 inline-block h-1 w-5 align-middle" />Equilibrium path (subgame-perfect)</span>
          <span><span className="mr-1 inline-block h-0.5 w-5 bg-warn align-middle" />Optimal reply off the path (completes the strategy)</span>
        </div>
      )}
    </div>
  );
}
