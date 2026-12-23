"use client";

import ActivityPage from "@/components/ActivityPage";
import { deviceColumn, ipColumn, storeAction, storeDetails, visitorColumn, visitorLabel, whenColumn } from "@/lib/activity";

const TABS = [
  { key: "", label: "All" },
  { key: "shop", label: "Shop" },
  { key: "product", label: "Products" },
  { key: "search", label: "Search" },
  { key: "cart", label: "Cart" },
  { key: "wishlist", label: "Wishlist" },
];

// Store audit log: what visitors open, search, and put in their cart or wishlist. Read only.
export default function StoreActivityPage() {
  return (
    <ActivityPage
      title="Store Activity"
      description="What visitors do in the store. The store has no login, so each visitor is one browser."
      tabs={TABS}
      view={(tab) => ({
        path: "/admin/store-audit",
        rowKey: (row) => row.storeEventId,
        query: tab ? { area: tab } : undefined,
        dated: true,
        tableTitle: "Entries",
        columns: [
          whenColumn,
          visitorColumn,
          { key: "action", label: "Action", sortValue: (row) => storeAction(row.action), render: (row) => storeAction(row.action) },
          { key: "product", label: "Product", render: (row) => (row.product ? <span className="stacked"><span>{row.product}</span>{row.variant && <small className="muted">{row.variant}</small>}</span> : "—") },
          { key: "details", label: "Details", sortValue: storeDetails, render: storeDetails },
          ipColumn,
          deviceColumn,
        ],
        searchKeys: [(row) => visitorLabel(row.storeVisitorId), "product", "variant", "ip", (row) => storeAction(row.action), storeDetails],
        searchPlaceholder: "Search by visitor, product, action or IP...",
        emptyText: "No activity in these dates.",
      })}
    />
  );
}
