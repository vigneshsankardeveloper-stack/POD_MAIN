"use client";

import type { Column, Filter, SearchKey, Sort } from "@/lib/types";
import { useEffect, useMemo, useState } from "react";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import Ornament from "@/components/Ornament";

/*
  Data table in two cards: a filter card (dropdowns + search) and a table card with
  its title, record count and pager in the header, a serial-number column, sortable columns.

  columns: [{ key, label, render?(row), sortValue?(row), sortable? (default true), align?: "right", className? }]
  searchKeys: row fields (or functions of the row) that search matches against
  filters: [{ key, label, options: [{ value, label }], getValue(row) -> value }]  (label shows inside the dropdown)
  initialSort: { key, direction: "asc" | "desc" }
*/
interface DataTableProps {
  rows: any[];
  columns: Column[];
  loading?: boolean;
  title?: string;
  filterTitle?: string;
  filterDescription?: string;
  searchKeys?: SearchKey[];
  searchPlaceholder?: string;
  filters?: Filter[];
  initialSort?: Sort | null;
  pageSizes?: number[];
  emptyText?: string;
  rowKey: (row: any) => string | number;
}
// Header icon for a column: its own icon, or one guessed from its key and label. First match wins; no match, no icon.
const COLUMN_ICONS: [RegExp, string][] = [
  [/^options$/, ""],
  [/sort/, "list"],
  [/publish/, "checkCircle"],
  [/flag|block/, "alert"],
  [/e-?mail/, "mail"],
  [/image|photo|picture|artwork|mockup|thumbnail|banner/, "camera"],
  [/phone|mobile|whatsapp/, "phone"],
  [/status|^is ?active|^active|enabled$/, "power"],
  [/date|time|(^|[a-z])at$|created|updated|placed|expires|expected|\b(eta|sent|when|starts?|ends?|added|joined)\b|last ?seen|scheduled|queued/, "calendar"],
  [/price|amount|total|mrp|cost|revenue|value|refund|gst|tax|discount|sales|paid|payment|fee|spent|^cod/, "tag"],
  [/coupon|code|sku/, "tag"],
  [/qty|quantity|stock|count|items|units|size|weight|dimension|length|pack/, "box"],
  [/ship|courier|carrier|awb|tracking|delivery|fulfil|rto/, "truck"],
  [/order|cart/, "cart"],
  [/wishlist/, "heart"],
  [/role|permission/, "shield"],
  [/product|design|style|template|garment|variant|colou?r/, "shirt"],
  [/partner|company|vendor|supplier|store|shop/, "building"],
  [/menu|route|page|link|navigation|url|slug/, "menu"],
  [/type|category|collection|group|tag|kind|record|entity|jobs?$/, "list"],
  [/customer|user|admin|staff|by$|owner|contact/, "user"],
  [/city|address|pin ?code|location|zone|region|country/, "pin"],
  [/^name$|^label$/, "tag"],
  [/message|text|title|description|question|answer|note|reason|details|summary|history|story|intro|body/, "info"],
  [/action|event/, "edit"],
  [/views?$|seen|visit/, "eye"],
  [/(^|\b)(id|no|number|#)$|invoice|return/, "idCard"],
];
export function columnIcon(column: Pick<Column, "key" | "label" | "icon">): string {
  if (column.icon === false) return "";
  if (column.icon) return column.icon;
  const text = `${column.key} ${column.label}`.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  const words = [column.key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), column.label.toLowerCase(), text];
  for (const [pattern, icon] of COLUMN_ICONS) if (words.some((w) => pattern.test(w))) return icon;
  return "";
}
const headIcon = (column: Column) => {
  const name = columnIcon(column);
  return name ? <span className="th-icon" aria-hidden="true"><Icon name={name} size={13} strokeWidth={1.8} /></span> : null;
};

export default function DataTable({
  rows,
  columns,
  loading = false,
  title = "Records",
  filterTitle = "Filter",
  filterDescription = "Refine and narrow down results using relevant search criteria.",
  searchKeys = [],
  searchPlaceholder = "Search",
  filters = [],
  initialSort = null,
  pageSizes = [10, 25, 50],
  emptyText = "Nothing here yet.",
  rowKey,
}: DataTableProps) {
  const [search, setSearch] = useState("");
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<Sort | null>(initialSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  const [filtersOpen, setFiltersOpen] = useState(true);

  // Back to page 1 whenever the visible set changes.
  useEffect(() => setPage(1), [search, filterValues, pageSize]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (term) {
        const hit = searchKeys.some((key) => {
          const value = typeof key === "function" ? key(row) : row[key];
          return value != null && String(value).toLowerCase().includes(term);
        });
        if (!hit) return false;
      }
      return filters.every((filter) => {
        const selected = filterValues[filter.key];
        return !selected || String(filter.getValue(row)) === selected;
      });
    });
  }, [rows, search, searchKeys, filters, filterValues]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const column = columns.find((c) => c.key === sort.key);
    if (!column) return filtered;
    const valueOf = column.sortValue || ((row: any) => row[column.key]);
    const direction = sort.direction === "desc" ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const x = valueOf(a);
      const y = valueOf(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1; // empty values last
      if (y == null) return -1;
      if (typeof x === "number" && typeof y === "number") return (x - y) * direction;
      return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" }) * direction;
    });
  }, [filtered, sort, columns]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const offset = (currentPage - 1) * pageSize;
  const pageRows = sorted.slice(offset, offset + pageSize);
  const activeFilters = (search.trim() ? 1 : 0) + Object.values(filterValues).filter(Boolean).length;

  const firstShown = sorted.length ? offset + 1 : 0;
  const lastShown = Math.min(offset + pageSize, sorted.length);

  const toggleSort = (key: string) => {
    setSort((current) => {
      if (!current || current.key !== key) return { key, direction: "asc" };
      if (current.direction === "asc") return { key, direction: "desc" };
      return null; // third click: back to unsorted
    });
  };

  const clearAll = () => {
    setSearch("");
    setFilterValues({});
  };

  const recordCount = loading ? "Loading…" : `${sorted.length} ${sorted.length === 1 ? "record" : "records"} found${sorted.length !== rows.length ? ` (of ${rows.length})` : ""}`;

  return (
    <div className="data-table-block">
      {/* Filter card: dropdowns show their name inside, search on the right */}
      <section className="card filter-card" role="search" aria-label={filterTitle}>
        <header className="card-header">
          <span className="card-header-icon"><Icon name="filter" size={19} strokeWidth={1.6} /></span>
          <div className="card-heading">
            <h2>{filterTitle}</h2>
            <p>{filterDescription}</p>
          </div>
          {activeFilters > 0 && (
            <button type="button" className="clear-filters" onClick={clearAll}>
              <Icon name="x" size={14} strokeWidth={2} />
              Clear ({activeFilters})
            </button>
          )}
          <button
            type="button"
            className={`dash-corner collapse-filters${filtersOpen ? "" : " closed"}`}
            onClick={() => setFiltersOpen((v) => !v)}
            aria-expanded={filtersOpen}
            aria-controls="filter-row"
            aria-label={filtersOpen ? "Hide filters" : "Show filters"}
          >
            <Icon name="chevronDown" size={16} strokeWidth={2} />
          </button>
        </header>
        <div className="filter-row" id="filter-row" hidden={!filtersOpen}>
          {filters.map((filter) => (
            <select
              key={filter.key}
              className={`filter-select${filterValues[filter.key] ? " chosen" : ""}`}
              aria-label={filter.label}
              value={filterValues[filter.key] || ""}
              onChange={(e) => setFilterValues((prev) => ({ ...prev, [filter.key]: e.target.value }))}
            >
              <option value="">{filter.label}</option>
              {filter.options.map((option) => (
                <option key={option.value} value={String(option.value)}>{option.label}</option>
              ))}
            </select>
          ))}
          <div className="search-box">
            <Icon name="search" size={19} strokeWidth={1.8} />
            <input type="search" aria-label="Search" placeholder={searchPlaceholder} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
      </section>

      {/* Table card: title + count on the left, pager on the right */}
      <section className="card table-card" aria-label={title}>
        <header className="card-header">
          <span className="card-header-icon"><Icon name="list" size={19} strokeWidth={1.6} /></span>
          <div className="card-heading">
            <h2>{title}</h2>
            <p aria-live="polite">{recordCount}</p>
          </div>
          <nav className="pager header-pager" aria-label="Pages">
            <span className="pager-label">Showing {currentPage} of {pageCount}</span>
            <button type="button" className="pager-btn" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Previous page">
              <Icon name="chevron" size={16} strokeWidth={2} />
            </button>
            <span className="pager-btn current" aria-current="page">{currentPage}</span>
            <button type="button" className="pager-btn" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pageCount} aria-label="Next page">
              <Icon name="chevronRight" size={16} strokeWidth={2} />
            </button>
          </nav>
        </header>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col" className="col-index">S.No</th>
                {columns.map((column) => {
                  const sortable = column.sortable !== false;
                  const active = sort && sort.key === column.key;
                  return (
                    <th
                      key={column.key}
                      className={[column.align === "right" ? "align-right" : "", column.className || ""].join(" ").trim() || undefined}
                      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined}
                      scope="col"
                    >
                      {sortable ? (
                        <button type="button" className={`sort-btn${active ? " active" : ""}`} onClick={() => toggleSort(column.key)}>
                          {headIcon(column)}
                          {column.label}
                          <span className="sort-arrow" aria-hidden="true">{active ? (sort.direction === "asc" ? "▲" : "▼") : "↕"}</span>
                        </button>
                      ) : (
                        <>{headIcon(column)}{column.label}</>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={columns.length + 1} className="empty loading-cell"><Loader size={40} label={`Loading ${title.toLowerCase()}…`} /></td></tr>
              )}
              {!loading && pageRows.length === 0 && (
                <tr><td colSpan={columns.length + 1} className="empty"><Ornament name="lotus-bud" className="empty-ornament" width={64} height={80} />{rows.length ? "No rows match your search or filters." : emptyText}</td></tr>
              )}
              {!loading &&
                pageRows.map((row, index) => (
                  <tr key={rowKey(row)}>
                    <td className="col-index">{offset + index + 1}</td>
                    {columns.map((column) => (
                      <td key={column.key} className={[column.align === "right" ? "align-right" : "", column.className || ""].join(" ").trim() || undefined}>
                        {column.render ? column.render(row) : row[column.key] ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        <footer className="table-footer">
          <label className="page-size">
            Rows per page:
            <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
              {pageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <span className="page-range">{firstShown}–{lastShown} of {sorted.length}</span>
        </footer>
      </section>
    </div>
  );
}

export const statusFilter = {
  key: "isActive",
  label: "Status",
  options: [
    { value: "1", label: "Active" },
    { value: "0", label: "Inactive" },
  ],
  getValue: (row: any) => (row.isActive ? "1" : "0"),
};

export const statusColumn: Column = {
  key: "isActive",
  label: "Status",
  sortValue: (row) => (row.isActive ? 0 : 1),
  render: (row) => <span className={`status ${row.isActive ? "on" : "off"}`}>{row.isActive ? "Active" : "Inactive"}</span>,
};
