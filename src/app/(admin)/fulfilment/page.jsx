"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { filterOn, rupees, when, words, StatusChip } from "@/lib/format";

// Fulfilment (doc 05): print jobs (queued → printing → QC pass/fail → packed; QC fail queues a reprint),
// orders ready to ship with ship-or-wait advice, and shipment tracking updates.
const NEXT_JOB = { queued: ["printing"], printing: ["qc_pass", "qc_fail"], qc_pass: ["packed"] };
const NEXT_SHIPMENT = { forward: ["out_for_delivery", "delivered", "rto", "rto_received"], reverse: ["picked", "delivered"] };
const ADVICE = { ship_all: "Ship all", ship_ready_now: "Ship packed now", wait_for_rest: "Wait for the rest", nothing_packed: "Nothing packed" };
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
  const [busy, setBusy] = useState(null);

  const act = async (key, label, fn, reload) => {
    setBusy(key);
    try {
      const result = await fn();
      toast.success(label, result.message);
      await reload();
    } catch (err) {
      toast.error(`Could not ${label.toLowerCase()}`, err.message);
    } finally {
      setBusy(null);
    }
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
  const openOrder = (orderId) => (
    <button type="button" className="icon-action view" onClick={() => router.push(`/orders/${orderId}`)} aria-label="Open order" title="Open order">
      <Icon name="eye" size={16} strokeWidth={1.8} />
    </button>
  );

  if (view === "ready") {
    return (
      <ListPage
        key="ready"
        title="Ready to Ship"
        description="Orders with packed items. Ship from the order page; the invoice is issued at dispatch."
        tableTitle="Orders"
        filterTitle="Order Filter"
        path="/admin/ready-to-ship"
        searchKeys={["number"]}
        searchPlaceholder="Search by order number..."
        headerActions={switcher}
        rowActions={(row) => openOrder(row.id)}
        columns={[
          { key: "number", label: "Order", render: (row) => <span className="mono">{row.number}</span> },
          { key: "placedAt", label: "Placed", render: (row) => when(row.placedAt) },
          { key: "paymentMethod", label: "Payment", render: (row) => words(row.paymentMethod) },
          { key: "packed", label: "Packed / pending", sortable: false, render: (row) => `${row.packedItemIds.length} / ${row.pendingItemIds.length}` },
          { key: "advice", label: "Advice", render: (row) => <StatusChip value={ADVICE[row.advice]} /> },
        ]}
      />
    );
  }

  if (view === "shipments") {
    return (
      <ListPage
        key="shipments"
        title="Shipments"
        description="Courier shipments. Update tracking here until the courier integration is connected."
        tableTitle="Shipments"
        filterTitle="Shipment Filter"
        path="/admin/shipments"
        searchKeys={["awb", (row) => row.order?.number]}
        searchPlaceholder="Search by AWB or order number..."
        filters={[filterOn("direction", "Direction", ["forward", "reverse"]), filterOn("purpose", "Purpose", ["sale", "exchange", "return_pickup"])]}
        headerActions={switcher}
        rowActions={(row, reload) => (
          <>
            {canEdit && (NEXT_SHIPMENT[row.direction] || []).length > 0 && (
              <select className="filter-select" aria-label={`Update ${row.awb}`} value="" disabled={busy === `s${row.id}`} onChange={(e) => e.target.value && act(`s${row.id}`, "Shipment updated", () => api(`/admin/shipments/${row.id}/status`, { method: "PUT", body: { status: e.target.value } }), reload)}>
                <option value="">Update…</option>
                {NEXT_SHIPMENT[row.direction].map((s) => <option key={s} value={s}>{words(s)}</option>)}
              </select>
            )}
            {openOrder(row.orderId)}
          </>
        )}
        columns={[
          { key: "awb", label: "AWB", render: (row) => <span className="mono">{row.awb || "—"}</span> },
          { key: "order", label: "Order", sortValue: (row) => row.order?.number, render: (row) => row.order?.number },
          { key: "purpose", label: "Purpose", render: (row) => words(row.purpose) },
          { key: "items", label: "Units", sortValue: (row) => row.items?.length, render: (row) => row.items?.length || 0 },
          { key: "codAmount", label: "COD", align: "right", render: (row) => rupees(row.codAmount) },
          { key: "invoice", label: "Invoice", sortValue: (row) => row.invoice?.number, render: (row) => (row.invoice ? <span className="mono">{row.invoice.number}</span> : "—") },
          { key: "status", label: "Status", render: (row) => <StatusChip value={row.status} /> },
        ]}
      />
    );
  }

  return (
    <ListPage
      key="jobs"
      title="Print Jobs"
      description="Work for the print partner, oldest first. A QC fail queues a reprint automatically."
      tableTitle="Print Jobs"
      filterTitle="Job Filter"
      path="/admin/print-jobs"
      searchKeys={[(row) => row.orderItem?.order?.number, (row) => row.orderItem?.designTitleSnap]}
      searchPlaceholder="Search by order or design..."
      filters={[filterOn("status", "Status", ["queued", "printing", "qc_pass", "qc_fail", "packed"])]}
      headerActions={switcher}
      rowActions={(row, reload) => (
        <>
          {canEdit &&
            (NEXT_JOB[row.status] || []).map((to) => (
              <button key={to} type="button" className={`btn btn-sm btn-pill ${to === "qc_fail" ? "btn-danger" : "btn-outline"}`} disabled={busy === `j${row.id}`} onClick={() => act(`j${row.id}`, "Job updated", () => api(`/admin/print-jobs/${row.id}/status`, { method: "PUT", body: { status: to } }), reload)}>
                {words(to)}
              </button>
            ))}
        </>
      )}
      columns={[
        { key: "order", label: "Order", sortValue: (row) => row.orderItem?.order?.number, render: (row) => <span className="mono">{row.orderItem?.order?.number}</span> },
        { key: "design", label: "Design", sortValue: (row) => row.orderItem?.designTitleSnap, render: (row) => row.orderItem?.designTitleSnap },
        { key: "variant", label: "Variant", sortable: false, render: (row) => { const v = row.orderItem?.variantSnap || {}; return [v.productType, v.style, v.colour, v.size].filter(Boolean).join(" · "); } },
        { key: "attempt", label: "Attempt" },
        { key: "partner", label: "Partner", sortValue: (row) => row.partner?.name, render: (row) => row.partner?.name || "—" },
        { key: "queuedAt", label: "Queued", render: (row) => when(row.queuedAt) },
        { key: "status", label: "Status", render: (row) => <>{row.orderItem?.flag && <span className="badge">{words(row.orderItem.flag)}</span>} <StatusChip value={row.status} /></> },
      ]}
    />
  );
}
