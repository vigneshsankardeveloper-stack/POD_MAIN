"use client";

import type { DrawerConfig, Row } from "@/lib/types";
import { usePathname } from "next/navigation";
import ListPage from "@/components/ListPage";
import { SHIPPING_KEYS } from "@/components/ShippingSettings";
import { useSession } from "@/components/SessionProvider";
import { StatusChip } from "@/lib/format";

// Store settings (doc 08 defaults). Money values are paise, rates basis points; lists are comma-separated.
const show = (v: unknown): string => (Array.isArray(v) ? v.join(", ") : v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const drawer: DrawerConfig = {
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
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(usePathname())?.isWritable);

  // The shipping rule has its own page (Store Config > Shipping Rules), so its rows are left out here.
  const splitRows = (rows: Row[]) => {
    return rows.filter((s) => !SHIPPING_KEYS.includes(s.key)).map((s) => ({ ...s, value: show(s.value) }));
  };

  return (
    <ListPage
      title="Settings"
      description="Fees, thresholds and switches the store and admin use."
      filterTitle="Setting Filter"
      path="/admin/settings"
      idKey="key"
      searchKeys={["key", "value"]}
      searchPlaceholder="Search by setting name..."
      initialSort={{ key: "key", direction: "asc" }}
      noCreate
      noDelete
      drawer={drawer}
      rowsTransform={splitRows}
      columns={[
        { key: "key", label: "Setting", render: (row) => <span className="mono">{row.key}</span> },
        { key: "value", label: "Value" },
        { key: "isDefault", label: "Source", render: (row) => <StatusChip value={row.isDefault ? "default" : "changed"} /> },
      ]}
    />
  );
}
