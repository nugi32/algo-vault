import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Report } from "./lib/mt5";
import { analyze } from "./lib/analytics";
import { importFile } from "./lib/importer";
import { isDesktop, openStore, type ReportRow, type Store } from "./lib/store";
import { day, money } from "./lib/fmt";
import { DataTab, DrawdownsTab, Overview, PeriodsTab, PlannerTab, StrategiesTab, TradesTab } from "./views";

const TABS = [
  ["overview", "Overview"], ["drawdowns", "Drawdowns"], ["periods", "Periods"], ["strategies", "Strategies"],
  ["planner", "Risk planner"], ["trades", "Trades"], ["data", "Report data"],
] as const;
type Tab = (typeof TABS)[number][0];

// Custom title bar: same colours as the sidebar and the main area, window buttons on the right
// in the usual order (minimize, maximize, close) with traffic-light colours.
function TitleBar() {
  const w = () => getCurrentWindow();
  return (
    <div className="titlebar">
      <div className="tb-left" data-tauri-drag-region><span>Algo Vault</span></div>
      <div className="tb-right" data-tauri-drag-region>
        <div className="wc-group">
          <button className="wc min" aria-label="Minimize" title="Minimize" onClick={() => w().minimize()}><i /></button>
          <button className="wc max" aria-label="Maximize" title="Maximize" onClick={() => w().toggleMaximize()}><i /></button>
          <button className="wc close" aria-label="Close" title="Close" onClick={() => w().close()}><i /></button>
        </div>
      </div>
    </div>
  );
}

const frame = () => new Promise((r) => setTimeout(r, 30));
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function App() {
  const [store, setStore] = useState<Store | null>(null);
  const [list, setList] = useState<ReportRow[]>([]);
  const [rep, setRep] = useState<Report | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState("");
  const [errs, setErrs] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const desktop = isDesktop();

  const refresh = useCallback(async (s: Store) => setList(await s.list()), []);
  useEffect(() => {
    if (!desktop) return;
    openStore().then(async (s) => { setStore(s); await refresh(s); }).catch((e) => setErrs([msg(e)]));
  }, [desktop, refresh]);

  const open = async (s: Store, id: number) => {
    setBusy("Loading report"); setErrs([]); setNotice("");
    try { await frame(); setRep(await s.load(id)); setActiveId(id); setTab("overview"); }
    catch (e) { setErrs([msg(e)]); }
    setBusy("");
  };

  const importFiles = async (files: File[]) => {
    if (!store || !files.length) return;
    const bad: string[] = [];
    let done = 0, skipped = 0;
    let last: { id: number; rep: Report } | null = null;
    setNotice("");
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        setBusy(`Importing ${i + 1} of ${files.length}: ${f.name}`); await frame();
        const parsed = await importFile(f);
        const net = parsed.trades.reduce((a, t) => a + t.net, 0);
        const dup = (await store.list()).some((r) => r.name === parsed.fileName && r.trades === parsed.trades.length && Math.abs(r.net - net) < 0.005);
        if (dup) { skipped++; continue; }
        last = { id: await store.save(parsed), rep: parsed };
        done++;
      } catch (e) { bad.push(`${f.name}: ${msg(e)}`); }
    }
    await refresh(store);
    if (last) { setRep(last.rep); setActiveId(last.id); setTab("overview"); }
    setNotice(`${done} imported${skipped ? `, ${skipped} already in the library` : ""}${bad.length ? `, ${bad.length} failed` : ""}.`);
    setErrs(bad); setBusy("");
  };

  const reveal = async () => {
    if (!store) return;
    try {
      const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
      const { join } = await import("@tauri-apps/api/path");
      await revealItemInDir(await join(store.where(), "index.json"));
    } catch (e) { setErrs([msg(e)]); }
  };

  const a = useMemo(() => (rep ? analyze(rep) : null), [rep]);

  if (!desktop) {
    return (
      <div className="empty">
        <h2>Open Algo Vault as a desktop app</h2>
        <p>This page is running in a browser. Start the app with <code>yarn dev</code> (or run start.bat / start.sh) so it can save reports to files on this computer.</p>
      </div>
    );
  }

  return (
    <div className="app">
    <TitleBar />
    <div className="shell" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); importFiles([...e.dataTransfer.files]); }}>
      <aside>
        <label className="btn">
          Add Excel reports
          <input type="file" multiple accept=".xlsx,.xlsm" hidden onChange={(e) => { importFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
        </label>
        <ul className="lib">
          {list.map((r) => (
            <li key={r.id} className={r.id === activeId ? "on" : ""}>
              <button onClick={() => store && open(store, r.id)}>
                <b>{r.expert || r.name}</b>
                <span>{r.symbol} · {r.trades.toLocaleString()} trades</span>
                <span>{money(r.net, 0)} net · {day(r.imported)}</span>
              </button>
              <button className="x" title="Delete" onClick={async () => { if (!store) return; await store.remove(r.id); await refresh(store); if (r.id === activeId) { setRep(null); setActiveId(null); } }}>×</button>
            </li>
          ))}
        </ul>
        {store && (
          <div className="where">
            <span>Saved as files in</span>
            <code>{store.where()}</code>
            <button onClick={reveal}>Show folder</button>
          </div>
        )}
      </aside>
      <main>
        {busy && <div className="busy">{busy}…</div>}
        {notice && <div className="ok">{notice}</div>}
        {errs.map((e, i) => <div className="err" key={i}>{e}</div>)}
        {!rep || !a ? (
          <div className="empty">
            <h2>Add Strategy Tester reports</h2>
            <p>Choose or drop one or many MT5 Excel (.xlsx) reports at once. Trades, figures and the balance chart are extracted and saved as local files on this computer.</p>
          </div>
        ) : (
          <>
            <header>
              <h2>{rep.expert || rep.fileName}</h2>
              <p>{rep.symbol}{rep.period ? ` · ${rep.period}` : ""}</p>
              <nav>{TABS.map(([k, n]) => <button key={k} className={k === tab ? "on" : ""} onClick={() => setTab(k)}>{n}</button>)}</nav>
            </header>
            {tab === "overview" && <Overview rep={rep} a={a} />}
            {tab === "drawdowns" && <DrawdownsTab rep={rep} a={a} />}
            {tab === "periods" && <PeriodsTab rep={rep} a={a} />}
            {tab === "strategies" && <StrategiesTab rep={rep} a={a} />}
            {tab === "planner" && <PlannerTab rep={rep} a={a} />}
            {tab === "trades" && <TradesTab rep={rep} a={a} />}
            {tab === "data" && <DataTab rep={rep} a={a} />}
          </>
        )}
      </main>
    </div>
    </div>
  );
}
