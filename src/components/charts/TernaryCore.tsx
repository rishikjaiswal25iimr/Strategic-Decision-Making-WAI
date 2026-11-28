import { corePolygon3, imputationTriangle3, type TUGame } from '../../engines/cooperative';

/**
 * Ternary diagram of the imputation simplex for a 3-player game. The Core polygon is computed
 * from the actual coalition inequalities (corePolygon3), not drawn decoratively.
 */
export function TernaryCore({ game, points }: { game: TUGame; points: { label: string; x: number[]; color: string }[] }) {
  const V = game.v[7];
  const v1 = game.v[1];
  const v2 = game.v[2];
  const v3 = game.v[4];
  const W = 420;
  const H = 380;
  const pad = 40;
  // barycentric → 2D: vertex i = allocation giving everything above standalone to player i
  const surplus = V - v1 - v2 - v3;
  const A = [W / 2, pad];
  const B = [pad, H - pad];
  const C = [W - pad, H - pad];
  const toXY = (x: number[]) => {
    // normalise to shares of surplus above standalone values (imputation coordinates)
    const s = surplus > 1e-9 ? surplus : 1;
    const w = [(x[0] - v1) / s, (x[1] - v2) / s, (x[2] - v3) / s];
    return [w[0] * A[0] + w[1] * B[0] + w[2] * C[0], w[0] * A[1] + w[1] * B[1] + w[2] * C[1]];
  };
  const tri = imputationTriangle3(game);
  const core = corePolygon3(game);
  // order core vertices by angle around centroid
  const cxy = core.map(toXY);
  const cen = cxy.reduce((a, p) => [a[0] + p[0] / cxy.length, a[1] + p[1] / cxy.length], [0, 0]);
  const ordered = cxy.slice().sort((p, q) => Math.atan2(p[1] - cen[1], p[0] - cen[0]) - Math.atan2(q[1] - cen[1], q[0] - cen[0]));
  // coalition constraint lines: x_i + x_j = v(ij)  ⇔  x_k = V − v(ij)
  const lines = [
    { k: 2, val: V - game.v[3], label: `${game.players[0].split(' ')[0]}+${game.players[1].split(' ')[0]} ≥ ${game.v[3]}` },
    { k: 1, val: V - game.v[5], label: `${game.players[0].split(' ')[0]}+${game.players[2].split(' ')[0]} ≥ ${game.v[5]}` },
    { k: 0, val: V - game.v[6], label: `${game.players[1].split(' ')[0]}+${game.players[2].split(' ')[0]} ≥ ${game.v[6]}` },
  ];
  const lineSeg = (k: number, val: number) => {
    // points with x_k = val on the simplex edges (other two vary)
    const st = [v1, v2, v3];
    const others = [0, 1, 2].filter((i) => i !== k);
    const rem = V - val;
    const p1 = [0, 0, 0];
    const p2 = [0, 0, 0];
    p1[k] = val;
    p2[k] = val;
    p1[others[0]] = st[others[0]];
    p1[others[1]] = rem - st[others[0]];
    p2[others[1]] = st[others[1]];
    p2[others[0]] = rem - st[others[1]];
    return [toXY(p1), toXY(p2)];
  };
  if (!tri.length) return <p className="muted text-sm">The standalone values sum to more than v(N): no imputation exists, so the simplex is empty.</p>;
  const names = game.players.map((p) => p.split(' ')[0]);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto w-full max-w-[460px]" role="img" aria-label="Ternary diagram of allocations with the Core region">
        <polygon points={[A, B, C].map((p) => p.join(',')).join(' ')} className="fill-paper stroke-ink/40 dark:fill-night-3 dark:stroke-white/30" strokeWidth={1.2} />
        {lines.map((l, i) => {
          const [p, q] = lineSeg(l.k, l.val);
          return (
            <g key={i}>
              <line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="#B7791F" strokeDasharray="5 4" strokeWidth={1.2} />
              <text x={(p[0] + q[0]) / 2} y={(p[1] + q[1]) / 2 - 5} fontSize="10" textAnchor="middle" className="fill-warn">
                {l.label}
              </text>
            </g>
          );
        })}
        {ordered.length >= 3 && <polygon points={ordered.map((p) => p.join(',')).join(' ')} fill="rgba(19,121,91,0.22)" stroke="#13795B" strokeWidth={2} />}
        {ordered.length > 0 && ordered.length < 3 && ordered.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={4} fill="#13795B" />)}
        <text x={A[0]} y={A[1] - 12} textAnchor="middle" fontSize="12" fontWeight={700} className="fill-ink dark:fill-white">{names[0]} gets all surplus</text>
        <text x={B[0] - 4} y={B[1] + 22} textAnchor="start" fontSize="12" fontWeight={700} className="fill-ink dark:fill-white">{names[1]}</text>
        <text x={C[0] + 4} y={C[1] + 22} textAnchor="end" fontSize="12" fontWeight={700} className="fill-ink dark:fill-white">{names[2]}</text>
        {points.map((pt, i) => {
          const [x, y] = toXY(pt.x);
          return (
            <g key={i}>
              <circle cx={x} cy={y} r={6} fill={pt.color} stroke="white" strokeWidth={1.5} />
              <text x={x + 9} y={y + 4 + i * 14} fontSize="11" fontWeight={700} fill={pt.color}>
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="muted mt-1 text-center text-[12px]">
        Triangle = all efficient, individually rational allocations (imputations). Green region = {core.length ? 'the Core, computed from every coalition inequality' : 'empty: no allocation satisfies every coalition'}. Dashed lines = pair constraints.
      </p>
    </div>
  );
}
