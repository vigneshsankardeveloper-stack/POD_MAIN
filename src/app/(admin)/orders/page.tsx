"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import InsightsPanel from "@/components/InsightsPanel";
import { useSession } from "@/components/SessionProvider";
import { useShipmentDrawer } from "@/components/useShipmentDrawer";
import { day, filterOn, rupees, time, words, StatusChip } from "@/lib/format";
import { SHIPPING_OPTIONS, ShippingChip } from "@/lib/shipping";

// Orders (doc 02 D6): the list, with each order's shipping status and the button to assign its shipping company; one order's units, shipments, invoices, returns and refunds are on its page.
export default function OrdersPage() {
  const router = useRouter();
  const { menuFor } = useSession();
  const canShip = Boolean(menuFor("/fulfilment")?.isWritable);
  const [version, setVersion] = useState(0);
  const { openShipment, shipmentDrawer } = useShipmentDrawer(() => setVersion((v) => v + 1));
  return (
    <>
      <ListPage
        title="Orders"
        description="Every order with its payment, progress and shipping. Open one to do more."
        tableTitle="Orders"
        filterTitle="Order Filter"
        path="/admin/orders"
        idKey="orderId"
        limit={1000}
        reloadKey={version}
        intro={<InsightsPanel endpoint="/admin/order-insights" storageKey="orders.insights" title="Order insights" note="The table below is not filtered by these dates." />}
        searchKeys={["number", "verifiedPhone", (row) => row.customer?.name, (row) => row.shipment?.awb]}
        searchPlaceholder="Search by order, phone, name or AWB..."
        initialSort={{ key: "placedAt", direction: "desc" }}
        filters={[
          filterOn("paymentStatus", "Payment", ["pending", "paid", "cod", "failed", "expired"]),
          filterOn("paymentMethod", "Method", ["online", "cod"]),
          filterOn("derivedStatus", "Status", ["pending_payment", "confirmed", "in_production", "packed", "partially_shipped", "shipped", "delivered", "completed", "cancelled", "expired", "rto"], (row) => String(row.derivedStatus || "").split("+")[0]),
          { key: "shippingStatus", label: "Shipping", options: SHIPPING_OPTIONS, getValue: (row) => row.shippingStatus || "" },
          { key: "flagged", label: "Flagged", options: [{ value: "1", label: "Needs attention" }], getValue: (row) => (row.flagged ? "1" : "") },
        ]}
        rowActions={(row) => (
          <button type="button" className="icon-action view" onClick={() => router.push(`/orders/${row.orderId}`)} aria-label={`Open order ${row.number}`} title="Open">
            <Icon name="eye" size={16} strokeWidth={1.8} />
          </button>
        )}
        columns={[
          { key: "number", label: "Order", render: (row) => <span className="mono">{row.number}</span> },
          { key: "placedAt", label: "Placed", sortValue: (row) => row.placedAt || row.createdAt, render: (row) => <div className="ship-cell plain"><span>{day(row.placedAt || row.createdAt)}</span><small>{time(row.placedAt || row.createdAt)}</small></div> },
          { key: "customer", label: "Customer", sortValue: (row) => row.customer?.name, render: (row) => row.customer?.name || row.verifiedPhone },
          { key: "units", label: "Units" },
          { key: "grandTotal", label: "Total", align: "right", render: (row) => rupees(row.grandTotal) },
          { key: "paymentStatus", label: "Payment", render: (row) => <>{words(row.paymentMethod)} · <StatusChip value={row.paymentStatus} /></> },
          { key: "derivedStatus", label: "Status", render: (row) => <>{row.flagged && <span className="badge">flag</span>} <StatusChip value={row.derivedStatus} /></> },
          {
            key: "shippingStatus", label: "Shipping",
            render: (row) => (
              <div className="ship-cell">
                <ShippingChip value={row.shippingStatus} />
                {row.shipment && <small title={`${row.shipment.courier}, ${row.shipment.awb}`}>{row.shipment.courier}, {row.shipment.awb}</small>}
                {canShip && row.shippingStatus === "pending_shipment" && <button type="button" className="link-btn small" onClick={() => openShipment(row)} aria-label={`Assign shipping company to ${row.number}`}>Assign company</button>}
              </div>
            ),
          },
        ]}
      />
      {shipmentDrawer}
    </>
  );
}
