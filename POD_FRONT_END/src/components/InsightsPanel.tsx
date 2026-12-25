"use client";

import { useEffect, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";

type MarkEvent = MouseEvent<Element> | FocusEvent<Element>;
import { api } from "@/lib/api";
import { percent, rupees } from "@/lib/format";
import Icon from "@/components/Icon";

// Page charts ("insights") for Orders, Fulfilment and Returns. The backend (routes/admin/insights.ts) returns
// { scope, stats, charts } for a date range; this panel draws any of them, in plain HTML/CSS.
// Every chart has a table view; hover and keyboard focus show each mark's figures too.
// Colours (validated for colour-blind separation on white): see .ins-root in admin-theme.css.

interface Stat { label: string; value: number | null; format: "count" | "money" | "percent"; note?: string }
interface ChartRow { label: string; value: number; money: number; other?: boolean }
interface Chart { id: string; title: string; note?: string; form: "split" | "bars" | "time"; unit: string; moneyLabel: string | null; rows: ChartRow[]; total: number; empty: string }
interface Insights { scope: string; stats: Stat[]; charts: Chart[] }

const PRESETS = [
  { id: "7", label: "Last 7 days", days: 7 },
  { id: "30", label: "Last 30 days", days: 30 },
  { id: "90", label: "Last 90 days", days: 90 },
  { id: "month", label: "This month", days: 0 },
];
const iso = (d: Date) => d.toISOString().slice(0, 10);
const rangeOf = (id: string) => {
  const to = new Date();
  const preset = PRESETS.find((p) => p.id === id) || PRESETS[1];
  const from = preset.days ? new Date(to.getTime() - (preset.days - 1) * 86400000) : new Date(to.getFullYear(), to.getMonth(), 1);
  return { from: iso(from), to: iso(to) };
};
const count = (n: number) => n.toLocaleString("en-IN");
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");
const short = (paise: number) => rupees(paise).replace(/\.00$/, "");
const plural = (n: number, unit: string) => `${count(n)} ${unit}${n === 1 ? "" : "s"}`;
const statText = (s: Stat) => (s.value === null ? "—" : s.format === "money" ? short(s.value) : s.format === "percent" ? percent(s.value) : count(s.value));

// One tooltip per card, placed above the hovered or focused mark. Values lead, the label follows.
interface Tip { x: number; y: number; value: string; label: string; detail: string }
type TipApi = { show: (event: MarkEvent, content: Omit<Tip, "x" | "y">) => void; hide: () => void };
const markProps = (tip: TipApi, content: Omit<Tip, "x" | "y">) => ({
  tabIndex: 0,
  "aria-label": `${content.label}: ${content.value}${content.detail ? `, ${content.detail}` : ""}`,
  onMouseMove: (e: MouseEvent<Element>) => tip.show(e, content),
  onMouseLeave: tip.hide,
  onFocus: (e: FocusEvent<Element>) => tip.show(e, content),
  onBlur: tip.hide,
});

type View = "bar" | "donut" | "columns" | "table";
const PART_VIEWS: { id: View; label: string }[] = [{ id: "bar", label: "Bar" }, { id: "donut", label: "Donut" }, { id: "table", label: "Table" }];
const TIME_VIEWS: { id: View; label: string }[] = [{ id: "columns", label: "Columns" }, { id: "table", label: "Table" }];
const detailOf = (chart: Chart, r: ChartRow) => [chart.moneyLabel ? `${short(r.money)} ${chart.moneyLabel.toLowerCase()}` : "", `${share(r.value, chart.total)} of ${chart.unit}s`].filter(Boolean).join(" · ");

function ChartCard({ chart, storageKey }: { chart: Chart; storageKey: string }) {
  const key = `${storageKey}.view.${chart.id}`;
  const VIEWS = chart.form === "time" ? TIME_VIEWS : PART_VIEWS;
  const [view, setView] = useState<View>(chart.form === "time" ? "columns" : chart.form === "split" ? "donut" : "bar");
  useEffect(() => { const saved = localStorage.getItem(key) as View | null; if (saved && VIEWS.some((v) => v.id === saved)) setView(saved); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (v: View) => { localStorage.setItem(key, v); setView(v); setTip(null); };
  // The corner arrow widens the card to the full row (and back); remembered per chart.
  const wideKey = `${storageKey}.wide.${chart.id}`;
  const [wide, setWide] = useState(chart.form === "time");
  useEffect(() => { const saved = localStorage.getItem(wideKey); if (saved !== null) setWide(saved === "1"); }, [wideKey]);
  const toggleWide = () => { localStorage.setItem(wideKey, wide ? "0" : "1"); setWide(!wide); setTip(null); };
  const box = useRef<HTMLElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const tipApi: TipApi = {
    show: (event, content) => {
      const card = box.current?.getBoundingClientRect();
      const mark = event.currentTarget.getBoundingClientRect();
      if (!card) return;
      const pointer = "clientX" in event && event.clientX;
      const x = pointer ? event.clientX - card.left : mark.left - card.left + mark.width / 2;
      const y = pointer ? event.clientY - card.top - 10 : mark.top - card.top;
      setTip({ ...content, x: Math.max(80, Math.min(x, card.width - 80)), y });
    },
    hide: () => setTip(null),
  };
  const unitTitle = chart.unit.charAt(0).toUpperCase() + chart.unit.slice(1) + "s";
  const time = chart.form === "time";
  const head = [time ? "Day" : "Name", unitTitle, ...(time ? [] : ["Share"]), ...(chart.moneyLabel ? [chart.moneyLabel] : [])];
  let body: ReactNode;
  if (view === "table") {
    body = (
      <table className="ins-table">
        <thead><tr>{head.map((h, i) => <th key={h} className={i ? "num" : undefined}>{h}</th>)}</tr></thead>
        <tbody>{chart.rows.map((r) => <tr key={r.label}><td>{time ? dayText(r.label) : r.label}</td><td className="num">{count(r.value)}</td>{!time && <td className="num">{share(r.value, chart.total)}</td>}{chart.moneyLabel && <td className="num">{short(r.money)}</td>}</tr>)}</tbody>
      </table>
    );
  } else if (!chart.total) body = <p className="ins-empty">{chart.empty}</p>;
  else body = view === "columns" ? <Columns chart={chart} tip={tipApi} /> : view === "donut" ? <Donut chart={chart} tip={tipApi} /> : <BarList chart={chart} tip={tipApi} />;
  return (
    <section className={`ins-card${wide ? " wide" : ""}`} ref={box}>
      <button type="button" className={`dash-corner ins-corner${wide ? " open" : ""}`} onClick={toggleWide} aria-pressed={wide} aria-label={wide ? `Make ${chart.title} smaller` : `Widen ${chart.title}`} title={wide ? "Make smaller" : "Widen"}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9" /></svg>
      </button>
      <header className="ins-card-head">
        <h3>{chart.title}</h3>
        <div className="ins-views" role="group" aria-label={`${chart.title}: show as`}>
          {VIEWS.map((v) => <button key={v.id} type="button" className={view === v.id ? "on" : undefined} aria-pressed={view === v.id} onClick={() => choose(v.id)}>{v.label}</button>)}
        </div>
      </header>
      {chart.note && <p className="ins-note">{chart.note}</p>}
      {body}
      {view !== "table" && tip && (
        <div className="ins-tip" style={{ left: tip.x, top: tip.y }} role="presentation">
          <strong>{tip.value}</strong>
          <span>{tip.label}</span>
          {tip.detail && <small>{tip.detail}</small>}
        </div>
      )}
    </section>
  );
}

// Ranked horizontal bars, one hue: one bar per row on a shared baseline, its one number at the tip.
function BarList({ chart, tip }: { chart: Chart; tip: TipApi }) {
  const max = Math.max(...chart.rows.map((r) => r.value), 1);
  return (
    <ul className="ins-bars">
      {chart.rows.map((r) => {
        const detail = detailOf(chart, r);
        return (
          <li key={r.label} className={r.other ? "other" : undefined} {...markProps(tip, { value: plural(r.value, chart.unit), label: r.label, detail })}>
            <span className="ins-bar-label" title={r.label}>{r.label}</span>
            <span className="ins-bar-track">
              <span className="ins-bar" style={{ width: r.value ? `max(4px, ${(r.value / max) * 100}%)` : 0 }} />
              <span className="ins-bar-value">{count(r.value)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// Columns over time: one column per day (<= 24px wide, 4px rounded top, square at the baseline), hairline grid at
// round values, the first, middle and last days labelled. The whole day slot is the hover target.
const dayFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const dayText = (isoDay: string) => dayFormat.format(new Date(`${isoDay}T00:00:00`));
const niceMax = (max: number) => {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((k) => k * step).find((v) => v >= max) || max;
};
function Columns({ chart, tip }: { chart: Chart; tip: TipApi }) {
  const top = niceMax(Math.max(...chart.rows.map((r) => r.value), 1));
  const ticks = [top, top / 2, 0];
  const labelled = new Set([0, Math.floor((chart.rows.length - 1) / 2), chart.rows.length - 1]);
  return (
    <div className="ins-cols">
      <div className="ins-cols-plot">
        <div className="ins-cols-grid" aria-hidden="true">{ticks.map((t) => <div key={t}><span>{count(t)}</span></div>)}</div>
        <div className="ins-cols-bars" role="group" aria-label={chart.title}>
          {chart.rows.map((r) => (
            <div key={r.label} className="ins-col-slot" {...markProps(tip, { value: plural(r.value, chart.unit), label: dayText(r.label), detail: chart.moneyLabel ? `${short(r.money)} ${chart.moneyLabel.toLowerCase()}` : "" })}>
              {r.value > 0 && <span className="ins-col" style={{ height: `${(r.value / top) * 100}%` }} />}
            </div>
          ))}
        </div>
      </div>
      <div className="ins-cols-x" aria-hidden="true">
        {chart.rows.map((r, i) => <span key={r.label}>{labelled.has(i) ? dayText(r.label) : ""}</span>)}
      </div>
    </div>
  );
}

// Donut: one whole in parts, slices in the categorical order (slot 1 first, clockwise from the top), a 2px surface gap
// between slices, the total in the middle, and a legend with each part's figures. "Other" rows are grey.
const SIZE = 168, RADIUS = 64, RING = 22, CIRC = 2 * Math.PI * RADIUS, GAP = 2;
function Donut({ chart, tip }: { chart: Chart; tip: TipApi }) {
  const parts = chart.rows.map((r, i) => ({ ...r, slot: r.other ? "other" : `s${(i % 8) + 1}` }));
  const shown = parts.filter((p) => p.value > 0);
  let start = 0;
  return (
    <div className="ins-donut">
      <div className="ins-donut-figure">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label={chart.title}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="var(--ins-grid)" strokeWidth={RING} />
          {shown.map((p) => {
            const length = (p.value / chart.total) * CIRC;
            const dash = shown.length > 1 ? Math.max(length - GAP, 0.5) : length;
            const offset = -start;
            start += length;
            return (
              <circle key={p.label} className={`ins-slice ${p.slot}`} cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={RING}
                strokeDasharray={`${dash} ${CIRC - dash}`} strokeDashoffset={offset} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
                {...markProps(tip, { value: plural(p.value, chart.unit), label: p.label, detail: detailOf(chart, p) })} />
            );
          })}
        </svg>
        <div className="ins-donut-center" aria-hidden="true"><strong>{count(chart.total)}</strong><span>{chart.unit}s</span></div>
      </div>
      <ul className="ins-legend">
        {parts.map((p) => (
          <li key={p.label} className={p.other ? "other" : undefined}>
            <span className={`ins-swatch ${p.slot}`} aria-hidden="true" />
            <span className="ins-legend-name" title={p.label}>{p.label}</span>
            <strong>{count(p.value)}</strong>
            <span className="muted">{share(p.value, chart.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// endpoint: /admin/order-insights, /admin/fulfilment-insights or /admin/return-insights. note: what the panel does not
// filter (shown under the scope line). Open/closed and the date choice are remembered per page.
// range: fixed dates from the page (the presets are then hidden).
export default function InsightsPanel({ endpoint, storageKey, title = "Insights", note, range }: { endpoint: string; storageKey: string; title?: string; note?: ReactNode; range?: { from: string; to: string } }) {
  const [open, setOpen] = useState(true);
  const [preset, setPreset] = useState("30");
  const [data, setData] = useState<Insights | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setOpen(localStorage.getItem(`${storageKey}.open`) !== "0");
    setPreset(localStorage.getItem(`${storageKey}.range`) || "30");
  }, [storageKey]);
  const toggle = () => { localStorage.setItem(`${storageKey}.open`, open ? "0" : "1"); setOpen(!open); };
  const choose = (id: string) => { localStorage.setItem(`${storageKey}.range`, id); setPreset(id); };

  useEffect(() => {
    if (!open) return;
    const { from, to } = range || rangeOf(preset);
    setLoading(true);
    api(`${endpoint}?from=${from}&to=${to}`)
      .then((r) => { setData(r.data); setError(""); })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [endpoint, preset, open, range?.from, range?.to]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="ins-root form-section" aria-label={title}>
      <header className="ins-head">
        <h3 className="section-title"><Icon name="chart" size={19} strokeWidth={1.6} /><span>{title}</span></h3>
        {open && !range && (
          <div className="ins-presets" role="group" aria-label="Date range">
            {PRESETS.map((p) => <button key={p.id} type="button" className={`ins-preset${preset === p.id ? " on" : ""}`} aria-pressed={preset === p.id} onClick={() => choose(p.id)}>{p.label}</button>)}
          </div>
        )}
        <button type="button" className="link-btn small ins-toggle" onClick={toggle} aria-expanded={open}>{open ? "Hide" : "Show insights"}</button>
      </header>
      {open && error && <div className="alert alert-error">{error}</div>}
      {open && data && (
        <div className={`ins-body${loading ? " loading" : ""}`} aria-busy={loading}>
          <p className="ins-scope muted">{data.scope}{note ? <> {note}</> : null}</p>
          {data.stats.length > 0 && <div className="ins-stats">
            {data.stats.map((s) => <div key={s.label}><span>{s.label}</span><strong>{statText(s)}</strong>{s.note && <small>{s.note}</small>}</div>)}
          </div>}
          <div className="ins-grid">{data.charts.map((c) => <ChartCard key={c.id} chart={c} storageKey={storageKey} />)}</div>
        </div>
      )}
    </section>
  );
}
