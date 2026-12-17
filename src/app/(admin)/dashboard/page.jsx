"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import FormField from "@/components/FormField";
import { api } from "@/lib/api";
import { rupees, percent } from "@/lib/format";

// Dashboard (doc 02 D1): sales and operations at a glance, from the database. Conversion needs storefront analytics.
const iso = (d) => d.toISOString().slice(0, 10);

export default function DashboardPage() {
  const [range, setRange] = useState(() => ({ from: iso(new Date(Date.now() - 29 * 86400000)), to: iso(new Date()) }));
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setData(null);
    api(`/admin/dashboard?from=${range.from}&to=${range.to}`).then((r) => setData(r.data)).catch((err) => setError(err.message));
  }, [range]);

  const tiles = data
    ? [
        { label: "Revenue (net of discounts)", value: rupees(data.revenue), icon: "chart", tone: "green" },
        { label: "Orders", value: data.orders, icon: "cart", tone: "rose" },
        { label: "Average order", value: rupees(data.aov), icon: "tag", tone: "blush" },
        { label: "Conversion", value: data.conversion === null ? "Needs store analytics" : percent(data.conversion), icon: "users", tone: "sage" },
        { label: "Production backlog (units)", value: data.productionBacklog, icon: "shirt", tone: "sage" },
        { label: "Out-of-stock SKUs", value: data.stockOuts, icon: "box", tone: "rose" },
        { label: "Units held by stock-outs", value: data.stockOutUnits, icon: "alert", tone: "blush" },
        { label: "Open returns", value: data.pendingReturns, icon: "truck", tone: "green" },
        { label: "Refunds to pay", value: data.pendingRefunds, icon: "checkCircle", tone: "rose" },
        { label: "RTO rate", value: percent(data.rtoRateBp), icon: "info", tone: "sage" },
      ]
    : [];

  return (
    <section>
      <header className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Sales and work in progress for the chosen dates.</p>
        </div>
      </header>
      {error && <div className="alert alert-error">{error}</div>}
      <section className="form-section">
        <div className="form-grid">
          <FormField id="from" label="From" icon="check"><input id="from" type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></FormField>
          <FormField id="to" label="To" icon="check"><input id="to" type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></FormField>
        </div>
      </section>
      {!data && !error && <div className="page-loading"><Loader size={56} /></div>}
      {data && (
        <>
          <section className="form-section">
            <div className="card-tiles">
              {tiles.map((t) => (
                <div key={t.label} className="card-tile">
                  <span className={`tile-icon tone-${t.tone}`}><Icon name={t.icon} size={16} strokeWidth={1.8} /></span>
                  <div className="tile-text">
                    <small>{t.label}</small>
                    <strong title={String(t.value)}>{t.value}</strong>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="form-section">
            <h3 className="section-title"><Icon name="chart" size={19} strokeWidth={1.6} /><span>Top Sellers</span></h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Design</th><th className="align-right">Units</th><th>Product</th><th className="align-right">Units</th></tr></thead>
                <tbody>
                  {data.topDesigns.length === 0 && <tr><td colSpan={4} className="empty">No sales in these dates.</td></tr>}
                  {Array.from({ length: Math.max(data.topDesigns.length, data.topProducts.length) }).map((_, i) => (
                    <tr key={i}>
                      <td>{data.topDesigns[i]?.name || ""}</td><td className="align-right">{data.topDesigns[i]?.units ?? ""}</td>
                      <td>{data.topProducts[i]?.name || ""}</td><td className="align-right">{data.topProducts[i]?.units ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="form-section">
            <h3 className="section-title"><Icon name="cart" size={19} strokeWidth={1.6} /><span>Orders by Day</span></h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Day</th><th className="align-right">Orders</th></tr></thead>
                <tbody>
                  {data.ordersByDay.length === 0 && <tr><td colSpan={2} className="empty">No orders in these dates.</td></tr>}
                  {data.ordersByDay.map((d) => <tr key={d.day}><td>{d.day}</td><td className="align-right">{d.count}</td></tr>)}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </section>
  );
}
