"use client";

import ListPage from "@/components/ListPage";
import { StatusChip } from "@/lib/format";

// Store settings (doc 08 defaults). Money values are paise, rates basis points; lists are comma-separated.
const show = (v) => (Array.isArray(v) ? v.join(", ") : v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const drawer = {
  noun: "Setting",
  icon: "lock",
  titleKey: "key",
  subtitle: (s) => (s.isDefault ? "Default value" : "Changed from default"),
  hideStatus: true,
  fields: [
    { key: "key", label: "Setting", icon: "idCard", readOnly: true },
    { key: "value", label: "Value", icon: "edit", hint: "Amounts in paise, rates in basis points, lists comma-separated, true/false for switches" },
  ],
};

export default function SettingsPage() {
  return (
    <ListPage
      title="Settings"
      description="Fees, thresholds and switches the store and admin use."
      tableTitle="Settings"
      filterTitle="Setting Filter"
      path="/admin/settings"
      searchKeys={["key", "value"]}
      searchPlaceholder="Search by setting name..."
      initialSort={{ key: "key", direction: "asc" }}
      noCreate
      noDelete
      drawer={drawer}
      rowsTransform={(rows) => rows.map((s) => ({ ...s, value: show(s.value) }))}
      columns={[
        { key: "key", label: "Setting", render: (row) => <span className="mono">{row.key}</span> },
        { key: "value", label: "Value" },
        { key: "isDefault", label: "Source", render: (row) => <StatusChip value={row.isDefault ? "default" : "changed"} /> },
      ]}
    />
  );
}
