"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";

// Shipping companies: who delivers the orders. Only active ones can be assigned to an order.
const drawer: DrawerConfig = {
  noun: "Shipping Company",
  icon: "truck",
  titleKey: "name",
  subtitle: (c) => c.contactPhone || c.contactEmail || "Shipping company",
  fields: [
    { key: "name", label: "Name", icon: "truck", required: true, maxLength: 120, wide: true },
    { key: "contactPhone", label: "Phone", icon: "phone", maxLength: 20 },
    { key: "contactEmail", label: "Email", icon: "mail", maxLength: 160, validate: (v) => (/^\S+@\S+\.\S+$/.test(v) ? "" : "Enter a valid email") },
    {
      key: "trackingUrlTemplate", label: "Tracking link", icon: "at", maxLength: 500, wide: true,
      hint: "The company's tracking page, with {awb} where the AWB number goes. Example: https://courier.example/track/{awb}",
      validate: (v) => (!/^https?:\/\/\S+$/i.test(v) ? "Enter a full web address, starting with https://" : v.includes("{awb}") ? "" : "Add {awb} where the AWB number goes"),
    },
  ],
};

export default function ShippingCompaniesPage() {
  return (
    <ListPage
      title="Shipping Companies"
      description="Who delivers your orders. Active companies can be assigned to an order."
      tableTitle="Companies"
      filterTitle="Company Filter"
      path="/admin/shipping-companies"
      idKey="shippingCompanyId"
      searchKeys={["name", "contactPhone", "contactEmail"]}
      searchPlaceholder="Search by name, phone or email..."
      drawer={drawer}
      columns={[
        { key: "name", label: "Name" },
        { key: "contactPhone", label: "Phone", render: (row) => row.contactPhone || "—" },
        { key: "contactEmail", label: "Email", render: (row) => row.contactEmail || "—" },
        { key: "trackingUrlTemplate", label: "Tracking link", sortValue: (row) => (row.trackingUrlTemplate ? 1 : 0), render: (row) => (row.trackingUrlTemplate ? "Added" : "Not added") },
        activeColumn,
      ]}
    />
  );
}
