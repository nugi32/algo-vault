import { unzipSync } from "fflate";

export type Rows = Map<number, Record<string, string>>;
export interface ChartSeries { name: string; cat: string[]; val: number[] }
export interface ChartData { title: string; series: ChartSeries[] }
export interface Workbook { rows: Rows; charts: ChartData[] }

// MT5 exports XML as UTF-16 LE with a BOM; regular Excel files use UTF-8.
const text = (u: Uint8Array) =>
  new TextDecoder(u[0] === 0xff && u[1] === 0xfe ? "utf-16le" : "utf-8").decode(u);

const unesc = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function parseRange(ref: string): { col: string; r1: number; r2: number } | null {
  const m = /\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)/.exec(ref);
  return m ? { col: m[1], r1: +m[2], r2: +m[4] } : null;
}

function rangeValues(rows: Rows, ref: string): string[] {
  const g = parseRange(ref);
  if (!g) return [];
  const out: string[] = [];
  for (let r = g.r1; r <= g.r2; r++) out.push(rows.get(r)?.[g.col] ?? "");
  return out;
}

export function readWorkbook(data: Uint8Array): Workbook {
  const files = unzipSync(data, {
    filter: (f) => /^xl\/(sharedStrings|worksheets\/sheet\d+|charts\/chart\d+)\.xml$/.test(f.name),
  });
  const names = Object.keys(files);
  const sheetName = names.filter((n) => n.includes("worksheets/")).sort()[0];
  if (!sheetName) throw new Error("No worksheet found in the file.");

  const sst: string[] = [];
  if (files["xl/sharedStrings.xml"]) {
    for (const m of text(files["xl/sharedStrings.xml"]).matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      let s = "";
      for (const t of m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) s += t[1];
      sst.push(unesc(s));
    }
  }

  const rows: Rows = new Map();
  const parts = text(files[sheetName]).split("<row ");
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    const rm = /^r="(\d+)"/.exec(p);
    if (!rm) continue;
    const cells: Record<string, string> = {};
    let any = false;
    const re = /<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let c: RegExpExecArray | null;
    while ((c = re.exec(p))) {
      const body = c[3];
      if (!body) continue;
      let v: string | undefined;
      const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
      if (vm) v = / t="s"/.test(c[2]) ? sst[+vm[1]] : unesc(vm[1]);
      else {
        const im = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
        if (im) v = unesc(im[1]);
      }
      if (v !== undefined && v !== "") {
        cells[c[1]] = v;
        any = true;
      }
    }
    if (any) rows.set(+rm[1], cells);
  }

  // Rebuild every embedded chart from the cell ranges it references.
  const charts: ChartData[] = [];
  for (const n of names.filter((x) => x.includes("charts/chart")).sort()) {
    const xml = text(files[n]);
    const title = /<c:title>[\s\S]*?<a:t>([\s\S]*?)<\/a:t>/.exec(xml)?.[1] ?? "Chart";
    const series: ChartSeries[] = [];
    for (const s of xml.split("<c:ser>").slice(1)) {
      const name = /<c:tx>[\s\S]*?<c:v>([\s\S]*?)<\/c:v>/.exec(s)?.[1] ?? "Series";
      const catRef = /<c:cat>[\s\S]*?<c:f>([\s\S]*?)<\/c:f>/.exec(s)?.[1] ?? "";
      const valRef = /<c:val>[\s\S]*?<c:f>([\s\S]*?)<\/c:f>/.exec(s)?.[1] ?? "";
      const val = rangeValues(rows, valRef).map((v) => parseFloat(v.replace(/\s/g, "")));
      series.push({ name: unesc(name), cat: rangeValues(rows, catRef), val });
    }
    charts.push({ title: unesc(title), series });
  }
  return { rows, charts };
}
