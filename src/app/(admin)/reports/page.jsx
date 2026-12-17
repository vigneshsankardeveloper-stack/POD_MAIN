"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import FormField from "@/components/FormField";
import DataTable from "@/components/DataTable";
import { api } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

// Reports (doc 02 D12): pick a report and dates, see it here, download it as CSV.
const iso = (d) => d.toISOString().slice(0, 10);

export default function ReportsPage() {
  const toast = useToast();
  const [list, setList] = useState([]);
  const [form, setForm] = useState(() => ({ report: "sales", from: iso(new Date(Date.now() - 29 * 86400000)), to: iso(new Date()) }));
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api("/admin/reports").then((r) => setList(r.data)).catch((err) => toast.error("Could not load reports", err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const query = `${form.report}?from=${form.from}&to=${form.to}`;
  useEffect(() => {
    setLoading(true);
    api(`/admin/reports/${query}`)
      .then((r) => setResult(r.data))
      .catch((err) => { setResult(null); toast.error("Could not run report", err.message); })
      .finally(() => setLoading(false));
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = list.find((r) => r.id === form.report)?.name || "Report";
  const rows = (result?.rows || []).map((row, index) => ({ __id: index, ...row }));

  return (
    <section>
      <header className="page-header">
        <div>
          <h1>Reports</h1>
          <p className="muted">Sales, GST, margin, coupons, returns, RTO, searches and designs.</p>
        </div>
        <a className="btn btn-primary btn-pill btn-icon" href={`/api/admin/reports/${query}&format=csv`} download>
          <Icon name="list" size={17} strokeWidth={1.8} />
          Download CSV
        </a>
      </header>
      <section className="form-section">
        <div className="form-grid">
          <FormField id="report" label="Report" icon="chart">
            <select id="report" value={form.report} onChange={(e) => setForm({ ...form, report: e.target.value })}>
              {list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </FormField>
          <FormField id="from" label="From" icon="check"><input id="from" type="date" value={form.from} max={form.to} onChange={(e) => e.target.value && setForm({ ...form, from: e.target.value })} /></FormField>
          <FormField id="to" label="To" icon="check"><input id="to" type="date" value={form.to} min={form.from} onChange={(e) => e.target.value && setForm({ ...form, to: e.target.value })} /></FormField>
        </div>
      </section>
      <DataTable
        rows={rows}
        rowKey={(row) => row.__id}
        loading={loading}
        title={name}
        filterTitle="Report Filter"
        searchKeys={(result?.columns || []).map((c) => c.key)}
        searchPlaceholder="Search the report..."
        columns={(result?.columns || []).map((c) => ({ key: c.key, label: c.label }))}
      />
    </section>
  );
}
