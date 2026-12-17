"use client";

import ListPage from "@/components/ListPage";
import { when, words } from "@/lib/format";

// Audit log (doc 03 F-81): every admin change, newest first. Read only.
export default function AuditLogPage() {
  return (
    <ListPage
      title="Audit Log"
      description="Who changed what, and when."
      tableTitle="Entries"
      filterTitle="Audit Filter"
      path="/admin/audit-log"
      searchKeys={["entity", "entityId", "action", "staffName"]}
      searchPlaceholder="Search by record, action or staff..."
      filters={[]}
      columns={[
        { key: "at", label: "When", sortValue: (row) => row.id, render: (row) => when(row.at || row.createdAt) },
        { key: "staffName", label: "Staff" },
        { key: "action", label: "Action", render: (row) => words(row.action) },
        { key: "entity", label: "Record", render: (row) => `${row.entity}${row.entityId ? ` #${row.entityId}` : ""}` },
      ]}
      initialSort={{ key: "at", direction: "desc" }}
    />
  );
}
