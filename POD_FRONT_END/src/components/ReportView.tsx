"use client";

import type { Row } from "@/lib/types";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import FormField from "@/components/FormField";
import DataTable from "@/components/DataTable";
import { api } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import PageIcon from "@/components/PageIcon";

// One report (doc 02 D12): pick dates, see it here, download it as CSV.
// With `report` the page shows that report; without it, a picker lists the reports on More Reports.
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function ReportView({ report, title, description }: { report?: string; title: string; description: string }) {
  const toast = useToast();
  const [list, setList] = useState<Row[]>([]);
  const [form, setForm] = useState(() => ({ report: report || "", from: iso(new Date(Date.now() - 29 * 86400000)), to: iso(new Date()) }));
  const [result, setResult] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (report) return;
    api("/admin/reports")
      .then((r) => { setList(r.data); setForm((f) => ({ ...f, report: f.report || r.data[0]?.id || "" })); })
      .catch((err) => toast.error("Could not load reports", err.message));
  }, [report]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = form.report ? `${form.report}?from=${form.from}&to=${form.to}` : "";
  useEffect(() => {
    if (!query) return;
    setLoading(true);
    api(`/admin/reports/${query}`)
      .then((r) => setResult(r.data))
      .catch((err) => { setResult(null); toast.error("Could not run report", err.message); })
      .finally(() => setLoading(false));
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const name = report ? title : list.find((r) => r.id === form.report)?.name || "Report";
  const rows = (result?.rows || []).map((row: any, index: number) => ({ __id: index, ...row }));

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
        {query && (
          <a className="btn btn-primary btn-pill btn-icon" href={`/api/admin/reports/${query}&format=csv`} download>
            <Icon name="list" size={17} strokeWidth={1.8} />
            Download CSV
          </a>
        )}
      </header>
      <section className="form-section">
        <div className="form-grid">
          {!report && (
            <FormField id="report" label="Report" icon="chart">
              <select id="report" value={form.report} onChange={(e) => setForm({ ...form, report: e.target.value })}>
                {list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </FormField>
          )}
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
        searchKeys={(result?.columns || []).map((c: any) => c.key)}
        searchPlaceholder="Search the report..."
        columns={(result?.columns || []).map((c: any) => ({ key: c.key, label: c.label }))}
      />
    </section>
  );
}
