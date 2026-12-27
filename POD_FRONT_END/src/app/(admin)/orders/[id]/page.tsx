"use client";

import type { Row } from "@/lib/types";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import PrintArt from "@/components/PrintArt";
import FormField from "@/components/FormField";
import Loader from "@/components/Loader";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import OrderShipping from "@/components/OrderShipping";
import { useShipmentDrawer } from "@/components/useShipmentDrawer";
import { rupees, when, words, StatusChip, readable } from "@/lib/format";
import { ShippingChip } from "@/lib/shipping";
import PageIcon from "@/components/PageIcon";

// One order (doc 02 D6, doc 05): units (one row per unit), payment, its shipment (one shipping company), release to
// production, invoices, cancellation, returns, refunds and staff notes. The server enforces every rule and state change.
const ADVICE: Record<string, string> = {
  nothing_packed: "Nothing is packed yet.",
  ship_all: "Everything is packed and can be shipped.",
  wait_for_rest: "Some items are not packed yet. The order ships once all of them are.",
};
const RETURN_REASONS = ["defect", "wrong_item", "wrong_size", "size_exchange"];

export default function OrderPage() {
  const { id } = useParams();
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const can = (route: string) => Boolean(menuFor(route)?.isWritable);
  const [order, setOrder] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [returnLines, setReturnLines] = useState<Record<number, any>>({});

  const load = useCallback(() => api(`/admin/orders/${id}`).then(({ data }) => setOrder(data)).catch((err) => setError(err.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  const { openShipment, shipmentDrawer } = useShipmentDrawer(load);

  const run = async (done: string, fn: () => Promise<any>): Promise<boolean> => {
    setBusy(true);
    try {
      const result = await fn();
      toast.success(done, result?.message || "Done.");
      setSelected([]);
      await load();
      return true;
    } catch (err) {
      toast.error("That did not work", err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!order) return <div className="page-loading"><Loader size={56} /></div>;

  const items = order.items || [];
  const picked = items.filter((i: any) => selected.includes(i.orderItemId));
  const toggle = (itemId: number) => setSelected((prev) => (prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId]));
  const address = order.shippingAddress || {};
  const canOrders = can("/orders");
  const canFulfil = can("/fulfilment");
  const canReturns = can("/returns");

  const requestReturn = () => {
    const lines = picked.map((i: any) => {
      const line = returnLines[i.orderItemId] || {};
      return { orderItemId: i.orderItemId, reason: line.reason || "wrong_size", photoKeys: line.photoKeys ? line.photoKeys.split(",").map((s: any) => s.trim()).filter(Boolean) : undefined, exchangeSkuId: line.exchangeSkuId ? Number(line.exchangeSkuId) : undefined };
    });
    return run("Return requested", () => api(`/admin/orders/${id}/returns`, { method: "POST", body: { items: lines } }));
  };
  const loadExchange = async (itemId: number) => {
    try {
      const { data } = await api(`/admin/order-items/${itemId}/exchange-options`);
      setReturnLines((prev) => ({ ...prev, [itemId]: { ...prev[itemId], options: data } }));
    } catch (err) {
      toast.error("Could not load sizes", err.message);
    }
  };

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>Order {order.number}</h1>
          <p className="muted">
            Placed {when(order.placedAt || order.createdAt)} · <StatusChip value={order.derivedStatus} /> · {words(order.paymentMethod)} <StatusChip value={order.paymentStatus} />
            {order.shippingStatus && <> · Shipping <ShippingChip value={order.shippingStatus} /></>}
          </p>
        </div>
        <button type="button" className="btn btn-outline btn-pill btn-icon" onClick={() => router.push("/orders")}>
          <Icon name="chevron" size={17} strokeWidth={1.8} />
          Orders
        </button>
      </header>

      <section className="form-section">
        <h3 className="section-title"><Icon name="user" size={19} strokeWidth={1.6} /><span>Customer &amp; Totals</span></h3>
        <dl className="detail-grid">
          <div className="detail-item"><dt>Customer</dt><dd>{order.customer?.name || "—"}</dd></div>
          <div className="detail-item"><dt>Phone</dt><dd>{order.verifiedPhone}</dd></div>
          <div className="detail-item"><dt>Ship to</dt><dd>{[address.name, address.line1, address.line2, address.city, address.state, address.pincode].filter(Boolean).join(", ") || "—"}</dd></div>
          <div className="detail-item"><dt>Subtotal</dt><dd>{rupees(order.subtotal)}</dd></div>
          <div className="detail-item"><dt>Discount{order.coupon ? ` (${order.coupon.code})` : ""}</dt><dd>{rupees(order.discount)}</dd></div>
          <div className="detail-item"><dt>Shipping fee</dt><dd>{rupees(order.shippingFee)}</dd></div>
          <div className="detail-item"><dt>COD fee</dt><dd>{rupees(order.codFee)}</dd></div>
          <div className="detail-item"><dt>Grand total</dt><dd><strong>{rupees(order.grandTotal)}</strong></dd></div>
        </dl>
        {canOrders && order.paymentMethod === "online" && order.paymentStatus === "pending" && (
          <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy} onClick={() => run("Payment recorded", () => api(`/admin/orders/${id}/confirm-payment`, { method: "POST", body: { methodDetail: "manual" } }))}>
            Record payment (sandbox)
          </button>
        )}
      </section>

      <OrderShipping order={order} canEdit={canFulfil} busy={busy} run={run} openShipment={openShipment} />

      <section className="form-section">
        <h3 className="section-title"><Icon name="box" size={19} strokeWidth={1.6} /><span>Items</span></h3>
        {items.some((i: any) => ["confirmed", "in_production", "packed"].includes(i.status)) && <p className="muted">{ADVICE[order.shipmentAdvice?.advice] || ""}</p>}
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th aria-label="Select" /><th>#</th><th>Design</th><th>Variant</th><th className="align-right">Price</th><th className="align-right">Discount</th><th className="align-right">Paid</th><th className="align-right">GST</th><th className="align-right">Margin</th><th>Status</th></tr>
            </thead>
            <tbody>
              {items.map((i: any) => (
                <tr key={i.orderItemId}>
                  <td><input type="checkbox" checked={selected.includes(i.orderItemId)} onChange={() => toggle(i.orderItemId)} aria-label={`Select item ${i.orderItemId}`} /></td>
                  <td className="mono">{i.orderItemId}</td>
                  <td><PrintArt print={i.print} path={`/admin/order-items/${i.orderItemId}/artwork`} title={i.designTitleSnap} /></td>
                  <td>{[i.variantSnap?.productType, i.variantSnap?.style, i.variantSnap?.colour, i.variantSnap?.size].filter(Boolean).join(" · ")}</td>
                  <td className="align-right">{rupees(i.unitPrice)}</td>
                  <td className="align-right">{rupees(i.discountAllocated)}</td>
                  <td className="align-right">{rupees(i.netPaid)}</td>
                  <td className="align-right">{rupees(Number(i.cgst) + Number(i.sgst) + Number(i.igst))}</td>
                  <td className="align-right">{rupees(i.grossMargin)}</td>
                  <td>{i.flag && <span className="badge">{words(i.flag)}</span>} <StatusChip value={i.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="row-actions">
          {canOrders && (
            <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !items.some((i: any) => i.status === "confirmed")} onClick={() => run("Released to production", () => api(`/admin/orders/${id}/release`, { method: "POST", body: picked.length ? { itemIds: picked.map((i: any) => i.orderItemId) } : {} }))}>
              Release {picked.length ? "selected" : "all confirmed"} to production
            </button>
          )}
          {canFulfil && items.some((i: any) => i.exchangeOfOrderItemId && i.status === "packed") && (
            <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !picked.length || picked.some((i: any) => !i.exchangeOfOrderItemId || i.status !== "packed")} onClick={() => run("Exchange item shipped", () => api(`/admin/orders/${id}/shipments`, { method: "POST", body: { itemIds: picked.map((i: any) => i.orderItemId) } }))}>
              Ship selected exchange items
            </button>
          )}
        </div>

        {canOrders && (
          <div className="form-grid">
            <FormField id="cancel-reason" label="Cancel selected items: reason" icon="x" hint="Staff can cancel until an item is packed. Refunds are created automatically.">
              <input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            </FormField>
            <button type="button" className="btn btn-danger btn-pill btn-sm" disabled={busy || !picked.length || !reason.trim()} onClick={async () => (await toast.confirm({ title: `Cancel ${picked.length} item(s)?`, message: "This cannot be undone.", confirmLabel: "Cancel items", cancelLabel: "Keep", tone: "danger" })) && run("Items cancelled", () => api(`/admin/orders/${id}/cancel`, { method: "POST", body: { itemIds: picked.map((i: any) => i.orderItemId), reason } }))}>
              Cancel selected
            </button>
          </div>
        )}
      </section>

      {canReturns && picked.length > 0 && picked.every((i: any) => i.status === "delivered") && (
        <section className="form-section">
          <h3 className="section-title"><Icon name="truck" size={19} strokeWidth={1.6} /><span>Request a Return</span></h3>
          <p className="muted">Within the return window. Defect and wrong item need photo keys. Exchanges are same style, colour and price, in stock.</p>
          {picked.map((i: any) => {
            const line = returnLines[i.orderItemId] || {};
            const set = (patch: any) => setReturnLines((prev) => ({ ...prev, [i.orderItemId]: { ...prev[i.orderItemId], ...patch } }));
            return (
              <div key={i.orderItemId} className="form-grid">
                <FormField id={`r-reason-${i.orderItemId}`} label={`Item ${i.orderItemId} reason`} icon="info">
                  <select id={`r-reason-${i.orderItemId}`} value={line.reason || "wrong_size"} onChange={(e) => set({ reason: e.target.value })}>
                    {RETURN_REASONS.map((r) => <option key={r} value={r}>{readable(r)}</option>)}
                  </select>
                </FormField>
                <FormField id={`r-photos-${i.orderItemId}`} label="Photo keys" icon="box" hint="Comma-separated"><input id={`r-photos-${i.orderItemId}`} value={line.photoKeys || ""} onChange={(e) => set({ photoKeys: e.target.value })} /></FormField>
                <FormField id={`r-ex-${i.orderItemId}`} label="Exchange to size" icon="shirt">
                  <select id={`r-ex-${i.orderItemId}`} value={line.exchangeSkuId || ""} onFocus={() => !line.options && loadExchange(i.orderItemId)} onChange={(e) => set({ exchangeSkuId: e.target.value })}>
                    <option value="">Refund (no exchange)</option>
                    {(line.options || []).map((o: any) => <option key={o.skuId} value={o.skuId}>{o.size}</option>)}
                  </select>
                </FormField>
              </div>
            );
          })}
          <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy} onClick={requestReturn}>Request return</button>
        </section>
      )}

      <section className="form-section">
        <h3 className="section-title"><Icon name="truck" size={19} strokeWidth={1.6} /><span>Parcels &amp; Invoices</span></h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>AWB</th><th>Company</th><th>Purpose</th><th>Items</th><th className="align-right">COD to collect</th><th>Status</th><th>Invoice</th></tr></thead>
            <tbody>
              {(order.shipments || []).length === 0 && <tr><td colSpan={7} className="empty">No parcels yet.</td></tr>}
              {(order.shipments || []).map((s: any) => {
                const invoice = (order.invoices || []).find((inv: any) => inv.shipmentId === s.shipmentId);
                return (
                  <tr key={s.shipmentId}>
                    <td className="mono">{s.awb || "—"}</td>
                    <td>{s.company?.name || s.courier || "—"}</td>
                    <td>{words(s.purpose)}</td>
                    <td>{s.items?.map((x: any) => x.orderItemId).join(", ")}</td>
                    <td className="align-right">{rupees(s.codAmount)}</td>
                    <td><ShippingChip value={s.status} /></td>
                    <td>{invoice ? <span className="mono">{invoice.number} · {rupees(invoice.total)}</span> : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {(order.invoices || []).flatMap((inv: any) => inv.creditNotes || []).length > 0 && (
          <p className="muted">Credit notes: {(order.invoices || []).flatMap((inv: any) => (inv.creditNotes || []).map((cn: any) => `${cn.number} (${words(cn.reason)}, ${rupees(cn.total)})`)).join("; ")}</p>
        )}
      </section>

      <section className="form-section">
        <h3 className="section-title"><Icon name="chart" size={19} strokeWidth={1.6} /><span>Returns &amp; Refunds</span></h3>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Refund</th><th>Method</th><th>Reason</th><th className="align-right">Amount</th><th>Status</th><th>When</th></tr></thead>
            <tbody>
              {(order.refunds || []).length === 0 && <tr><td colSpan={6} className="empty">No refunds.</td></tr>}
              {(order.refunds || []).map((r: any) => (
                <tr key={r.refundId}><td className="mono">#{r.refundId}</td><td>{words(r.method)}</td><td>{words(r.reason)}</td><td className="align-right">{rupees(r.amount)}</td><td><StatusChip value={r.status} /></td><td>{when(r.createdAt)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {(order.returns || []).length > 0 && <p className="muted">Return requests: {order.returns.map((r: any) => `#${r.returnRequestId} ${words(r.status)}`).join("; ")}. Handle them under Returns.</p>}
      </section>

      <section className="form-section">
        <h3 className="section-title"><Icon name="edit" size={19} strokeWidth={1.6} /><span>Notes</span></h3>
        <div className="form-grid">
          <div className="span-2">
            <FormField id="note" label="Add a note" icon="edit"><input id="note" value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></FormField>
          </div>
        </div>
        <button type="button" className="btn btn-outline btn-pill btn-sm" disabled={busy || !note.trim()} onClick={() => run("Note added", () => api(`/admin/orders/${id}/notes`, { method: "POST", body: { body: note } })).then(() => setNote(""))}>Add note</button>
        <ul>
          {(order.notes || []).map((n: any) => <li key={n.orderNoteId}><span className="muted">{when(n.at || n.createdAt)}</span> {n.body}</li>)}
        </ul>
      </section>
      {shipmentDrawer}
    </section>
  );
}
