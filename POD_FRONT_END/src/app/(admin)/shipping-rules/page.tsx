"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { DrawerConfig, Row } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import ShippingCoverage, { feeText, rangeText } from "@/components/ShippingSettings";
import { useSession } from "@/components/SessionProvider";

// Store Config > Shipping Rules: the shipping fee by order value. Active rules may not overlap (the backend checks).
const drawer: DrawerConfig = {
  noun: "Shipping Rule",
  icon: "truck",
  titleKey: "name",
  subtitle: (r) => (r.minOrder === undefined ? "Shipping rule" : `${rangeText(Number(r.minOrder), r.maxOrder === null || r.maxOrder === undefined ? null : Number(r.maxOrder))}: ${feeText(r.fee)}`),
  fields: [
    { key: "name", label: "Name", icon: "tag", required: true, maxLength: 80, wide: true, hint: "For you, e.g. Small orders or Free shipping" },
    { key: "minOrder", label: "Order value from (₹)", icon: "cart", type: "money", required: true, hint: "Included: an order of exactly this amount uses this rule" },
    { key: "maxOrder", label: "Order value below (₹)", icon: "cart", type: "money", hint: "Leave empty for this amount and above" },
    { key: "fee", label: "Shipping fee (₹)", icon: "truck", type: "money", required: true, wide: true, hint: "₹0 makes these orders ship free" },
  ],
};

export default function ShippingRulesPage() {
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(usePathname())?.isWritable);
  const [rules, setRules] = useState<Row[] | null>(null);

  return (
    <ListPage
      title="Shipping Rules"
      description="The shipping fee for each order value range. Order value is counted after discounts."
      tableTitle="Rules"
      filterTitle="Rule Filter"
      path="/admin/shipping-rules"
      idKey="shippingRuleId"
      searchKeys={["name"]}
      searchPlaceholder="Search by rule name..."
      initialSort={{ key: "minOrder", direction: "asc" }}
      drawer={drawer}
      intro={rules && <ShippingCoverage rules={rules} canEdit={canEdit} />}
      rowsTransform={(rows) => { setRules(rows); return rows; }}
      columns={[
        { key: "name", label: "Name" },
        { key: "minOrder", label: "Order value", sortValue: (row) => Number(row.minOrder), render: (row) => rangeText(Number(row.minOrder), row.maxOrder === null ? null : Number(row.maxOrder)) },
        { key: "fee", label: "Fee", sortValue: (row) => Number(row.fee), render: (row) => feeText(row.fee) },
        activeColumn,
      ]}
    />
  );
}
