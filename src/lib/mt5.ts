import type { Workbook, ChartData } from "./xlsx";

export interface Trade {
  seq: number; strategy: string; side: string; open: number; close: number; vol: number;
  openPrice: number; closePrice: number; profit: number; swap: number; comm: number; net: number; comment: string;
}
export interface Report {
  fileName: string; expert: string; symbol: string; period: string; currency: string; leverage: string;
  deposit: number; inputs: string[]; summary: [string, string][]; trades: Trade[]; charts: ChartData[];
  contract: number; fallbackPairs: number; deals: number;
}

interface Deal {
  time: number; type: string; dir: string; vol: number; price: number;
  comm: number; swap: number; profit: number; comment: string; used: boolean;
}

export const num = (s?: string) => {
  if (s === undefined) return 0;
  let t = s.replace(/\s/g, "");
  if (/^-?\d+,\d+$/.test(t)) t = t.replace(",", ".");
  return parseFloat(t) || 0;
};
export const toTime = (s: string) => {
  const m = /(\d{4})[.\-/](\d+)[.\-/](\d+)(?:[ T](\d+):(\d+)(?::(\d+))?)?/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) : 0;
};
export interface ParseOpts { deposit?: number; symbol?: string; expert?: string }
const key = (x: number) => x.toFixed(5);
const colOrder = (a: string, b: string) => (a.length !== b.length ? a.length - b.length : a < b ? -1 : 1);

function pairs(c: Record<string, string>): [string, string][] {
  const k = Object.keys(c).sort(colOrder);
  const out: [string, string][] = [];
  for (let i = 0; i < k.length - 1; i++) {
    if (c[k[i]].endsWith(":") && !c[k[i + 1]].endsWith(":")) out.push([c[k[i]].slice(0, -1), c[k[i + 1]]]);
  }
  return out;
}

function barMinutes(period: string) {
  const m = /^([MHDW])(\d+)/.exec(period.trim());
  if (!m) return 0;
  return +m[2] * ({ M: 1, H: 60, D: 1440, W: 10080 } as Record<string, number>)[m[1]];
}

export function parseMt5(wb: Workbook, fileName: string, opts: ParseOpts = {}): Report {
  const rows = wb.rows;
  const keys = [...rows.keys()].sort((a, b) => a - b);
  const only = (name: string) =>
    keys.find((r) => {
      const c = rows.get(r)!;
      return Object.keys(c).length === 1 && c.A === name;
    });
  const rRes = only("Results");
  const rOrd = only("Orders");
  const rDeal = only("Deals");
  if (rRes === undefined || rDeal === undefined)
    throw new Error("This does not look like an MT5 Strategy Tester report (Results or Deals section not found).");

  const settings: Record<string, string> = {};
  const inputs: string[] = [];
  for (const r of keys) {
    if (r >= rRes) break;
    const c = rows.get(r)!;
    const ps = pairs(c);
    for (const [k, v] of ps) (k === "Inputs" ? inputs.push(v) : (settings[k] = v));
    if (!ps.length && c.D) inputs.push(c.D);
  }

  if (opts.symbol && !settings["Symbol"]) settings["Symbol"] = opts.symbol;
  if (opts.expert && !settings["Expert"]) settings["Expert"] = opts.expert;
  const summary: [string, string][] = [];
  for (const r of keys) {
    if (r > rRes && r < (rOrd ?? rDeal)) summary.push(...pairs(rows.get(r)!));
  }

  // Default hold length per strategy, read from the input headers.
  const hold: Record<string, number> = {};
  for (const line of inputs) {
    const m = /=== Strategy (\d+) .*default hold (\d+) bars/.exec(line);
    if (m) hold[m[1]] = +m[2];
  }
  const period = settings["Period"] ?? "";
  const barMs = barMinutes(period) * 60000;

  // Map deal columns by header names so the layout may vary between exports.
  const head = rows.get(rDeal + 1) ?? {};
  const col: Record<string, string> = {};
  for (const [c, name] of Object.entries(head)) col[name] = c;
  const need = ["Time", "Type", "Direction", "Volume", "Price", "Profit"];
  for (const n of need) if (!col[n]) throw new Error(`Deals table is missing the "${n}" column.`);

  let deposit = num(settings["Initial Deposit"]);
  const entries: Deal[] = [];
  const events: Deal[] = [];
  let dealCount = 0;
  for (const r of keys) {
    if (r <= rDeal + 1) continue;
    const c = rows.get(r)!;
    const type = c[col["Type"]];
    if (!type) continue;
    dealCount++;
    if (type === "balance") {
      if (events.length === 0) deposit = num(c[col["Profit"]]) || deposit;
      continue;
    }
    const d: Deal = {
      time: toTime(c[col["Time"]]), type, dir: c[col["Direction"]] ?? "", vol: num(c[col["Volume"]]),
      price: num(c[col["Price"]]), comm: num(c[col["Commission"]]), swap: num(c[col["Swap"]]),
      profit: num(c[col["Profit"]]), comment: c[col["Comment"]] ?? "", used: false,
    };
    events.push(d);
    if (d.dir === "in") entries.push(d);
  }

  if (!deposit) {
    deposit = opts.deposit ?? 1000;
    summary.push(["Initial deposit (assumed)", String(deposit)]);
  }

  // Exit deals carry no strategy tag, so the entry is recovered from the exit price
  // and profit: entry = exit +/- profit / (volume * contract size).
  const entryKeys = new Set(entries.map((e) => key(e.price)));
  const exits = events.filter((e) => e.dir === "out").slice(0, 400);
  let contract = 100000;
  let bestHits = -1;
  for (const cs of [100000, 1000, 100, 10, 1]) {
    let hits = 0;
    for (const o of exits) {
      const sign = o.type === "buy" ? 1 : -1;
      if (entryKeys.has(key(o.price + (sign * o.profit) / (o.vol * cs)))) hits++;
    }
    if (hits > bestHits) { bestHits = hits; contract = cs; }
  }

  const open = new Map<string, Deal[]>();
  const live = new Set<Deal>();
  const trades: Trade[] = [];
  let fallbackPairs = 0;
  for (const e of events) {
    if (e.dir === "in") {
      const k = key(e.price);
      if (!open.has(k)) open.set(k, []);
      open.get(k)!.push(e);
      live.add(e);
      continue;
    }
    if (e.dir !== "out") continue;
    const sign = e.type === "buy" ? 1 : -1;
    const want = e.type === "buy" ? "sell" : "buy";
    const implied = e.price + (sign * e.profit) / (e.vol * contract);
    let pool: Deal[] = [];
    for (const off of [0, 1e-5, -1e-5]) {
      pool = (open.get(key(implied + off)) ?? []).filter((x) => !x.used && x.type === want);
      if (pool.length) break;
    }
    let pick: Deal | undefined;
    if (pool.length) {
      // Several open positions can share an entry price; prefer the one whose age is closest to its default hold.
      let best = Infinity;
      for (const x of pool) {
        const sid = /_(\d+)$/.exec(x.comment)?.[1];
        const bars = barMs ? (e.time - x.time) / barMs : 0;
        const score = sid && hold[sid] && barMs ? Math.abs(bars - hold[sid]) : 0;
        if (score < best) { best = score; pick = x; }
      }
    } else {
      fallbackPairs++;
      for (const x of live) if (x.type === want && Math.abs(x.vol - e.vol) < 1e-9) { pick = x; break; }
    }
    if (!pick) continue;
    pick.used = true;
    live.delete(pick);
    const comm = pick.comm + e.comm;
    const swap = pick.swap + e.swap;
    trades.push({
      seq: trades.length + 1, strategy: /_(\d+)$/.exec(pick.comment)?.[1] ?? "?", side: pick.type,
      open: pick.time, close: e.time, vol: e.vol, openPrice: pick.price, closePrice: e.price,
      profit: e.profit, swap, comm, net: e.profit + swap + comm, comment: pick.comment,
    });
  }
  if (!trades.length) throw new Error("No closed trades were found in the Deals table.");

  return {
    fileName, expert: settings["Expert"] ?? "", symbol: settings["Symbol"] ?? "", period,
    currency: settings["Currency"] ?? "", leverage: settings["Leverage"] ?? "", deposit, inputs,
    summary, trades, charts: wb.charts, contract, fallbackPairs, deals: dealCount,
  };
}
