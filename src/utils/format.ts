export const fmt = (x: number | null | undefined, d = 0) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const cr = (x: number | null | undefined, d = 0) => `₹${fmt(x, d)} cr`;
export const lk = (x: number | null | undefined, d = 1) => `₹${fmt(x, d)} lakh`;
export const pct = (x: number | null | undefined, d = 0) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${(x * 100).toFixed(d)}%`);
export const rs = (x: number | null | undefined) => `₹${fmt(x, 0)}`;
export const signed = (x: number, d = 0) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), d)}`;
