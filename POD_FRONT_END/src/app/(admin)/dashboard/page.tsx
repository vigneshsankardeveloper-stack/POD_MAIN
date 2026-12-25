"use client";

import type { Row } from "@/lib/types";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import InsightsPanel from "@/components/InsightsPanel";
import { api } from "@/lib/api";
import { rupees, percent, day, words } from "@/lib/format";
import PageIcon from "@/components/PageIcon";

// Dashboard (doc 02 D1): headline numbers against the period before, sales over time, top designs and products,
// recent orders and the work waiting. Everything comes from the database; "More charts" below has the full panel.
const DAY_MS = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const PERIODS = [
  { key: "7", label: "Weekly", days: 7 },
  { key: "30", label: "Monthly", days: 30 },
  { key: "90", label: "Quarterly", days: 90 },
  { key: "365", label: "Yearly", days: 365 },
];
const rangeOf = (days: number, endsBefore?: string) => {
  const to = endsBefore ? new Date(new Date(endsBefore).getTime() - DAY_MS) : new Date();
  return { from: iso(new Date(to.getTime() - (days - 1) * DAY_MS)), to: iso(to) };
};
// ₹12.4L / ₹3.2K style for chart labels (money is in paise).
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const shortRupees = (paise: number) => `₹${compact.format(paise / 100)}`;
// Change against the period before, as a whole percent; null when there is nothing to compare with.
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);

function Trend({ value }: { value: number | null }) {
  if (value === null) return <span className="dash-trend flat">New</span>;
  return <span className={`dash-trend ${value >= 0 ? "up" : "down"}`}>{value >= 0 ? "+" : ""}{value}%</span>;
}

// The round arrow in each card's cut-out corner: opens the page with the details.
const Corner = ({ href, label }: { href: string; label: string }) => (
  <Link href={href} className="dash-corner" aria-label={label} title={label}>
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M8 7h9v9" /></svg>
  </Link>
);

// Smooth line through the points (Catmull-Rom turned into cubic curves).
const smooth = (pts: [number, number][]) =>
  pts.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [x0, y0] = pts[i - 2] || pts[i - 1];
    const [x1, y1] = pts[i - 1];
    const [x3, y3] = pts[i + 1] || [x, y];
    return `${d} C${x1 + (x - x0) / 6},${y1 + (y - y0) / 6} ${x - (x3 - x1) / 6},${y - (y3 - y1) / 6} ${x},${y}`;
  }, "");

function SalesChart({ rows, measure }: { rows: Row[]; measure: "money" | "value" }) {
  // Long ranges are summed by week so the line stays readable.
  const points = useMemo(() => {
    if (rows.length <= 92) return rows.map((r) => ({ label: r.label, money: r.money, value: r.value }));
    const weeks: Row[] = [];
    rows.forEach((r, i) => {
      if (i % 7 === 0) weeks.push({ label: r.label, money: 0, value: 0 });
      weeks[weeks.length - 1].money += r.money;
      weeks[weeks.length - 1].value += r.value;
    });
    return weeks;
  }, [rows]);
  const W = 640, H = 240, L = 52, R = 110, T = 16, B = 28;
  const values = points.map((p) => Number(p[measure]) || 0);
  const max = Math.max(...values, 1);
  const top = measure === "money" ? Math.ceil(max / 10000) * 10000 : Math.ceil(max);
  const x = (i: number) => L + (points.length > 1 ? (i / (points.length - 1)) * (W - L - R) : 0);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const pts: [number, number][] = values.map((v, i) => [x(i), y(v)]);
  const total = values.reduce((s, v) => s + v, 0);
  const fmt = (v: number) => (measure === "money" ? shortRupees(v) : compact.format(v));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const last = pts[pts.length - 1];
  const peak = values.indexOf(Math.max(...values));
  return (
    <svg className="dash-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${measure === "money" ? "Sales" : "Orders"} over time, ${fmt(total)} in all`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R + 8} y1={y(t)} y2={y(t)} className="dash-gridline" />
          <text x={L - 10} y={y(t) + 4} textAnchor="end" className="dash-axis">{fmt(t)}</text>
        </g>
      ))}
      {points.length > 1 && <path d={`${smooth(pts)} L${last[0]},${H - B} L${pts[0][0]},${H - B} Z`} className="dash-area" />}
      {points.length > 1 && <path d={smooth(pts)} className="dash-line" />}
      {[0, Math.floor((points.length - 1) / 2), points.length - 1].filter((i, n, a) => a.indexOf(i) === n && points[i]).map((i) => (
        <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="dash-axis">{day(points[i].label)}</text>
      ))}
      {points.length > 0 && values[peak] > 0 && <circle cx={pts[peak][0]} cy={pts[peak][1]} r="5" className="dash-dot" />}
      {last && (
        <g transform={`translate(${W - R + 16}, ${Math.min(Math.max(last[1] - 15, T), H - B - 30)})`}>
          <rect width="94" height="30" rx="15" className="dash-pill" />
          <text x="47" y="20" textAnchor="middle" className="dash-pill-text">{fmt(total)}</text>
        </g>
      )}
    </svg>
  );
}

export default function DashboardPage() {
  const [period, setPeriod] = useState("30");
  const [measure, setMeasure] = useState<"money" | "value">("money");
  const days = PERIODS.find((p) => p.key === period)!.days;
  const range = useMemo(() => rangeOf(days), [days]);
  const [data, setData] = useState<{ now: Row; before: Row; byDay: Row[]; orders: Row[] | null } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    setError("");
    const before = rangeOf(days, range.from);
    Promise.all([
      api(`/admin/dashboard?from=${range.from}&to=${range.to}`),
      api(`/admin/dashboard?from=${before.from}&to=${before.to}`),
      api(`/admin/dashboard-insights?from=${range.from}&to=${range.to}`).catch(() => null),
      api("/admin/orders?limit=6").catch(() => null), // only for staff who can open Orders
    ])
      .then(([now, prev, insights, orders]) =>
        setData({ now: now.data, before: prev.data, byDay: insights?.data?.charts?.find((c: Row) => c.id === "by-day")?.rows || [], orders: orders ? orders.data.slice(0, 6) : null }))
      .catch((err) => setError(err.message));
  }, [range, days]);

  const now = data?.now;
  const before = data?.before;
  const kpis = now && before
    ? [
        { label: "Revenue", value: rupees(now.revenue), was: rupees(before.revenue), trend: change(now.revenue, before.revenue), href: "/orders" },
        { label: "Orders", value: Number(now.orders).toLocaleString("en-IN"), was: Number(before.orders).toLocaleString("en-IN"), trend: change(now.orders, before.orders), href: "/orders" },
        { label: "Average order", value: rupees(now.aov), was: rupees(before.aov), trend: change(now.aov, before.aov), href: "/orders" },
        { label: "Production backlog", value: `${now.productionBacklog} units`, was: "now", trend: null, href: "/fulfilment", live: true },
      ]
    : [];
  const designUnits = (now?.topDesigns || []).reduce((s: number, d: Row) => s + d.units, 0);
  const productUnits = (now?.topProducts || []).reduce((s: number, d: Row) => s + d.units, 0);

  return (
    <section className="dash">
      <header className="page-header dash-head">
        <div>
          <PageIcon />
          <h1>Dashboard</h1>
          <p className="muted">Sales and work in progress for the chosen dates.</p>
        </div>
        <div className="dash-periods" role="group" aria-label="Dates">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" className={period === p.key ? "on" : undefined} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>
              <i aria-hidden="true" />{p.label}
            </button>
          ))}
        </div>
      </header>
      {error && <div className="alert alert-error">{error}</div>}
      {!data && !error && <div className="page-loading"><Loader size={56} /></div>}
      {now && (
        <>
          <div className="dash-grid">
            <div className="dash-main">
              <div className="dash-kpis">
                {kpis.map((k, i) => (
                  <article key={k.label} className={`dash-card dash-kpi${i === 0 ? " lit" : ""}`}>
                    <Corner href={k.href} label={`Open ${k.label}`} />
                    <h2>{k.label}</h2>
                    <strong title={k.value}>{k.value}</strong>
                    <footer>
                      <small>{k.live ? "Waiting to print or pack" : `Last period: ${k.was}`}</small>
                      {!k.live && <Trend value={k.trend} />}
                    </footer>
                  </article>
                ))}
              </div>

              <div className="dash-row">
                <article className="dash-card dash-sales">
                  <Corner href="/orders" label="Open orders" />
                  <header>
                    <h2>{measure === "money" ? "Revenue by day" : "Orders by day"}</h2>
                    <div className="dash-legend" role="group" aria-label="Show">
                      <button type="button" className={measure === "money" ? "on" : undefined} aria-pressed={measure === "money"} onClick={() => setMeasure("money")}><i className="lit" />Revenue</button>
                      <button type="button" className={measure === "value" ? "on" : undefined} aria-pressed={measure === "value"} onClick={() => setMeasure("value")}><i />Orders</button>
                    </div>
                  </header>
                  {data!.byDay.length ? <SalesChart rows={data!.byDay} measure={measure} /> : <p className="muted">No orders in these dates.</p>}
                </article>

                <article className="dash-card dash-list-card">
                  <Corner href="/catalog/products" label="Open products" />
                  <header><h2>Top products</h2></header>
                  {now.topProducts?.length ? (
                    <table className="dash-table">
                      <thead><tr><th>Product</th><th>Units</th><th>Share</th></tr></thead>
                      <tbody>
                        {now.topProducts.map((p: Row) => (
                          <tr key={p.name}><td>{p.name}</td><td>{p.units}</td><td>{productUnits ? Math.round((p.units / productUnits) * 100) : 0}%</td></tr>
                        ))}
                      </tbody>
                    </table>
                  ) : <p className="muted">Nothing sold in these dates.</p>}
                </article>
              </div>

              {data!.orders && (
                <article className="dash-card dash-orders">
                  <Corner href="/orders" label="Open orders" />
                  <header><h2>Recent orders</h2></header>
                  {data!.orders.length ? (
                    <div className="dash-table-wrap">
                      <table className="dash-table">
                        <thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Units</th><th>Amount</th><th>Status</th></tr></thead>
                        <tbody>
                          {data!.orders.map((o: Row) => (
                            <tr key={o.orderId}>
                              <td><Link href={`/orders/${o.orderId}`} className="mono">{o.number}</Link></td>
                              <td>{o.customer?.name || o.customer?.phone || "—"}</td>
                              <td>{day(o.placedAt)}</td>
                              <td>{o.units}</td>
                              <td>{rupees(o.grandTotal)}</td>
                              <td><span className={`dash-status s-${String(o.derivedStatus || "").split(/[_:]/)[0]}`}>{words(o.derivedStatus)}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <p className="muted">No orders yet.</p>}
                </article>
              )}
            </div>

            <aside className="dash-side">
              <article className="dash-card dash-tops">
                <Corner href="/catalog/designs" label="Open designs" />
                <header><h2>Top designs</h2></header>
                {now.topDesigns?.length ? (
                  <ul>
                    {now.topDesigns.map((d: Row) => (
                      <li key={d.name}>
                        <span className="dash-tops-icon"><Icon name="shirt" size={18} strokeWidth={1.6} /></span>
                        <span className="dash-tops-name" title={d.name}>{d.name}</span>
                        <span className="dash-trend up">{designUnits ? Math.round((d.units / designUnits) * 100) : 0}%</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">Nothing sold in these dates.</p>}
              </article>

              <article className="dash-card dash-ops">
                <Corner href="/returns" label="Open returns" />
                <header><h2>Returns and stock</h2></header>
                <div className="dash-meter">
                  <div><span>RTO rate</span><strong>{percent(now.rtoRateBp)}</strong></div>
                  <span className="dash-bar"><i style={{ width: `${Math.min(Number(now.rtoRateBp) / 100, 100)}%` }} /></span>
                </div>
                <dl>
                  <div><dt>Open returns</dt><dd>{now.pendingReturns}</dd></div>
                  <div><dt>Refunds to pay</dt><dd>{now.pendingRefunds}</dd></div>
                  <div><dt>Out-of-stock SKUs</dt><dd>{now.stockOuts}</dd></div>
                  <div><dt>Units held by stock-outs</dt><dd>{now.stockOutUnits}</dd></div>
                </dl>
              </article>
            </aside>
          </div>

          <InsightsPanel endpoint="/admin/dashboard-insights" storageKey="dashboard.insights" title="Charts" range={range} />
        </>
      )}
    </section>
  );
}
