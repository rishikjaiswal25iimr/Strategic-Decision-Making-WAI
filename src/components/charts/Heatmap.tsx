export function Heatmap({ xs, ys, value, xLabel, yLabel, fmtV, higherIsBetter = true }: { xs: number[]; ys: number[]; value: (x: number, y: number) => number | null; xLabel: string; yLabel: string; fmtV: (v: number) => string; higherIsBetter?: boolean }) {
  const vals = ys.flatMap((y) => xs.map((x) => value(x, y))).filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const color = (v: number) => {
    let t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    if (!higherIsBetter) t = 1 - t;
    // diverging: red (bad) → paper → green (good)
    const mix = (a: number[], b: number[], u: number) => a.map((c, i) => Math.round(c + (b[i] - c) * u));
    const c = t < 0.5 ? mix([180, 35, 24], [238, 242, 246], t * 2) : mix([238, 242, 246], [19, 121, 91], (t - 0.5) * 2);
    return `rgb(${c.join(',')})`;
  };
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-[12px]">
        <tbody>
          {ys.slice().reverse().map((y) => (
            <tr key={y}>
              <th className="pr-2 text-right font-semibold text-ink-3">{y}</th>
              {xs.map((x) => {
                const v = value(x, y);
                return (
                  <td key={x} className="h-9 min-w-[64px] rounded text-center font-semibold" style={{ background: v === null ? 'transparent' : color(v), color: v !== null && Math.abs((v - lo) / Math.max(1e-9, hi - lo) - 0.5) > 0.3 ? 'white' : '#13203A' }} title={v === null ? '' : `${xLabel} ${x}, ${yLabel} ${y}: ${fmtV(v)}`}>
                    {v === null ? '…' : fmtV(v)}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr>
            <td />
            {xs.map((x) => (
              <th key={x} className="pt-1 text-center font-semibold text-ink-3">{x}</th>
            ))}
          </tr>
        </tbody>
      </table>
      <div className="muted mt-1 text-[12px]">Horizontal: {xLabel}. Vertical: {yLabel}. Green = better outcome, red = worse.</div>
    </div>
  );
}
