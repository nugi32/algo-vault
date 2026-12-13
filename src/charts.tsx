export function LineChart(p: {
  y: number[]; label: (i: number) => string; height?: number; color?: string; fill?: boolean;
  fmt?: (n: number) => string; extreme?: "min" | "none"; ceil?: number;
}) {
  const { y, label, height = 240, color = "var(--ink)", fill = false, fmt = (n) => n.toFixed(0), extreme = "none", ceil } = p;
  const n = y.length;
  if (n < 2) return null;
  const W = 1000, H = height, L = 64, R = 12, T = 10, B = 24;
  const step = Math.max(1, Math.floor(n / 900));
  const idx: number[] = [];
  for (let i = 0; i < n; i += step) {
    let k = i;
    if (extreme === "min") for (let j = i; j < Math.min(n, i + step); j++) if (y[j] < y[k]) k = j;
    idx.push(k);
  }
  if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
  let lo = Infinity, hi = -Infinity;
  for (const i of idx) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); }
  if (hi === lo) hi = lo + 1;
  const pad = (hi - lo) * 0.05;
  lo -= pad; hi = ceil !== undefined ? ceil : hi + pad;
  const px = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const py = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const line = idx.map((i, k) => `${k ? "L" : "M"}${px(i).toFixed(1)},${py(y[i]).toFixed(1)}`).join("");
  const base = py(Math.min(Math.max(0, lo), hi));
  const area = `${line}L${px(n - 1).toFixed(1)},${base}L${px(0).toFixed(1)},${base}Z`;
  const yt = [0, 1, 2, 3, 4].map((k) => lo + ((hi - lo) * k) / 4);
  const xt = [0, 1, 2, 3, 4].map((k) => Math.round(((n - 1) * k) / 4));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img">
      {yt.map((v, k) => (
        <g key={k}>
          <line x1={L} x2={W - R} y1={py(v)} y2={py(v)} className="grid" />
          <text x={L - 8} y={py(v) + 4} textAnchor="end" className="tick">{fmt(v)}</text>
        </g>
      ))}
      {xt.map((i, k) => (
        <text key={k} x={px(i)} y={H - 6} textAnchor={k === 0 ? "start" : k === 4 ? "end" : "middle"} className="tick">{label(i)}</text>
      ))}
      {fill && <path d={area} fill={color} opacity="0.12" />}
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
