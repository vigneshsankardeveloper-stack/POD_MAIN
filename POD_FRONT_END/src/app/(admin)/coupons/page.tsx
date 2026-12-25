"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import Icon from "@/components/Icon";
import { api } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { filterOn, rupees, percent, day, words } from "@/lib/format";

// Coupons (doc 03 F-58): pct value is in basis points (typed as %), flat value and limits in paise (typed as ₹).
const drawer: DrawerConfig = {
  noun: "Coupon",
  icon: "tag",
  titleKey: "code",
  subtitle: (c) => `${words(c.type)} coupon`,
  newRecord: { type: "pct", firstOrderOnly: false },
  fields: [
    { key: "code", label: "Code", icon: "tag", required: true, maxLength: 40, hint: "Saved in capitals", validate: (v) => (/^[A-Za-z0-9_-]{3,40}$/.test(v) ? "" : "3–40 letters, numbers, dash or underscore") },
    { key: "type", label: "Type", icon: "filter", type: "select", options: [{ value: "pct", label: "Percent off" }, { value: "flat", label: "Flat amount off" }, { value: "free_ship", label: "Free shipping" }] },
    { key: "value", label: "Value", icon: "chart", type: "number", hint: "Percent coupons: basis points (1000 = 10%). Flat: paise (10000 = ₹100)." },
    { key: "maxDiscount", label: "Max discount (₹)", icon: "chart", type: "money", hint: "Cap for percent coupons" },
    { key: "minCart", label: "Minimum cart (₹)", icon: "cart", type: "money" },
    { key: "globalLimit", label: "Total uses", icon: "users", type: "number" },
    { key: "perUserLimit", label: "Uses per customer", icon: "user", type: "number" },
    { key: "firstOrderOnly", label: "First order only", icon: "check", type: "boolean" },
    { key: "startsAt", label: "Starts", icon: "check", type: "datetime" },
    { key: "endsAt", label: "Ends", icon: "x", type: "datetime" },
    { key: "scope", label: "Scope (JSON)", icon: "filter", type: "json", hint: '{"type":"all"} or {"type":"collection","ids":[3]}' },
  ],
};

const valueText = (c: any) => (c.type === "pct" ? percent(c.value) : c.type === "flat" ? rupees(c.value) : "Free shipping");

export default function CouponsPage() {
  const toast = useToast();
  const usage = async (row: any) => {
    try {
      const { data } = await api(`/admin/coupons/${row.couponId}/usage`);
      toast.success(`${row.code}: ${data.count} use${data.count === 1 ? "" : "s"}`, `Total discount given ${rupees(data.totalDiscount)}.`);
    } catch (err) {
      toast.error("Could not load usage", err.message);
    }
  };
  return (
    <ListPage
      title="Coupons"
      description="Discount codes, their limits and where they apply."
      tableTitle="Coupons"
      filterTitle="Coupon Filter"
      path="/admin/coupons"
      idKey="couponId"
      searchKeys={["code"]}
      searchPlaceholder="Search by code..."
      filters={[filterOn("type", "Type", ["pct", "flat", "free_ship"])]}
      drawer={drawer}
      rowActions={(row) => (
        <button type="button" className="icon-action" onClick={() => usage(row)} aria-label={`Usage of ${row.code}`} title="Usage">
          <Icon name="chart" size={16} strokeWidth={1.7} />
        </button>
      )}
      columns={[
        { key: "code", label: "Code", render: (row) => <span className="mono">{row.code}</span> },
        { key: "type", label: "Type", render: (row) => words(row.type) },
        { key: "value", label: "Value", render: valueText },
        { key: "minCart", label: "Min cart", render: (row) => rupees(row.minCart) },
        { key: "endsAt", label: "Ends", render: (row) => day(row.endsAt) },
        activeColumn,
      ]}
    />
  );
}
