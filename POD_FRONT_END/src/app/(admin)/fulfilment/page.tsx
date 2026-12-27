"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import InsightsPanel from "@/components/InsightsPanel";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import PrintArt from "@/components/PrintArt";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { useShipmentDrawer } from "@/components/useShipmentDrawer";
import { day, filterOn, rupees, when, words, StatusChip } from "@/lib/format";
import { RETURNED_CONFIRM, SHIPPING_OPTIONS, ShippingChip, shippingLabel } from "@/lib/shipping";

// Fulfilment (doc 05): print jobs (queued → printing → QC pass/fail → packed; QC fail queues a reprint),
// orders with packed items (assign the shipping company), and the shipments with their status updates.
const NEXT_JOB: Record<string, string[]> = { queued: ["printing"], printing: ["qc_pass", "qc_fail"], qc_pass: ["packed"] };
const ADVICE: Record<string, string> = { ship_all: "All packed", wait_for_rest: "Wait for the rest", nothing_packed: "Nothing packed" };
const VIEWS = [
  { key: "jobs", label: "Print Jobs", icon: "shirt" },
  { key: "ready", label: "Ready to Ship", icon: "box" },
  { key: "shipments", label: "Shipments", icon: "truck" },
];

export default function FulfilmentPage() {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(pathname)?.isWritable);
  const [view, setView] = useState("jobs");
  const [busy, setBusy] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const { openShipment, shipmentDrawer } = useShipmentDrawer(() => setVersion((v) => v + 1));

  const act = async (key: string, label: string, fn: () => Promise<any>, reload: () => Promise<void>) => {
    setBusy(key);
    try {
      const result = await fn();
      toast.success(label, result.message);
      await reload();
    } catch (err) {
      toast.error("That did not work", err.message);
    } finally {
      setBusy(null);
    }
  };

  const moveShipment = async (row: any, status: string, reload: () => Promise<void>) => {
    if (status === "returned" && !(await toast.confirm(RETURNED_CONFIRM))) return;
    await act(`s${row.shipmentId}`, "Shipping status updated", () => api(`/admin/shipments/${row.shipmentId}/status`, { method: "PUT", body: { status } }), reload);
  };

  const switcher = () => (
    <>
      {VIEWS.filter((v) => v.key !== view).map((v) => (
        <button key={v.key} type="button" className="btn btn-outline btn-pill btn-icon" onClick={() => setView(v.key)}>
          <Icon name={v.icon} size={17} strokeWidth={1.8} />
          {v.label}
        </button>
      ))}
    </>
  );
  const openOrder = (orderId: number) => (
    <button type="button" className="icon-action view" onClick={() => router.push(`/orders/${orderId}`)} aria-label="Open order" title="Open order">
      <Icon name="eye" size={16} strokeWidth={1.8} />
    </button>
  );

  const insights = <InsightsPanel endpoint="/admin/fulfilment-insights" storageKey="fulfilment.insights" title="Fulfilment insights" note="The tables below are not filtered by these dates." />;

  if (view === "ready") {
    return (
      <>
        <ListPage
          intro={insights}
          key="ready"
          reloadKey={version}
          title="Ready to Ship"
          description="Orders with packed items. Assign the shipping company, then mark the parcel shipped under Shipments."
          tableTitle="Orders"
          filterTitle="Order Filter"
          path="/admin/ready-to-ship"
          idKey="orderId"
          searchKeys={["number"]}
          searchPlaceholder="Search by order number..."
          headerActions={switcher}
          rowActions={(row) => openOrder(row.orderId)}
          columns={[
            { key: "number", label: "Order", render: (row) => <span className="mono">{row.number}</span> },
            { key: "placedAt", label: "Placed", render: (row) => when(row.placedAt) },
            { key: "paymentMethod", label: "Payment", render: (row) => words(row.paymentMethod) },
            { key: "packed", label: "Packed / pending", sortable: false, render: (row) => `${row.packedItemIds.length} / ${row.pendingItemIds.length}` },
            { key: "advice", label: "Packing", render: (row) => <StatusChip value={ADVICE[row.advice]} /> },
            {
              key: "shippingStatus", label: "Shipping",
              render: (row) => (
                <div className="ship-cell">
                  <ShippingChip value={row.shippingStatus} />
                  {row.shipment && <small title={`${row.shipment.courier}, ${row.shipment.awb}`}>{row.shipment.courier}, {row.shipment.awb}</small>}
                  {canEdit && row.shippingStatus === "pending_shipment" && <button type="button" className="link-btn small" onClick={() => openShipment(row)} aria-label={`Assign shipping company to ${row.number}`}>Assign company</button>}
                </div>
              ),
            },
          ]}
        />
        {shipmentDrawer}
      </>
    );
  }

  if (view === "shipments") {
    return (
      <ListPage
        intro={insights}
        key="shipments"
        title="Shipments"
        description="Every parcel, with its shipping company and status. Update the status here or on the order."
        tableTitle="Shipments"
        filterTitle="Shipment Filter"
        path="/admin/shipments"
        idKey="shipmentId"
        searchKeys={["awb", "courier", (row) => row.order?.number]}
        searchPlaceholder="Search by AWB, order or company..."
        filters={[{ key: "status", label: "Status", options: SHIPPING_OPTIONS.slice(1), getValue: (row) => row.status }, filterOn("direction", "Direction", ["forward", "reverse"]), filterOn("purpose", "Purpose", ["sale", "exchange", "return_pickup"])]}
        headerActions={switcher}
        rowActions={(row, reload) => (
          <>
            {canEdit && row.nextStatuses.length > 0 && (
              <select className="filter-select" aria-label={`Update ${row.awb}`} value="" disabled={busy === `s${row.shipmentId}`} onChange={(e) => e.target.value && moveShipment(row, e.target.value, reload)}>
                <option value="">Update…</option>
                {row.nextStatuses.map((s: string) => <option key={s} value={s}>{shippingLabel(s)}</option>)}
              </select>
            )}
            {openOrder(row.orderId)}
          </>
        )}
        columns={[
          { key: "awb", label: "AWB", render: (row) => <div className="ship-cell plain"><span className="mono">{row.awb || "—"}</span>{row.courier && <small title={row.courier}>{row.courier}</small>}</div> },
          { key: "order", label: "Order", sortValue: (row) => row.order?.number, render: (row) => row.order?.number },
          { key: "status", label: "Status", render: (row) => <ShippingChip value={row.status} /> },
          { key: "purpose", label: "Purpose", render: (row) => words(row.purpose) },
          { key: "eta", label: "Expected", render: (row) => day(row.eta) },
          { key: "items", label: "Units", sortValue: (row) => row.items?.length, render: (row) => row.items?.length || 0 },
          { key: "codAmount", label: "COD", align: "right", render: (row) => rupees(row.codAmount) },
          { key: "invoice", label: "Invoice", sortValue: (row) => row.invoice?.number, render: (row) => (row.invoice ? <span className="mono">{row.invoice.number}</span> : "—") },
        ]}
      />
    );
  }

  return (
    <ListPage
      intro={insights}
      key="jobs"
      title="Print Jobs"
      description="Work for the print partner, oldest first. A QC fail queues a reprint automatically."
      tableTitle="Print Jobs"
      filterTitle="Job Filter"
      path="/admin/print-jobs"
      idKey="printJobId"
      searchKeys={[(row) => row.orderItem?.order?.number, (row) => row.orderItem?.designTitleSnap]}
      searchPlaceholder="Search by order or design..."
      filters={[filterOn("status", "Status", ["queued", "printing", "qc_pass", "qc_fail", "packed"])]}
      headerActions={switcher}
      rowActions={(row, reload) => (
        <>
          {canEdit && row.orderItem?.status !== "cancelled" &&
            (NEXT_JOB[row.status] || []).map((to: any) => (
              <button key={to} type="button" className={`btn btn-sm btn-pill ${to === "qc_fail" ? "btn-danger" : "btn-outline"}`} disabled={busy === `j${row.printJobId}`} onClick={() => act(`j${row.printJobId}`, "Job updated", () => api(`/admin/print-jobs/${row.printJobId}/status`, { method: "PUT", body: { status: to } }), reload)}>
                {words(to)}
              </button>
            ))}
        </>
      )}
      columns={[
        { key: "order", label: "Order", sortValue: (row) => row.orderItem?.order?.number, render: (row) => <span className="mono">{row.orderItem?.order?.number}</span> },
        { key: "design", label: "Design", sortValue: (row) => row.orderItem?.designTitleSnap, render: (row) => <PrintArt print={row.print} path={`/admin/print-jobs/${row.printJobId}/artwork`} title={row.orderItem?.designTitleSnap} /> },
        { key: "variant", label: "Variant", sortable: false, render: (row) => { const v = row.orderItem?.variantSnap || {}; return [v.productType, v.style, v.colour, v.size].filter(Boolean).join(" · "); } },
        { key: "attempt", label: "Attempt" },
        { key: "partner", label: "Partner", sortValue: (row) => row.partner?.name, render: (row) => row.partner?.name || "—" },
        { key: "queuedAt", label: "Queued", render: (row) => when(row.queuedAt) },
        { key: "status", label: "Status", render: (row) => <>{row.orderItem?.flag && <span className="badge">{words(row.orderItem.flag)}</span>} <StatusChip value={row.orderItem?.status === "cancelled" ? "cancelled" : row.status} /></> },
      ]}
    />
  );
}
