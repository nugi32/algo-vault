import type { Report, Trade } from "./mt5";

export interface ReportRow { id: number; name: string; symbol: string; expert: string; imported: number; trades: number; net: number }
export interface Store {
  list(): Promise<ReportRow[]>;
  save(r: Report): Promise<number>;
  load(id: number): Promise<Report>;
  remove(id: number): Promise<void>;
  where(): string;
}
// Minimal file access used by the store, so the same logic runs in Tauri and in Node tests.
export interface FsAdapter {
  read(name: string): Promise<string | null>;
  write(name: string, data: string): Promise<void>;
  remove(name: string): Promise<void>;
  where(): string;
}

// Layout on disk: index.json (library list) and reports/<id>.json (one plain JSON file per report).
export async function createStore(fs: FsAdapter): Promise<Store> {
  let index: ReportRow[] = JSON.parse((await fs.read("index.json")) ?? "[]");
  let next = index.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  const flush = () => fs.write("index.json", JSON.stringify(index));
  return {
    where: () => fs.where(),
    async list() { return [...index].sort((a, b) => b.imported - a.imported); },
    async save(rep) {
      const { trades, ...meta } = rep;
      const id = next++;
      const rows = trades.map((t) => [t.seq, t.strategy, t.side, t.open, t.close, t.vol, t.openPrice, t.closePrice, t.profit, t.swap, t.comm, t.comment]);
      await fs.write(`reports/${id}.json`, JSON.stringify({ meta, trades: rows }));
      index = [...index, {
        id, name: rep.fileName, symbol: rep.symbol, expert: rep.expert, imported: Date.now(),
        trades: trades.length, net: trades.reduce((a, t) => a + t.net, 0),
      }];
      await flush();
      return id;
    },
    async load(id) {
      const raw = await fs.read(`reports/${id}.json`);
      if (!raw) throw new Error("Report file not found on disk.");
      const d = JSON.parse(raw) as { meta: Omit<Report, "trades">; trades: (string | number)[][] };
      const trades: Trade[] = d.trades.map((r) => ({
        seq: r[0] as number, strategy: r[1] as string, side: r[2] as string, open: r[3] as number, close: r[4] as number,
        vol: r[5] as number, openPrice: r[6] as number, closePrice: r[7] as number, profit: r[8] as number,
        swap: r[9] as number, comm: r[10] as number, net: (r[8] as number) + (r[9] as number) + (r[10] as number), comment: r[11] as string,
      }));
      return { ...d.meta, trades };
    },
    async remove(id) {
      await fs.remove(`reports/${id}.json`);
      index = index.filter((r) => r.id !== id);
      await flush();
    },
  };
}

async function tauriAdapter(): Promise<FsAdapter> {
  const fs = await import("@tauri-apps/plugin-fs");
  const { appDataDir } = await import("@tauri-apps/api/path");
  const baseDir = fs.BaseDirectory.AppData;
  await fs.mkdir("reports", { baseDir, recursive: true });
  const root = await appDataDir();
  return {
    where: () => root,
    async read(n) { return (await fs.exists(n, { baseDir })) ? fs.readTextFile(n, { baseDir }) : null; },
    async write(n, d) {
      // Write to a temp file first so a crash never leaves a half-written file behind.
      await fs.writeTextFile(n + ".tmp", d, { baseDir });
      await fs.rename(n + ".tmp", n, { oldPathBaseDir: baseDir, newPathBaseDir: baseDir });
    },
    async remove(n) { if (await fs.exists(n, { baseDir })) await fs.remove(n, { baseDir }); },
  };
}

export const isDesktop = () => "__TAURI_INTERNALS__" in window;
export const openStore = async () => createStore(await tauriAdapter());
