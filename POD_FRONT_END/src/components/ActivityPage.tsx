"use client";

import type { Column, Filter, Row, SearchKey } from "@/lib/types";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, type ApiResult } from "@/lib/api";
import DataTable from "@/components/DataTable";
import FormField from "@/components/FormField";
import Icon from "@/components/Icon";
import Tabs, { type Tab } from "@/components/Tabs";
import PageIcon from "@/components/PageIcon";

/*
  Read-only page with tabs over one table: the audit log and the cart / wishlist tracking pages.
  Each tab loads its own rows: view(tab) says from where and how to show them.
  dated: the tab has From / To dates (sent as date-times, so they follow the viewer's time zone).
*/
export interface ActivityView {
  path: string;
  query?: Record<string, string>;
  tableTitle: string;
  columns: Column[];
  searchKeys: SearchKey[];
  searchPlaceholder: string;
  filters?: Filter[];
  dated?: boolean;
  emptyText?: string;
  /** Turns the loaded rows into the table's rows (e.g. totals per product). */
  transform?: (rows: Row[]) => Row[];
  rowKey: (row: any) => string | number;
}
interface ActivityPageProps {
  title: string;
  description: string;
  tabs: Tab[];
  view: (tab: string) => ActivityView;
  /** Shown under the page header, above the tabs (e.g. a chart panel). */
  intro?: ReactNode;
  /** Shown above the table, from the loaded rows. */
  summary?: (rows: Row[], tab: string) => ReactNode;
  /** Runs with every answer (the admin log reads its tabs from it). */
  onLoaded?: (result: ApiResult) => void;
}

const LIMIT = 1000;
const isoDay = (daysAgo: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const startOf = (day: string, plusDays = 0) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + plusDays);
  return d.toISOString();
};

export default function ActivityPage({ title, description, tabs, view, intro, summary, onLoaded }: ActivityPageProps) {
  const [tab, setTab] = useState(tabs[0].key);
  const [range, setRange] = useState(() => ({ from: isoDay(6), to: isoDay(0) }));
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const current = view(tab);

  const params = new URLSearchParams({ ...current.query, limit: String(LIMIT), ...(current.dated ? { from: startOf(range.from), to: startOf(range.to, 1) } : {}) });
  const url = `${current.path}?${params}`;
  const latest = useRef(0); // a slow answer for the previous tab must not replace this one
  const loadedRef = useRef(onLoaded);
  loadedRef.current = onLoaded;

  const load = useCallback(() => {
    const request = ++latest.current;
    setLoading(true);
    setError("");
    api<Row[]>(url)
      .then((result) => {
        if (request !== latest.current) return;
        setRows(result.data);
        setTotal(result.total ?? result.data.length);
        loadedRef.current?.(result);
      })
      .catch((err) => {
        if (request !== latest.current) return;
        setRows([]);
        setTotal(0);
        setError(err.message);
      })
      .finally(() => request === latest.current && setLoading(false));
  }, [url]);
  useEffect(() => load(), [load]);

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
        <button type="button" className="btn btn-outline btn-pill" onClick={load} disabled={loading}>Refresh</button>
      </header>
      {intro}
      <Tabs tabs={tabs} value={tab} onChange={(key) => { setRows([]); setLoading(true); setTab(key); }} label={title} />
      {error && <div className="alert alert-error">{error}</div>}
      {current.dated && (
        <section className="form-section">
          <div className="form-grid">
            <FormField id="from" label="From" icon="calendar"><input id="from" type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></FormField>
            <FormField id="to" label="To" icon="calendar"><input id="to" type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></FormField>
          </div>
        </section>
      )}
      {!loading && summary?.(rows, tab)}
      {!loading && total > rows.length && (
        <p className="activity-note"><Icon name="info" size={15} /> Showing the newest {rows.length.toLocaleString()} of {total.toLocaleString()}.{current.dated ? " Choose fewer days to see the rest." : ""}</p>
      )}
      <DataTable
        key={tab}
        rows={current.transform ? current.transform(rows) : rows}
        rowKey={current.rowKey}
        loading={loading}
        title={current.tableTitle}
        filterTitle={`${title} Filter`}
        filters={current.filters}
        searchKeys={current.searchKeys}
        searchPlaceholder={current.searchPlaceholder}
        columns={current.columns}
        emptyText={current.emptyText}
        pageSizes={[25, 50, 100]}
      />
    </section>
  );
}
