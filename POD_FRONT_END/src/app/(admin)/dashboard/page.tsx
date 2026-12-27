"use client";

import type { Row } from "@/lib/types";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import InsightsPanel from "@/components/InsightsPanel";
import { api } from "@/lib/api";
import { rupees, percent, day, words } from "@/lib/format";
import Avatar from "@/components/Avatar";
import ProductPicture from "@/components/ProductPicture";
import { useCurrentUser } from "@/components/SessionProvider";

// Dashboard (doc 02 D1): headline numbers against the period before, best sellers, customers, sales over time,
// recent orders, stock and the work waiting. Everything comes from the database; "More charts" below has the full panel.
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
const wholeRupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
const shortRupees = (paise: number) => `₹${compact.format(paise / 100)}`;
// Change against the period before, as a whole percent; null when there is nothing to compare with.
const change = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);

function Trend({ value }: { value: number | null }) {
  if (value === null) return <span className="dash-trend flat">New</span>;
  return <span className={`dash-trend ${value >= 0 ? "up" : "down"}`}>{value >= 0 ? "+" : ""}{value}%</span>;
}

// The link at the right of a card's title: opens the page with the details.
const More = ({ href, label, arrowOnly }: { href: string; label: string; arrowOnly?: boolean }) => (
  <Link href={href} className="dash-more-link" aria-label={arrowOnly ? label : undefined} title={arrowOnly ? label : undefined}>{!arrowOnly && label}<Icon name="chevronRight" size={15} strokeWidth={2} /></Link>
);

// Smooth line through the points (Catmull-Rom turned into cubic curves), kept between the top and the base line.
const smooth = (pts: [number, number][], top: number, base: number) => {
  const inside = (v: number) => Math.min(Math.max(v, top), base);
  return pts.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [x0, y0] = pts[i - 2] || pts[i - 1];
    const [x1, y1] = pts[i - 1];
    const [x3, y3] = pts[i + 1] || [x, y];
    return `${d} C${x1 + (x - x0) / 6},${inside(y1 + (y - y0) / 6)} ${x - (x3 - x1) / 6},${inside(y - (y3 - y1) / 6)} ${x},${y}`;
  }, "");
};

function SalesChart({ rows, measure }: { rows: Row[]; measure: "money" | "value" }) {
  const [at, setAt] = useState<number | null>(null); // point under the mouse; the best day until then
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
  const W = 480, H = 250, L = 46, R = 14, T = 14, B = 28;
  const values = points.map((p) => Number(p[measure]) || 0);
  const max = Math.max(...values, 1);
  const top = measure === "money" ? Math.ceil(max / 10000) * 10000 : Math.ceil(max / 4) * 4;
  const x = (i: number) => L + (points.length > 1 ? (i / (points.length - 1)) * (W - L - R) : 0);
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const pts: [number, number][] = values.map((v, i) => [x(i), y(v)]);
  const total = values.reduce((sum, v) => sum + v, 0);
  const fmt = (v: number) => (measure === "money" ? shortRupees(v) : compact.format(v));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const last = pts[pts.length - 1];
  const shown = at !== null && points[at] ? at : values.indexOf(Math.max(...values));
  const tip = total > 0 || at !== null ? pts[shown] : undefined;
  const tipX = tip ? Math.min(Math.max(tip[0] - 52, L), W - R - 104) : 0;
  const tipY = tip ? (tip[1] - 56 < 2 ? tip[1] + 14 : tip[1] - 56) : 0;
  return (
    <svg
      className="dash-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${measure === "money" ? "Sales" : "Orders"} over time, ${fmt(total)} in all`}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const px = ((e.clientX - box.left) / box.width) * W;
        setAt(Math.min(Math.max(Math.round(((px - L) / (W - L - R)) * (points.length - 1)), 0), points.length - 1));
      }}
      onPointerLeave={() => setAt(null)}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="dash-gridline" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="dash-axis">{fmt(t)}</text>
        </g>
      ))}
      {points.length > 1 && <path d={`${smooth(pts, T, H - B)} L${last[0]},${H - B} L${pts[0][0]},${H - B} Z`} className="dash-area" />}
      {points.length > 1 && <path d={smooth(pts, T, H - B)} className="dash-line" />}
      {[0, Math.floor((points.length - 1) / 2), points.length - 1].filter((i, n, a) => a.indexOf(i) === n && points[i]).map((i) => (
        <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="dash-axis">{day(points[i].label)}</text>
      ))}
      {tip && (
        <g pointerEvents="none">
          <circle cx={tip[0]} cy={tip[1]} r="6" className="dash-dot" />
          <rect x={tipX} y={tipY} width="104" height="42" rx="9" className="dash-pill" />
          <text x={tipX + 11} y={tipY + 17} className="dash-pill-text small">{day(points[shown].label)}</text>
          <text x={tipX + 11} y={tipY + 33} className="dash-pill-text">{measure === "money" ? "Sales" : "Orders"}: {fmt(values[shown])}</text>
        </g>
      )}
    </svg>
  );
}

// How many product options (SKUs) of each product can be bought now, are running low, or are out.
function StockBars({ rows }: { rows: Row[] }) {
  const most = Math.max(...rows.map((r) => r.in_stock + r.low + r.out), 1);
  return (
    <div className="dash-stock-bars">
      {rows.map((r) => {
        const total = r.in_stock + r.low + r.out;
        return (
          <div key={r.name} className={total === most ? "top" : undefined} title={`${r.name}: ${r.in_stock} in stock, ${r.low} low, ${r.out} out`}>
            <b>{total}</b>
            <span style={{ height: `${Math.max((total / most) * 100, 6)}%` }}>
              {r.out > 0 && <i className="out" style={{ flexGrow: r.out }} />}
              {r.low > 0 && <i className="low" style={{ flexGrow: r.low }} />}
              {r.in_stock > 0 && <i style={{ flexGrow: r.in_stock }} />}
            </span>
            <small>{r.name}</small>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const user = useCurrentUser();
  const [period, setPeriod] = useState("30");
  const [measure, setMeasure] = useState<"money" | "value">("money");
  const days = PERIODS.find((p) => p.key === period)!.days;
  const range = useMemo(() => rangeOf(days), [days]);
  const [data, setData] = useState<{ now: Row; before: Row; charts: Row[]; orders: Row[] | null } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    setError("");
    const before = rangeOf(days, range.from);
    Promise.all([
      api(`/admin/dashboard?from=${range.from}&to=${range.to}`),
      api(`/admin/dashboard?from=${before.from}&to=${before.to}`),
      api(`/admin/dashboard-insights?from=${range.from}&to=${range.to}`).catch(() => null),
      api("/admin/orders?limit=5&pictures=1").catch(() => null), // only for staff who can open Orders
    ])
      .then(([now, prev, insights, orders]) =>
        setData({ now: now.data, before: prev.data, charts: insights?.data?.charts || [], orders: orders ? orders.data.slice(0, 5) : null }))
      .catch((err) => setError(err.message));
  }, [range, days]);

  const now = data?.now;
  const before = data?.before;
  const kpis = now && before
    ? [
        { label: "Total Sales", value: wholeRupees(now.revenue), was: rupees(before.revenue), trend: change(now.revenue, before.revenue), href: "/orders" },
        { label: "Orders", value: Number(now.orders).toLocaleString("en-IN"), was: Number(before.orders).toLocaleString("en-IN"), trend: change(now.orders, before.orders), href: "/orders" },
        { label: "Average Order", value: wholeRupees(now.aov), was: rupees(before.aov), trend: change(now.aov, before.aov), href: "/orders" },
        { label: "Production Backlog", value: `${now.productionBacklog} units`, was: "now", trend: null, href: "/fulfilment", live: true },
      ]
    : [];
  const designUnits = (now?.topDesigns || []).reduce((s: number, d: Row) => s + d.units, 0);
  const productUnits = (now?.topProducts || []).reduce((s: number, d: Row) => s + d.units, 0);
  const rowsOf = (id: string): Row[] => data?.charts.find((c) => c.id === id)?.rows || [];
  const byDay = rowsOf("by-day");
  const methods = rowsOf("methods");
  const methodTotal = methods.reduce((s, r) => s + r.value, 0);
  const places = rowsOf("locations").filter((r) => r.value > 0).slice(0, 3);
  const best: Row[] = now?.bestSellers || [];
  const lowStock = (now?.stock || []).reduce((s: number, r: Row) => s + r.low, 0);

  return (
    <section className="dash">
      <div className="dash-wrap">
        <div className="dash-board">
          <header className="dash-head">
            <div className="dash-hello">
              <Avatar name={user.name} photoKey={user.photoKey} className="avatar dash-avatar" />
              <div>
                <h1>Welcome back, {user.name}!</h1>
                <p className="muted">Sales and work in progress for the chosen dates.</p>
              </div>
            </div>
            <div className="dash-periods" role="group" aria-label="Dates">
              {PERIODS.map((p) => (
                <button key={p.key} type="button" className={period === p.key ? "on" : undefined} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>
                  {p.label}
                </button>
              ))}
            </div>
          </header>
          {now && (
            <>
              <div className="dash-kpis">
                {kpis.map((k) => (
                  <Link key={k.label} href={k.href} className="dash-kpi" title={k.live ? undefined : `Last period: ${k.was}`}>
                    <h2>{k.label}</h2>
                    <strong>{k.value}</strong>
                    {k.live ? <small>To print or pack</small> : <Trend value={k.trend} />}
                  </Link>
                ))}
              </div>

              <article className="dash-card dash-best">
                <header><h2>Best-Selling Products</h2><More href="/catalog/products" label="Products" /></header>
                {best.length ? (
                  <ul style={{ gridTemplateColumns: `repeat(${Math.max(best.length, 3)}, minmax(0, 1fr))` }}>
                    {best.map((b) => (
                      <li key={b.listingId}>
                        <ProductPicture picture={b as Row} />
                        <strong title={`${b.title} ${b.productType}`}>{b.title} {b.productType}</strong>
                        <span>From {wholeRupees(b.price)}</span>
                        <small>Sold {b.units}</small>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted">Nothing sold in these dates.</p>}
              </article>

              <article className="dash-card dash-people">
                <header><h2>Customer Insights</h2><More href="/customers" label="All" /></header>
                <h3>Payment methods</h3>
                <dl className="dash-shares">
                  {methods.map((r) => {
                    const share = methodTotal ? Math.round((r.value / methodTotal) * 100) : 0;
                    return <div key={r.label}><dt>{r.label === "Cash on delivery" ? "COD" : r.label}</dt><dd><i><b style={{ width: `${share}%` }} /></i>{share}%</dd></div>;
                  })}
                </dl>
                <div className="dash-repeat">
                  <div>
                    <h3>Repeat customers</h3>
                    <strong>{now.repeatRateBp === null ? "—" : `${Math.round(now.repeatRateBp / 100)}%`}</strong>
                    <small>{now.newCustomers} new {now.newCustomers === 1 ? "customer" : "customers"}</small>
                  </div>
                  <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
                    <circle cx="24" cy="24" r="20" />
                    <circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={`${Math.round((now.repeatRateBp || 0) / 100)} 100`} className="on" />
                    {now.repeatRateBp !== null && <text x="24" y="28">{Math.round(now.repeatRateBp / 100)}%</text>}
                  </svg>
                </div>
                <h3>Top locations</h3>
                {places.length ? (
                  <ul className="dash-places">{places.map((r) => <li key={r.label}><Icon name="pin" size={16} strokeWidth={1.7} /><span>{r.label}</span><b>{r.value}</b></li>)}</ul>
                ) : <p className="muted">No orders in these dates.</p>}
              </article>

              <div className="dash-lower">
                <article className="dash-card dash-sales">
                  <header>
                    <h2>Order Overview</h2>
                    <div className="dash-legend" role="group" aria-label="Show">
                      <button type="button" className={measure === "money" ? "on" : undefined} aria-pressed={measure === "money"} onClick={() => setMeasure("money")}>Sales</button>
                      <button type="button" className={measure === "value" ? "on" : undefined} aria-pressed={measure === "value"} onClick={() => setMeasure("value")}>Orders</button>
                    </div>
                  </header>
                  <p className="dash-sub">{measure === "money" ? "Sales" : "Orders"} by day</p>
                  {byDay.length ? <SalesChart rows={byDay} measure={measure} /> : <p className="muted">No orders in these dates.</p>}
                </article>

                {data!.orders && (
                  <article className="dash-card dash-orders">
                    <header><h2>Recent Orders</h2><More href="/orders" label="View all" /></header>
                    {data!.orders.length ? (
                      <div className="dash-table-wrap">
                        <table className="dash-table">
                          <thead><tr><th>Customer</th><th>Product</th><th>Status</th><th aria-label="Open" /></tr></thead>
                          <tbody>
                            {data!.orders.map((o: Row) => {
                              const name = o.customer?.name || o.customer?.phone || "—";
                              return (
                                <tr key={o.orderId}>
                                  <td><span className="dash-who"><Avatar name={name} className="avatar" /><span><b title={name}>{name}</b><small>{day(o.placedAt)}</small></span></span></td>
                                  <td>
                                    <Link href={`/orders/${o.orderId}`} className="dash-item">
                                      <ProductPicture picture={o.firstItem} className="small" />
                                      <span>
                                        <b>{o.firstItem ? `${o.firstItem.title} ${o.firstItem.variant?.productType || ""}` : o.number}{o.units > 1 ? ` +${o.units - 1}` : ""}</b>
                                        <small title={o.number}>{rupees(o.grandTotal)} total</small>
                                      </span>
                                    </Link>
                                  </td>
                                  <td><span className={`dash-status s-${String(o.derivedStatus || "").split(/[_:]/)[0]}`}>{words(o.derivedStatus)}</span></td>
                                  <td className="dash-go"><Link href={`/orders/${o.orderId}`} aria-label={`Open order ${o.number}`}><Icon name="chevronRight" size={16} strokeWidth={2} /></Link></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : <p className="muted">No orders yet.</p>}
                  </article>
                )}
              </div>

              <article className="dash-card dash-stock">
                <header><h2>Inventory Snapshot</h2><More href="/catalog/stock" label="Open stock" arrowOnly /></header>
                <p>{lowStock || now.stockOuts ? `${lowStock} running low, ${now.stockOuts} out of stock` : "Every option is in stock"}</p>
                {now.stock?.length ? <StockBars rows={now.stock} /> : <p className="muted">No products yet.</p>}
                <ul className="dash-key"><li>In stock</li><li className="low">Low</li><li className="out">Out</li></ul>
              </article>
            </>
          )}
        </div>
        {error && <div className="alert alert-error">{error}</div>}
        {!data && !error && <div className="page-loading"><Loader size={56} /></div>}

          {now && (
            <div className="dash-more">
              <article className="dash-card dash-tops">
                <header><h2>Top Designs</h2><More href="/catalog/designs" label="Designs" /></header>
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

              <article className="dash-card dash-list-card">
                <header><h2>Top Product Types</h2></header>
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

              <article className="dash-card dash-ops">
                <header><h2>Returns</h2><More href="/returns" label="Open" /></header>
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
            </div>
          )}
      </div>
      {now && <InsightsPanel endpoint="/admin/dashboard-insights" storageKey="dashboard.insights" title="Charts" range={range} />}
    </section>
  );
}
