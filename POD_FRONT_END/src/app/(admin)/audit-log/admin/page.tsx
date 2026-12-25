"use client";

import type { Column, Filter, Row } from "@/lib/types";
import { useState } from "react";
import ActivityPage from "@/components/ActivityPage";
import AuditDrawer from "@/components/AuditDrawer";
import Icon from "@/components/Icon";
import type { Tab } from "@/components/Tabs";
import { adminAction, changeSummary, device, deviceColumn, ipColumn, whenColumn } from "@/lib/activity";

const kindOf = (row: Row) => (row.action === "open" ? "opens" : row.entity === "Session" ? "signin" : "changes");
const kindFilter: Filter = {
  key: "kind",
  label: "All activity",
  options: [{ value: "changes", label: "Changes only" }, { value: "opens", label: "Menus opened" }, { value: "signin", label: "Sign-ins" }],
  getValue: kindOf,
};

// Audit log (doc 03 F-81): every menu a staff member opens and every change they make, one tab per module. Read only.
export default function AdminActivityPage() {
  const [modules, setModules] = useState<Tab[]>([]);
  const [entry, setEntry] = useState<Row | null>(null);

  const columns: Column[] = [
    whenColumn,
    { key: "staffName", label: "Staff" },
    ipColumn,
    { key: "menuName", label: "Menu", render: (row) => row.menuName || "—" },
    { key: "action", label: "Action", sortValue: (row) => adminAction(row.action), render: (row) => adminAction(row.action) },
    { key: "entity", label: "Record", render: (row) => (kindOf(row) === "changes" ? `${row.entity}${row.entityId ? ` #${row.entityId}` : ""}` : "—") },
    { key: "summary", label: "Details", sortable: false, className: "audit-summary", render: (row) => changeSummary(row) },
    deviceColumn,
    {
      key: "view", label: "View", sortable: false, align: "right",
      render: (row) => (
        <button type="button" className="icon-action" onClick={() => setEntry(row)} aria-label={`View entry ${row.auditLogId}`} title="View">
          <Icon name="eye" size={16} strokeWidth={1.8} />
        </button>
      ),
    },
  ];

  return (
    <>
      <ActivityPage
        title="Admin Activity"
        description="Which menus staff opened and what they changed, with the time and IP address."
        tabs={[{ key: "", label: "All" }, ...modules]}
        onLoaded={(result) => setModules(result.modules)}
        view={(tab) => ({
          path: "/admin/audit-log",
          rowKey: (row) => row.auditLogId,
          query: tab ? { module: tab } : undefined,
          dated: true,
          tableTitle: "Entries",
          columns,
          filters: tab === "signin" ? [] : [kindFilter],
          searchKeys: ["staffName", "menuName", "entity", "entityId", "ip", (row) => adminAction(row.action), (row) => device(row.userAgent), (row) => changeSummary(row)],
          searchPlaceholder: "Search by staff, menu, record, action or IP...",
          emptyText: "No activity in these dates.",
        })}
      />
      {entry && <AuditDrawer entry={entry} onClose={() => setEntry(null)} />}
    </>
  );
}
