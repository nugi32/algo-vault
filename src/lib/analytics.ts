import type { Report, Trade } from "./mt5";

export interface Episode {
  peakT: number; troughT: number; endT: number | null; peak: number; trough: number; depth: number; pct: number;
}
export interface Stats {
  n: number; net: number; winRate: number; pf: number; avgWin: number; avgLoss: number; payoff: number;
  expectancy: number; maxConsecLoss: number; best: number; worst: number; avgHoldH: number; top1Share: number;
}
export interface YearRow { year: number; n: number; net: number; ret: number; winRate: number; maxDD: number }
export interface StrategyRow extends Stats { id: string; maxDD: number; netToDD: number; share: number }

export function stats(tr: Trade[]): Stats {
  let gp = 0, gl = 0, wins = 0, cl = 0, mcl = 0, hold = 0, net = 0;
  let best = -Infinity, worst = Infinity;
  for (const t of tr) {
    net += t.net;
    hold += (t.close - t.open) / 3600000;
    best = Math.max(best, t.net);
    worst = Math.min(worst, t.net);
    if (t.net > 0) { gp += t.net; wins++; cl = 0; }
    else if (t.net < 0) { gl -= t.net; cl++; mcl = Math.max(mcl, cl); }
  }
  const n = tr.length || 1;
  const losses = tr.filter((t) => t.net < 0).length;
  const avgWin = wins ? gp / wins : 0;
  const avgLoss = losses ? gl / losses : 0;
  const sorted = tr.map((t) => t.net).sort((a, b) => b - a);
  const top = sorted.slice(0, Math.max(1, Math.ceil(tr.length * 0.01))).reduce((a, b) => a + b, 0);
  return {
    n: tr.length, net, winRate: (wins / n) * 100, pf: gl ? gp / gl : Infinity, avgWin, avgLoss,
    payoff: avgLoss ? avgWin / avgLoss : Infinity, expectancy: net / n, maxConsecLoss: mcl,
    best: tr.length ? best : 0, worst: tr.length ? worst : 0, avgHoldH: hold / n, top1Share: net ? (top / net) * 100 : 0,
  };
}

export function episodes(t: number[], b: number[]): Episode[] {
  const out: Episode[] = [];
  let peak = b[0], peakT = t[0];
  let cur: Episode | null = null;
  for (let i = 1; i < b.length; i++) {
    if (b[i] >= peak) {
      if (cur) { cur.endT = t[i]; out.push(cur); cur = null; }
      peak = b[i]; peakT = t[i];
    } else {
      const d = peak - b[i];
      if (!cur) cur = { peakT, troughT: t[i], endT: null, peak, trough: b[i], depth: d, pct: (d / peak) * 100 };
      else if (b[i] < cur.trough) { cur.trough = b[i]; cur.troughT = t[i]; cur.depth = d; cur.pct = (d / peak) * 100; }
    }
  }
  if (cur) out.push(cur);
  return out;
}

const maxPct = (e: Episode[]) => e.reduce((m, x) => Math.max(m, x.pct), 0);

export function analyze(rep: Report) {
  const tr = rep.trades;
  const t = [tr[0].open], b = [rep.deposit];
  let bal = rep.deposit;
  for (const x of tr) { bal += x.net; t.push(x.close); b.push(bal); }

  const eps = episodes(t, b);
  const underwater: number[] = [];
  let peak = b[0], underTime = 0, sq = 0;
  for (let i = 0; i < b.length; i++) {
    peak = Math.max(peak, b[i]);
    const dd = ((peak - b[i]) / peak) * 100;
    underwater.push(-dd);
    sq += dd * dd;
    if (i > 0 && b[i - 1] < peak) underTime += t[i] - t[i - 1];
  }
  const span = Math.max(1, t[t.length - 1] - t[0]);
  const st = stats(tr);
  const maxDDabs = eps.reduce((m, x) => Math.max(m, x.depth), 0);
  const depths = eps.map((e) => e.pct).sort((a, c) => a - c);
  const q = (p: number) => (depths.length ? depths[Math.min(depths.length - 1, Math.floor(p * depths.length))] : 0);

  // Calendar breakdown, with a fresh drawdown scan per year.
  const years = new Map<number, { tr: Trade[]; t: number[]; b: number[]; start: number }>();
  const months: Record<string, number> = {};
  let run = rep.deposit;
  for (const x of tr) {
    const d = new Date(x.close);
    const y = d.getUTCFullYear();
    if (!years.has(y)) years.set(y, { tr: [], t: [x.close], b: [run], start: run });
    const g = years.get(y)!;
    run += x.net;
    g.tr.push(x); g.t.push(x.close); g.b.push(run);
    const mk = `${y}-${d.getUTCMonth()}`;
    months[mk] = (months[mk] ?? 0) + x.net;
  }
  const yearRows: YearRow[] = [...years.entries()].map(([year, g]) => {
    const s = stats(g.tr);
    return { year, n: s.n, net: s.net, ret: (s.net / g.start) * 100, winRate: s.winRate, maxDD: maxPct(episodes(g.t, g.b)) };
  });

  const byStrat = new Map<string, Trade[]>();
  for (const x of tr) {
    if (!byStrat.has(x.strategy)) byStrat.set(x.strategy, []);
    byStrat.get(x.strategy)!.push(x);
  }
  const strategies: StrategyRow[] = [...byStrat.entries()].sort().map(([id, list]) => {
    const s = stats(list);
    let c = 0, pk = 0, dd = 0;
    for (const x of list) { c += x.net; pk = Math.max(pk, c); dd = Math.max(dd, pk - c); }
    return { ...s, id, maxDD: dd, netToDD: dd ? s.net / dd : Infinity, share: st.net ? (s.net / st.net) * 100 : 0 };
  });

  return {
    t, b, underwater, eps, stats: st, years: yearRows, months, strategies,
    maxDDabs, maxDDpct: maxPct(eps), ulcer: Math.sqrt(sq / b.length), underwaterPct: (underTime / span) * 100,
    recovery: maxDDabs ? st.net / maxDDabs : Infinity,
    depthMedian: q(0.5), depthP90: q(0.9),
    longestUnderDays: eps.reduce((m, e) => Math.max(m, ((e.endT ?? t[t.length - 1]) - e.peakT) / 86400000), 0),
  };
}

// Replay the trade history with another deposit and lot multiplier.
export function ddFor(tr: Trade[], deposit: number, mult: number) {
  let b = deposit, peak = deposit, m = 0;
  for (const x of tr) {
    b += x.net * mult;
    if (b <= 0) return 100;
    peak = Math.max(peak, b);
    m = Math.max(m, (peak - b) / peak);
  }
  return m * 100;
}
export function maxMultiplier(tr: Trade[], deposit: number, tolPct: number) {
  let lo = 0, hi = 2000;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (ddFor(tr, deposit, mid) <= tolPct) lo = mid; else hi = mid;
  }
  return lo;
}
export function minDeposit(tr: Trade[], mult: number, tolPct: number) {
  let lo = 1, hi = 1e8;
  for (let i = 0; i < 50; i++) {
    const mid = Math.sqrt(lo * hi);
    if (ddFor(tr, mid, mult) <= tolPct) hi = mid; else lo = mid;
  }
  return hi;
}
