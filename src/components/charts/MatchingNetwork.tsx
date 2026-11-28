export function MatchingNetwork({ left, right, match, blocking = [], proposals = [] }: { left: string[]; right: string[]; match: (number | null)[]; blocking?: [number, number][]; proposals?: { from: number; to: number; ok: boolean }[] }) {
  const W = 520;
  const rowH = 52;
  const H = Math.max(left.length, right.length) * rowH + 20;
  const ly = (i: number) => 30 + i * rowH;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Two-sided matching network">
      {proposals.map((p, k) => (
        <line key={`p${k}`} x1={150} y1={ly(p.from)} x2={370} y2={ly(p.to)} stroke={p.ok ? '#94A3B8' : '#B42318'} strokeOpacity={0.5} strokeDasharray="3 3" />
      ))}
      {blocking.map(([i, j], k) => (
        <line key={`b${k}`} x1={150} y1={ly(i)} x2={370} y2={ly(j)} stroke="#B42318" strokeWidth={2} strokeDasharray="6 4" />
      ))}
      {match.map((j, i) => (j === null ? null : <line key={`m${i}`} x1={150} y1={ly(i)} x2={370} y2={ly(j)} stroke="var(--accent, #0E8A63)" strokeWidth={3.5} />))}
      {left.map((n, i) => (
        <g key={`l${i}`}>
          <rect x={10} y={ly(i) - 16} width={140} height={32} rx={8} className="fill-white stroke-ink/30 dark:fill-night-3" />
          <text x={80} y={ly(i) + 4} textAnchor="middle" fontSize="12" fontWeight={600} className="fill-ink dark:fill-white">{n}</text>
        </g>
      ))}
      {right.map((n, j) => (
        <g key={`r${j}`}>
          <rect x={370} y={ly(j) - 16} width={140} height={32} rx={8} className="fill-white stroke-ink/30 dark:fill-night-3" />
          <text x={440} y={ly(j) + 4} textAnchor="middle" fontSize="12" fontWeight={600} className="fill-ink dark:fill-white">{n}</text>
        </g>
      ))}
    </svg>
  );
}
