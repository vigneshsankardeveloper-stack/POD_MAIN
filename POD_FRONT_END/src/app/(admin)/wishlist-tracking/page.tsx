"use client";

import type { Row } from "@/lib/types";
import ActivityPage from "@/components/ActivityPage";
import SummaryTiles from "@/components/SummaryTiles";
import InsightsPanel from "@/components/InsightsPanel";
import { deviceColumn, ipColumn, storeAction, visitorColumn, visitorLabel, whenColumn } from "@/lib/activity";
import { when } from "@/lib/format";

const TABS = [{ key: "now", label: "On Wishlists Now" }, { key: "products", label: "By Product" }, { key: "history", label: "History" }];

// How many visitors want each product, most wanted first.
const byProduct = (rows: Row[]): Row[] => {
  const groups = new Map<number, Row>();
  for (const row of rows) {
    const group = groups.get(row.listingId) || { listingId: row.listingId, product: row.product, visitors: 0, lastAdded: row.addedAt };
    group.visitors += 1;
    if (row.addedAt > group.lastAdded) group.lastAdded = row.addedAt;
    groups.set(row.listingId, group);
  }
  return [...groups.values()].sort((a, b) => b.visitors - a.visitors);
};

export default function WishlistTrackingPage() {
  return (
    <ActivityPage
      title="Wishlist Tracking"
      description="Which products visitors have saved, and every add and remove."
      tabs={TABS}
      intro={<InsightsPanel endpoint="/admin/wishlist-insights" storageKey="wishlist.insights" title="Wishlist insights" note="The tables below are not filtered by these dates." />}
      summary={(rows, tab) => tab === "now" && (
        <SummaryTiles tiles={[
          { label: "Visitors with a wishlist", value: new Set(rows.map((row) => row.storeVisitorId)).size, icon: "users", tone: "green" },
          { label: "Saved products", value: rows.length, icon: "heart", tone: "rose" },
          { label: "Different products", value: new Set(rows.map((row) => row.listingId)).size, icon: "tag", tone: "blush" },
        ]} />
      )}
      view={(tab) => {
        if (tab === "history") {
          return {
            path: "/admin/wishlist-tracking/history",
            rowKey: (row) => row.storeEventId,
            dated: true,
            tableTitle: "Wishlist Changes",
            columns: [
              whenColumn,
              visitorColumn,
              { key: "action", label: "Action", sortValue: (row) => storeAction(row.action), render: (row) => storeAction(row.action) },
              { key: "product", label: "Product" },
              ipColumn,
              deviceColumn,
            ],
            searchKeys: [(row) => visitorLabel(row.storeVisitorId), "product", "ip", (row) => storeAction(row.action)],
            searchPlaceholder: "Search by visitor, product, action or IP...",
            emptyText: "No wishlist changes in these dates.",
          };
        }
        if (tab === "products") {
          return {
            path: "/admin/wishlist-tracking",
            rowKey: (row) => row.listingId,
            tableTitle: "Products on Wishlists",
            transform: byProduct,
            columns: [
              { key: "product", label: "Product" },
              { key: "visitors", label: "Visitors", align: "right" },
              { key: "lastAdded", label: "Last Added", render: (row) => when(row.lastAdded) },
            ],
            searchKeys: ["product"],
            searchPlaceholder: "Search by product...",
            emptyText: "No products on wishlists right now.",
          };
        }
        return {
          path: "/admin/wishlist-tracking",
          rowKey: (row) => row.wishlistItemId,
          tableTitle: "Wishlist Items",
          columns: [
            visitorColumn,
            { key: "product", label: "Product" },
            { key: "addedAt", label: "Added", render: (row) => when(row.addedAt) },
            { key: "lastSeenAt", label: "Last Seen", render: (row) => when(row.lastSeenAt) },
            ipColumn,
            deviceColumn,
          ],
          searchKeys: [(row) => visitorLabel(row.storeVisitorId), "product", "ip"],
          searchPlaceholder: "Search by visitor, product or IP...",
          emptyText: "No wishlists right now.",
        };
      }}
    />
  );
}
