"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";

// Print partners (doc 05): who prints and packs. A user linked to a partner sees only that partner's print jobs.
const drawer: DrawerConfig = {
  noun: "Print Partner",
  icon: "building",
  titleKey: "name",
  subtitle: (p) => p.contactEmail || "Print partner",
  fields: [
    { key: "name", label: "Name", icon: "building", required: true, maxLength: 120 },
    { key: "contactEmail", label: "Email", icon: "mail", maxLength: 160, validate: (v) => (/^\S+@\S+\.\S+$/.test(v) ? "" : "Enter a valid email") },
    { key: "contactPhone", label: "Phone", icon: "phone", maxLength: 20 },
  ],
};

export default function PrintPartnersPage() {
  return (
    <ListPage
      title="Print Partners"
      description="Partners who print, pack and hand orders to the courier."
      tableTitle="Partners"
      filterTitle="Partner Filter"
      path="/admin/print-partners"
      idKey="printPartnerId"
      searchKeys={["name", "contactEmail", "contactPhone"]}
      searchPlaceholder="Search by name, email or phone..."
      drawer={drawer}
      columns={[
        { key: "name", label: "Name" },
        { key: "contactEmail", label: "Email" },
        { key: "contactPhone", label: "Phone" },
        activeColumn,
      ]}
    />
  );
}
