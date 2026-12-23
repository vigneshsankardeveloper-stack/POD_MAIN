"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import InsightsPanel from "@/components/InsightsPanel";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { filterOn, rupees, when, words, StatusChip } from "@/lib/format";

// Returns & refunds (doc 02 D7, doc 05 §5.6): approve/reject → reverse pickup → picked → QC each item
// (pass = refund + credit note, or exchange; fail = item goes back). COD bank/UPI refunds are marked paid by hand.
export default function ReturnsPage() {
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(pathname)?.isWritable);
  const [view, setView] = useState("returns");
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (key: string, label: string, fn: () => Promise<any>, reload: () => Promise<void>) => {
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
    <button type="button" className="btn btn-outline btn-pill btn-icon" onClick={() => setView(view === "returns" ? "refunds" : "returns")}>
      <Icon name={view === "returns" ? "chart" : "truck"} size={17} strokeWidth={1.8} />
      {view === "returns" ? "Refunds" : "Returns"}
    </button>
  );
  const openOrder = (orderId: number) => (
    <button type="button" className="icon-action view" onClick={() => router.push(`/orders/${orderId}`)} aria-label="Open order" title="Open order">
      <Icon name="eye" size={16} strokeWidth={1.8} />
    </button>
  );

  const insights = <InsightsPanel endpoint="/admin/return-insights" storageKey="returns.insights" title="Returns insights" note="The tables below are not filtered by these dates." />;

  if (view === "refunds") {
    return (
      <ListPage
        intro={insights}
        key="refunds"
        title="Refunds"
        description="Gateway refunds go out at once; COD refunds to bank or UPI wait here until they are paid."
        tableTitle="Refunds"
        filterTitle="Refund Filter"
        path="/admin/refunds"
        idKey="refundId"
        searchKeys={[(row) => row.order?.number, "reason"]}
        searchPlaceholder="Search by order or reason..."
        filters={[filterOn("status", "Status", ["pending", "processed", "failed"]), filterOn("method", "Method", ["gateway", "bank_upi"])]}
        headerActions={switcher}
        rowActions={(row, reload) => (
          <>
            {canEdit && row.status === "pending" && row.method === "bank_upi" && (
              <button type="button" className="btn btn-sm btn-pill btn-primary" disabled={busy === row.refundId} onClick={async () => {
                const reference = window.prompt("Bank / UPI transfer reference");
                if (reference) act(row.refundId, "Refund marked paid", () => api(`/admin/refunds/${row.refundId}/processed`, { method: "POST", body: { reference } }), reload);
              }}>Mark paid</button>
            )}
            {openOrder(row.orderId)}
          </>
        )}
        columns={[
          { key: "refundId", label: "Refund", render: (row) => <span className="mono">#{row.refundId}</span> },
          { key: "order", label: "Order", sortValue: (row) => row.order?.number, render: (row) => row.order?.number },
          { key: "method", label: "Method", render: (row) => words(row.method) },
          { key: "reason", label: "Reason", render: (row) => words(row.reason) },
          { key: "amount", label: "Amount", align: "right", render: (row) => rupees(row.amount) },
          { key: "createdAt", label: "Created", render: (row) => when(row.createdAt) },
          { key: "status", label: "Status", render: (row) => <StatusChip value={row.status} /> },
        ]}
      />
    );
  }

  const qc = (row: any, item: any, result: string, outcome: string | undefined, reload: () => Promise<void>) => act(`${row.returnRequestId}-${item.returnItemId}`, "QC recorded", () => api(`/admin/returns/${row.returnRequestId}/items/${item.returnItemId}/qc`, { method: "POST", body: { result, outcome } }), reload);

  return (
    <ListPage
      intro={insights}
      key="returns"
      title="Returns"
      description="Return and exchange requests. Approving books the reverse pickup."
      tableTitle="Return Requests"
      filterTitle="Return Filter"
      path="/admin/returns"
      idKey="returnRequestId"
      searchKeys={[(row) => row.order?.number, (row) => row.customer?.name, (row) => row.customer?.phone]}
      searchPlaceholder="Search by order, name or phone..."
      filters={[filterOn("status", "Status", ["requested", "approved", "rejected", "pickup_scheduled", "picked", "closed"])]}
      headerActions={switcher}
      rowActions={(row, reload) => (
        <>
          {canEdit && row.status === "requested" && (
            <>
              <button type="button" className="btn btn-sm btn-pill btn-primary" disabled={busy === row.returnRequestId} onClick={() => act(row.returnRequestId, "Return approved", () => api(`/admin/returns/${row.returnRequestId}/decision`, { method: "POST", body: { decision: "approve" } }), reload)}>Approve</button>
              <button type="button" className="btn btn-sm btn-pill btn-danger" disabled={busy === row.returnRequestId} onClick={async () => {
                const note = window.prompt("Why is this return rejected?");
                if (note) act(row.returnRequestId, "Return rejected", () => api(`/admin/returns/${row.returnRequestId}/decision`, { method: "POST", body: { decision: "reject", note } }), reload);
              }}>Reject</button>
            </>
          )}
          {canEdit && row.status === "pickup_scheduled" && (
            <button type="button" className="btn btn-sm btn-pill btn-outline" disabled={busy === row.returnRequestId} onClick={() => act(row.returnRequestId, "Marked picked up", () => api(`/admin/returns/${row.returnRequestId}/picked`, { method: "POST" }), reload)}>Picked up</button>
          )}
          {canEdit && row.status === "picked" &&
            (row.items || []).filter((i: any) => i.qcResult === "pending").map((i: any) => (
              <span key={i.returnItemId} className="row-actions">
                <span className="muted">#{i.orderItemId}</span>
                <button type="button" className="btn btn-sm btn-pill btn-primary" disabled={busy === `${row.returnRequestId}-${i.returnItemId}`} onClick={() => qc(row, i, "pass", i.exchangeSkuId ? "exchange" : "refund", reload)}>{i.exchangeSkuId ? "Pass: exchange" : "Pass: refund"}</button>
                {i.exchangeSkuId && <button type="button" className="btn btn-sm btn-pill btn-outline" disabled={busy === `${row.returnRequestId}-${i.returnItemId}`} onClick={() => qc(row, i, "pass", "refund", reload)}>Pass: refund</button>}
                <button type="button" className="btn btn-sm btn-pill btn-danger" disabled={busy === `${row.returnRequestId}-${i.returnItemId}`} onClick={() => qc(row, i, "fail", undefined, reload)}>Fail</button>
              </span>
            ))}
          {openOrder(row.orderId)}
        </>
      )}
      columns={[
        { key: "returnRequestId", label: "Return", render: (row) => <span className="mono">#{row.returnRequestId}</span> },
        { key: "order", label: "Order", sortValue: (row) => row.order?.number, render: (row) => row.order?.number },
        { key: "customer", label: "Customer", sortValue: (row) => row.customer?.name, render: (row) => row.customer?.name || row.customer?.phone },
        { key: "items", label: "Items", sortable: false, render: (row) => (row.items || []).map((i: any) => `${i.orderItem?.designTitleSnap || i.orderItemId} (${words(i.reason)}${i.exchangeSkuId ? ", exchange" : ""}${i.qcResult !== "pending" ? `, QC ${i.qcResult}` : ""})`).join("; ") },
        { key: "createdAt", label: "Requested", render: (row) => when(row.createdAt) },
        { key: "status", label: "Status", render: (row) => <StatusChip value={row.status} /> },
      ]}
    />
  );
}
