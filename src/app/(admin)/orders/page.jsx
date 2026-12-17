"use client";

import { useRouter } from "next/navigation";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import { filterOn, rupees, when, words, StatusChip } from "@/lib/format";

// Orders (doc 02 D6): the list; one order's units, shipments, invoices, returns and refunds are on its page.
export default function OrdersPage() {
  const router = useRouter();
  return (
    <ListPage
      title="Orders"
      description="Every order with its payment and progress. Open one to release, ship, cancel or return items."
      tableTitle="Orders"
      filterTitle="Order Filter"
      path="/admin/orders"
      searchKeys={["number", "verifiedPhone", (row) => row.customer?.name]}
      searchPlaceholder="Search by order number, phone or name..."
      initialSort={{ key: "placedAt", direction: "desc" }}
      filters={[
        filterOn("paymentStatus", "Payment", ["pending", "paid", "cod", "failed", "expired"]),
        filterOn("paymentMethod", "Method", ["online", "cod"]),
        filterOn("derivedStatus", "Status", ["pending_payment", "confirmed", "in_production", "packed", "partially_shipped", "shipped", "delivered", "completed", "cancelled", "expired", "rto"], (row) => String(row.derivedStatus || "").split("+")[0]),
        { key: "flagged", label: "Flagged", options: [{ value: "1", label: "Needs attention" }], getValue: (row) => (row.flagged ? "1" : "") },
      ]}
      rowActions={(row) => (
        <button type="button" className="icon-action view" onClick={() => router.push(`/orders/${row.id}`)} aria-label={`Open order ${row.number}`} title="Open">
          <Icon name="eye" size={16} strokeWidth={1.8} />
        </button>
      )}
      columns={[
        { key: "number", label: "Order", render: (row) => <span className="mono">{row.number}</span> },
        { key: "placedAt", label: "Placed", sortValue: (row) => row.placedAt || row.createdAt, render: (row) => when(row.placedAt || row.createdAt) },
        { key: "customer", label: "Customer", sortValue: (row) => row.customer?.name, render: (row) => row.customer?.name || row.verifiedPhone },
        { key: "units", label: "Units" },
        { key: "grandTotal", label: "Total", align: "right", render: (row) => rupees(row.grandTotal) },
        { key: "paymentStatus", label: "Payment", render: (row) => <>{words(row.paymentMethod)} · <StatusChip value={row.paymentStatus} /></> },
        { key: "derivedStatus", label: "Status", render: (row) => <>{row.flagged && <span className="badge">flag</span>} <StatusChip value={row.derivedStatus} /></> },
      ]}
    />
  );
}
