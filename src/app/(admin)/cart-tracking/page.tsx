"use client";

import type { Row } from "@/lib/types";
import ActivityPage from "@/components/ActivityPage";
import SummaryTiles from "@/components/SummaryTiles";
import { deviceColumn, ipColumn, storeAction, storeDetails, visitorColumn, visitorLabel, whenColumn } from "@/lib/activity";
import { rupees, when } from "@/lib/format";

const TABS = [{ key: "now", label: "In Carts Now" }, { key: "products", label: "By Product" }, { key: "history", label: "History" }];

// A visitor who has not been in the store for a day has left their cart behind.
const DAY = 24 * 60 * 60 * 1000;
const isAbandoned = (row: Row) => Date.now() - new Date(row.lastSeenAt || row.updatedAt).getTime() > DAY;
const cartStatus = (row: Row) => (isAbandoned(row) ? "abandoned" : "active");

const product = (row: Row) => <span className="stacked"><span>{row.product}</span>{row.variant && <small className="muted">{row.variant}</small>}</span>;

// Totals per product and variant, most carted first.
const byProduct = (rows: Row[]): Row[] => {
  const groups = new Map<string, Row>();
  for (const row of rows) {
    const key = `${row.product}|${row.variant}`;
    const group = groups.get(key) || { groupKey: key, product: row.product, variant: row.variant, carts: 0, qty: 0, value: 0 };
    group.carts += 1;
    group.qty += row.qty;
    group.value += row.value || 0;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.carts - a.carts || b.qty - a.qty);
};

export default function CartTrackingPage() {
  return (
    <ActivityPage
      title="Cart Tracking"
      description="What visitors have in their carts, at today's prices, and every add and remove."
      tabs={TABS}
      summary={(rows, tab) => {
        if (tab !== "now") return null;
        const carts = (list: Row[]) => new Set(list.map((row) => row.storeVisitorId)).size;
        return (
          <SummaryTiles tiles={[
            { label: "Open carts", value: carts(rows), icon: "cart", tone: "green" },
            { label: "Units in carts", value: rows.reduce((sum, row) => sum + row.qty, 0), icon: "box", tone: "sage" },
            { label: "Value in carts", value: rupees(rows.reduce((sum, row) => sum + (row.value || 0), 0)), icon: "tag", tone: "blush" },
            { label: "Abandoned carts (24 h)", value: carts(rows.filter(isAbandoned)), icon: "alert", tone: "rose" },
          ]} />
        );
      }}
      view={(tab) => {
        if (tab === "history") {
          return {
            path: "/admin/cart-tracking/history",
            rowKey: (row) => row.storeEventId,
            dated: true,
            tableTitle: "Cart Changes",
            columns: [
              whenColumn,
              visitorColumn,
              { key: "action", label: "Action", sortValue: (row) => storeAction(row.action), render: (row) => storeAction(row.action) },
              { key: "product", label: "Product", render: product },
              { key: "details", label: "Details", sortValue: storeDetails, render: storeDetails },
              ipColumn,
              deviceColumn,
            ],
            searchKeys: [(row) => visitorLabel(row.storeVisitorId), "product", "variant", "ip", (row) => storeAction(row.action)],
            searchPlaceholder: "Search by visitor, product, action or IP...",
            emptyText: "No cart changes in these dates.",
          };
        }
        if (tab === "products") {
          return {
            path: "/admin/cart-tracking",
            rowKey: (row) => row.groupKey,
            tableTitle: "Products in Carts",
            transform: byProduct,
            columns: [
              { key: "product", label: "Product", render: product },
              { key: "carts", label: "Carts", align: "right" },
              { key: "qty", label: "Units", align: "right" },
              { key: "value", label: "Value", align: "right", render: (row) => rupees(row.value) },
            ],
            searchKeys: ["product", "variant"],
            searchPlaceholder: "Search by product...",
            emptyText: "No products in carts right now.",
          };
        }
        return {
          path: "/admin/cart-tracking",
          rowKey: (row) => row.cartItemId,
          tableTitle: "Cart Items",
          columns: [
            visitorColumn,
            ipColumn,
            { key: "product", label: "Product", render: product },
            { key: "qty", label: "Qty", align: "right" },
            { key: "price", label: "Price", align: "right", render: (row) => rupees(row.price) },
            { key: "value", label: "Value", align: "right", render: (row) => rupees(row.value) },
            { key: "addedAt", label: "Added", render: (row) => when(row.addedAt) },
            { key: "lastSeenAt", label: "Last Seen", render: (row) => when(row.lastSeenAt) },
            { key: "status", label: "Status", sortValue: cartStatus, render: (row) => <span className={`status ${isAbandoned(row) ? "wait" : "on"}`}>{isAbandoned(row) ? "Abandoned" : "Active"}</span> },
            deviceColumn,
          ],
          filters: [{ key: "status", label: "All carts", options: [{ value: "active", label: "Active" }, { value: "abandoned", label: "Abandoned (24 h)" }], getValue: cartStatus }],
          searchKeys: [(row) => visitorLabel(row.storeVisitorId), "product", "variant", "ip"],
          searchPlaceholder: "Search by visitor, product or IP...",
          emptyText: "No carts right now.",
        };
      }}
    />
  );
}
