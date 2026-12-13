import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Report } from "./lib/mt5";
import { ddFor, maxMultiplier, minDeposit, type analyze } from "./lib/analytics";
import { day, dt, money, pct, ratio } from "./lib/fmt";
import { LineChart } from "./charts";

export type Analysis = ReturnType<typeof analyze>;
interface P { rep: Report; a: Analysis }

const tone = (n: number) => (n > 0 ? "gain" : n < 0 ? "loss" : "");

function Kpi({ k, v, note, cls = "" }: { k: string; v: string; note?: string; cls?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-k">{k}</div>
      <div className={"kpi-v " + cls}>{v}</div>
      {note && <div className="kpi-n">{note}</div>}
    </div>
  );
}
const Card = ({ title, children, note }: { title: string; children: ReactNode; note?: string }) => (
  <section className="card">
    <h3>{title}</h3>
    {note && <p className="note">{note}</p>}
    {children}
  </section>
);

export function Overview({ rep, a }: P) {
  const s = a.stats;
  const cur = rep.currency || "USD";
  return (
    <>
      <div className="kpis">
        <Kpi k="Net profit" v={money(s.net)} cls={tone(s.net)} note={`${pct((s.net / rep.deposit) * 100, 1)} on ${money(rep.deposit, 0)} ${cur}`} />
        <Kpi k="Max balance drawdown" v={pct(a.maxDDpct)} note={`${money(a.maxDDabs)} ${cur} deepest, ${a.eps.length} episodes`} cls="loss" />
        <Kpi k="Recovery factor" v={ratio(a.recovery)} note="net profit / deepest drawdown" />
        <Kpi k="Profit factor" v={ratio(s.pf, 3)} note={`payoff ${ratio(s.payoff)}`} />
        <Kpi k="Trades" v={s.n.toLocaleString()} note={`${pct(s.winRate, 1)} won, avg hold ${ratio(s.avgHoldH, 1)} h`} />
        <Kpi k="Expectancy" v={money(s.expectancy, 3)} note="per trade" cls={tone(s.expectancy)} />
        <Kpi k="Ulcer index" v={ratio(a.ulcer)} note="depth and length of drawdowns together" />
        <Kpi k="Time under water" v={pct(a.underwaterPct, 1)} note={`longest ${Math.round(a.longestUnderDays)} days`} />
      </div>
      {rep.charts.map((c, i) => (
        <Card key={i} title={`${c.title} (from the Excel chart)`}>
          {c.series.map((sr, j) => (
            <LineChart key={j} y={sr.val} label={(k) => (sr.cat[k] ?? "").slice(0, 10)} fill fmt={(n) => money(n, 0)} />
          ))}
        </Card>
      ))}
      <Card title="Underwater curve" note="Distance below the running balance peak after every closed trade.">
        <LineChart y={a.underwater} label={(i) => day(a.t[i])} color="var(--loss)" fill extreme="min" ceil={0} fmt={(n) => n.toFixed(1) + "%"} />
      </Card>
    </>
  );
}

export function DrawdownsTab({ a }: P) {
  const top = useMemo(() => [...a.eps].sort((x, y) => y.pct - x.pct).slice(0, 20), [a]);
  const dd = (x: number, y: number) => Math.round((x - y) / 86400000);
  return (
    <>
      <div className="kpis">
        <Kpi k="Worst episode" v={pct(a.maxDDpct)} cls="loss" />
        <Kpi k="Median episode" v={pct(a.depthMedian)} note="typical drawdown depth" />
        <Kpi k="90th percentile" v={pct(a.depthP90)} note="9 in 10 episodes are shallower" />
        <Kpi k="Worst / median" v={ratio(a.depthMedian ? a.maxDDpct / a.depthMedian : Infinity, 1) + "x"} note="how far the worst case sits from normal" />
      </div>
      <Card title="Deepest drawdown episodes" note="Peak to trough, then the time it took to set a new balance high. No pass or fail limit is applied.">
        <div className="scroll">
          <table>
            <thead><tr><th>Peak</th><th>Trough</th><th>Recovered</th><th className="r">Depth</th><th className="r">Depth %</th><th className="r">Days to trough</th><th className="r">Days to recover</th></tr></thead>
            <tbody>
              {top.map((e, i) => (
                <tr key={i}>
                  <td>{day(e.peakT)}</td><td>{day(e.troughT)}</td><td>{e.endT ? day(e.endT) : "not yet"}</td>
                  <td className="r loss">{money(e.depth)}</td><td className="r">{pct(e.pct)}</td>
                  <td className="r">{dd(e.troughT, e.peakT)}</td><td className="r">{e.endT ? dd(e.endT, e.peakT) : "open"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function PeriodsTab({ a }: P) {
  const maxAbs = Math.max(1, ...a.years.map((y) => Math.abs(y.net)));
  const maxM = Math.max(1, ...Object.values(a.months).map(Math.abs));
  const pos = a.years.filter((y) => y.net > 0).length;
  return (
    <>
      <Card title="By year" note={`${pos} of ${a.years.length} years closed in profit. Drawdown is measured inside each year on its own.`}>
        <table>
          <thead><tr><th>Year</th><th className="r">Trades</th><th className="r">Win %</th><th className="r">Max DD %</th><th className="r">Return</th><th>Net profit</th></tr></thead>
          <tbody>
            {a.years.map((y) => (
              <tr key={y.year}>
                <td>{y.year}</td><td className="r">{y.n}</td><td className="r">{pct(y.winRate, 1)}</td>
                <td className="r">{pct(y.maxDD)}</td><td className={"r " + tone(y.ret)}>{pct(y.ret, 1)}</td>
                <td className="barcell">
                  <span className={"bar " + (y.net < 0 ? "neg" : "")} style={{ width: `${(Math.abs(y.net) / maxAbs) * 100}%` }} />
                  <span className={tone(y.net)}>{money(y.net)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Monthly net profit">
        <div className="scroll">
          <table className="heat">
            <thead><tr><th></th>{MONTHS.map((m) => <th key={m} className="r">{m}</th>)}</tr></thead>
            <tbody>
              {a.years.map((y) => (
                <tr key={y.year}>
                  <td>{y.year}</td>
                  {MONTHS.map((_, m) => {
                    const v = a.months[`${y.year}-${m}`];
                    const bg = v === undefined ? "transparent" : `color-mix(in srgb, var(${v >= 0 ? "--gain" : "--loss"}) ${Math.round((Math.abs(v) / maxM) * 70) + 8}%, transparent)`;
                    return <td key={m} className="r" style={{ background: bg }}>{v === undefined ? "" : v.toFixed(0)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

export function StrategiesTab({ rep, a }: P) {
  const maxN = Math.max(1, ...a.strategies.map((s) => Math.abs(s.net)));
  return (
    <Card
      title="By strategy"
      note={`Exit deals carry no strategy tag, so each exit is matched to its entry by price, profit and hold time${rep.fallbackPairs ? ` (${rep.fallbackPairs} exits needed a looser match)` : ""}. Totals are exact; the split between strategies that open at the same price can shift slightly.`}
    >
      <div className="scroll">
        <table>
          <thead><tr><th>Strategy</th><th className="r">Trades</th><th className="r">Win %</th><th className="r">PF</th><th className="r">Avg hold h</th><th className="r">Own max DD</th><th className="r">Net / DD</th><th className="r">Share</th><th>Net profit</th></tr></thead>
          <tbody>
            {a.strategies.map((s) => (
              <tr key={s.id}>
                <td>{rep.expert ? `${s.id}` : s.id}</td><td className="r">{s.n}</td><td className="r">{pct(s.winRate, 1)}</td>
                <td className="r">{ratio(s.pf)}</td><td className="r">{ratio(s.avgHoldH, 1)}</td>
                <td className="r">{money(s.maxDD)}</td><td className="r">{ratio(s.netToDD, 1)}</td><td className="r">{pct(s.share, 1)}</td>
                <td className="barcell">
                  <span className={"bar " + (s.net < 0 ? "neg" : "")} style={{ width: `${(Math.abs(s.net) / maxN) * 100}%` }} />
                  <span className={tone(s.net)}>{money(s.net)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function PlannerTab({ rep }: P) {
  const [deposit, setDeposit] = useState(rep.deposit);
  const [tol, setTol] = useState(20);
  const [mult, setMult] = useState(1);
  const m = useMemo(() => maxMultiplier(rep.trades, deposit, tol), [rep, deposit, tol]);
  const need = useMemo(() => minDeposit(rep.trades, mult, tol), [rep, mult, tol]);
  const at = ddFor(rep.trades, deposit, mult);
  const lot0 = rep.trades[0]?.vol ?? 0.01;
  return (
    <>
      <Card title="Risk tolerance planner" note="You pick the drawdown you can live with. The planner replays this exact trade history at other deposits and lot sizes. Balance based, with profits not reinvested.">
        <div className="form">
          <label>Deposit<input type="number" min={10} value={deposit} onChange={(e) => setDeposit(Math.max(10, +e.target.value))} /></label>
          <label>Tolerated drawdown: {tol}%<input type="range" min={2} max={60} value={tol} onChange={(e) => setTol(+e.target.value)} /></label>
          <label>Lot multiplier (x{lot0} lots)<input type="number" min={0.1} step={0.1} value={mult} onChange={(e) => setMult(Math.max(0.1, +e.target.value))} /></label>
        </div>
      </Card>
      <div className="kpis">
        <Kpi k="Largest lot size that fits" v={(m * lot0).toFixed(2)} note={`x${ratio(m)} of the tested size, on ${money(deposit, 0)}`} />
        <Kpi k={`Deposit needed at x${mult}`} v={money(need, 0)} note={`keeps drawdown within ${tol}%`} />
        <Kpi k={`Drawdown at x${mult} on ${money(deposit, 0)}`} v={pct(at)} cls={at > tol ? "loss" : "gain"} note={at > tol ? "above your tolerance" : "within your tolerance"} />
      </div>
    </>
  );
}

export function TradesTab({ rep }: P) {
  const [sid, setSid] = useState("all");
  const [page, setPage] = useState(0);
  const ids = useMemo(() => [...new Set(rep.trades.map((t) => t.strategy))].sort(), [rep]);
  const list = useMemo(() => (sid === "all" ? rep.trades : rep.trades.filter((t) => t.strategy === sid)), [rep, sid]);
  const size = 100;
  const pages = Math.max(1, Math.ceil(list.length / size));
  return (
    <Card title={`Trades (${list.length.toLocaleString()})`}>
      <div className="form">
        <label>Strategy
          <select value={sid} onChange={(e) => { setSid(e.target.value); setPage(0); }}>
            <option value="all">All</option>{ids.map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
        </label>
        <div className="pager">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
          <span>{page + 1} / {pages}</span>
          <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead><tr><th>#</th><th>Strategy</th><th>Side</th><th>Open</th><th>Close</th><th className="r">Lots</th><th className="r">Open price</th><th className="r">Close price</th><th className="r">Swap</th><th className="r">Net</th></tr></thead>
          <tbody>
            {list.slice(page * size, page * size + size).map((t) => (
              <tr key={t.seq}>
                <td>{t.seq}</td><td>{t.strategy}</td><td>{t.side}</td><td>{dt(t.open)}</td><td>{dt(t.close)}</td>
                <td className="r">{t.vol}</td><td className="r">{t.openPrice}</td><td className="r">{t.closePrice}</td>
                <td className="r">{money(t.swap)}</td><td className={"r " + tone(t.net)}>{money(t.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function DataTab({ rep }: P) {
  return (
    <>
      <Card title="Report figures from the Excel file">
        <div className="pairs">
          {rep.summary.map(([k, v], i) => (<div key={i}><span>{k}</span><b>{v}</b></div>))}
        </div>
      </Card>
      <Card title="Expert settings">
        <div className="pairs">
          <div><span>Expert</span><b>{rep.expert}</b></div><div><span>Symbol</span><b>{rep.symbol}</b></div>
          <div><span>Period</span><b>{rep.period}</b></div><div><span>Deposit</span><b>{money(rep.deposit)} {rep.currency}</b></div>
          <div><span>Leverage</span><b>{rep.leverage}</b></div><div><span>Deals read</span><b>{rep.deals.toLocaleString()}</b></div>
        </div>
        <pre className="inputs">{rep.inputs.join("\n")}</pre>
      </Card>
    </>
  );
}
