import { pureNash, dominance, mixed2x2, paretoOptimalCells, type MatrixGame } from '../../engines/normalForm';

export function PayoffMatrix({ game, editable, onChange, highlight, showAnalysis = true, fmtV = (v) => (Math.round(v * 10) / 10).toString() }: { game: MatrixGame; editable?: boolean; onChange?: (g: MatrixGame) => void; highlight?: [number, number]; showAnalysis?: boolean; fmtV?: (v: number) => string }) {
  const ne = showAnalysis ? pureNash(game) : [];
  const dm = dominance(game);
  const pareto = showAnalysis ? paretoOptimalCells(game) : [];
  const isNE = (i: number, j: number) => ne.some((e) => e.row === i && e.col === j);
  const set = (i: number, j: number, k: 0 | 1, v: number) => {
    if (!onChange || !Number.isFinite(v)) return;
    const p = game.payoffs.map((r) => r.map((c) => [...c] as [number, number]));
    p[i][j][k] = v;
    onChange({ ...game, payoffs: p });
  };
  const mixed = showAnalysis && game.rowLabels.length === 2 && game.colLabels.length === 2 ? mixed2x2(game) : null;
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="mx-auto border-separate border-spacing-1 text-[13.5px]">
          <thead>
            <tr>
              <th className="p-1 text-right text-[12px] font-semibold text-ink-3">
                <span className="accent-text">{game.rowPlayer ?? 'Row'}</span> ↓ / <span className="text-warn">{game.colPlayer ?? 'Column'}</span> →
              </th>
              {game.colLabels.map((c, j) => (
                <th key={j} className={`px-3 py-1 text-center font-semibold text-warn ${dm.colDominated.some((d) => d.strategy === j) && showAnalysis ? 'line-through opacity-60' : ''}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {game.rowLabels.map((r, i) => (
              <tr key={i}>
                <th className={`accent-text px-2 text-right font-semibold ${dm.rowDominated.some((d) => d.strategy === i) && showAnalysis ? 'line-through opacity-60' : ''}`}>{r}</th>
                {game.colLabels.map((_, j) => {
                  const [a, b] = game.payoffs[i][j];
                  const hi = highlight && highlight[0] === i && highlight[1] === j;
                  return (
                    <td key={j} className={`min-w-[110px] rounded-lg border px-2 py-2 text-center ${isNE(i, j) ? 'border-2 accent-border accent-soft' : 'border-ink/10 bg-white dark:border-white/10 dark:bg-night-3'} ${hi ? 'ring-2 ring-warn' : ''}`}>
                      {editable ? (
                        <div className="flex items-center justify-center gap-1">
                          <input aria-label={`${r} payoff to row`} className="field w-14 px-1 py-0.5 text-center" type="number" value={a} onChange={(e) => set(i, j, 0, Number(e.target.value))} />
                          <input aria-label={`${r} payoff to column`} className="field w-14 px-1 py-0.5 text-center" type="number" value={b} onChange={(e) => set(i, j, 1, Number(e.target.value))} />
                        </div>
                      ) : (
                        <div className="font-bold">
                          <span className="accent-text">{fmtV(a)}</span>
                          <span className="muted">, </span>
                          <span className="text-warn">{fmtV(b)}</span>
                        </div>
                      )}
                      {showAnalysis && (
                        <div className="mt-0.5 flex justify-center gap-1 text-[10.5px] font-semibold">
                          {isNE(i, j) && <span className="accent-text">Nash</span>}
                          {pareto.some(([x, y]) => x === i && y === j) && <span className="muted">Pareto</span>}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {showAnalysis && (
        <ul className="mt-2 space-y-0.5 text-[13px]">
          <li>
            <b>Pure Nash equilibria:</b> {ne.length ? ne.map((e) => `(${game.rowLabels[e.row]}, ${game.colLabels[e.col]})`).join(', ') : 'none — look for a mixed strategy equilibrium'}
          </li>
          <li>
            <b>Dominant strategies:</b> {game.rowPlayer ?? 'Row'}: {dm.rowDominant !== null ? game.rowLabels[dm.rowDominant] : 'none'}; {game.colPlayer ?? 'Column'}: {dm.colDominant !== null ? game.colLabels[dm.colDominant] : 'none'}
          </li>
          {mixed && (
            <li>
              <b>Mixed equilibrium:</b>{' '}
              {mixed.kind === 'interior'
                ? `${game.rowPlayer ?? 'Row'} plays ${game.rowLabels[0]} with p = ${mixed.p.toFixed(3)}; ${game.colPlayer ?? 'Column'} plays ${game.colLabels[0]} with q = ${mixed.q.toFixed(3)} (expected payoffs ${mixed.rowValue.toFixed(2)}, ${mixed.colValue.toFixed(2)}).`
                : mixed.reason}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
