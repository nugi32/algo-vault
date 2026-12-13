export const money = (n: number, d = 2) =>
  (n < 0 ? "-" : "") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) + "%" : "n/a");
export const ratio = (n: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : "n/a");
export const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const dt = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");
