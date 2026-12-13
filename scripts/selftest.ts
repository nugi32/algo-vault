import { readFileSync } from "node:fs";
import { readWorkbook } from "../src/lib/xlsx";
import { parseMt5 } from "../src/lib/mt5";
import { analyze } from "../src/lib/analytics";

const file = process.argv[2] ?? "ReportTester-5059242957.xlsx";
let t0 = Date.now();
const wb = readWorkbook(new Uint8Array(readFileSync(file)));
console.log("rows", wb.rows.size, "charts", wb.charts.map((c) => `${c.title}:${c.series.map((s) => s.val.length)}`), `${Date.now() - t0}ms`);
t0 = Date.now();
const rep = parseMt5(wb, file);
const a = analyze(rep);
console.log("trades", rep.trades.length, "contract", rep.contract, "fallback pairs", rep.fallbackPairs, `${Date.now() - t0}ms`);
console.log("net", a.stats.net.toFixed(2), "final balance", a.b[a.b.length - 1].toFixed(2));
console.log("maxDD abs", a.maxDDabs.toFixed(2), "maxDD %", a.maxDDpct.toFixed(2), "PF", a.stats.pf.toFixed(4), "win%", a.stats.winRate.toFixed(2));
console.log("summary pairs", rep.summary.length, "inputs", rep.inputs.length, "years", a.years.map((y) => y.year).join(","));
console.log(a.strategies.map((s) => `${s.id}:${s.n}/${s.net.toFixed(0)}`).join(" "));
const chart = wb.charts[0]?.series[0];
console.log("chart last value", chart?.val[chart.val.length - 1], "first cat", chart?.cat[0]);

// ---- file store round trip (plain JSON files) ----
import { mkdtempSync, readFileSync as rf, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStore, type FsAdapter } from "../src/lib/store";

const dir = mkdtempSync(join(tmpdir(), "av-"));
mkdirSync(join(dir, "reports"));
const node: FsAdapter = {
  where: () => dir,
  read: async (n) => (existsSync(join(dir, n)) ? rf(join(dir, n), "utf8") : null),
  write: async (n, d) => writeFileSync(join(dir, n), d),
  remove: async (n) => rmSync(join(dir, n), { force: true }),
};
const s1 = await createStore(node);
const id = await s1.save(rep);
const s2 = await createStore(node); // fresh instance proves data survives a restart
const back = await s2.load(id);
console.log("store files", readdirSync(dir).join(","), readdirSync(join(dir, "reports")).join(","),
  "| roundtrip trades", back.trades.length, "net", back.trades.reduce((x, t) => x + t.net, 0).toFixed(2), "list", (await s2.list()).length);
await s2.remove(id);
console.log("after remove", (await createStore(node).then((s) => s.list())).length, readdirSync(join(dir, "reports")).length);

