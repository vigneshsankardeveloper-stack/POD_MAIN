"use client";

import type { Row } from "@/lib/types";
import { useState } from "react";
import Icon from "@/components/Icon";
import FormField from "@/components/FormField";
import { useToast } from "@/components/ToastProvider";
import { api } from "@/lib/api";
import { day, rupees, when } from "@/lib/format";
import { RETURNED_CONFIRM, ShippingChip, shippingLabel } from "@/lib/shipping";

interface OrderShippingProps {
  order: Row;
  canEdit: boolean;
  busy: boolean;
  /** Runs a change and reloads the order; true when it worked. */
  run: (done: string, fn: () => Promise<any>) => Promise<boolean>;
  openShipment: (order: Row, shipment?: Row) => void;
}

// The order's one shipment: assign the shipping company, move the parcel along, and its history.
// Payment and order status are shown elsewhere; this is the shipping status only.
export default function OrderShipping({ order, canEdit, busy, run, openShipment }: OrderShippingProps) {
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const shipment = (order.shipments || []).find((s: any) => s.purpose === "sale");

  if (!shipment) {
    return (
      <section className="form-section">
        <h3 className="section-title"><Icon name="truck" size={19} strokeWidth={1.6} /><span>Shipping</span></h3>
        <div className="ship-assign">
          <div>
            <ShippingChip value={order.shippingStatus} />
            <p className="muted">{order.assignBlocked ? `${order.assignBlocked}.` : "Choose the shipping company and enter its AWB number. All the items go in one shipment."}</p>
          </div>
          {canEdit && !order.assignBlocked && (
            <button type="button" className="btn btn-primary btn-pill btn-icon" disabled={busy} onClick={() => openShipment(order)}>
              <Icon name="truck" size={17} strokeWidth={1.8} />
              Assign shipping company
            </button>
          )}
        </div>
      </section>
    );
  }

  const { company } = shipment;
  const next: string[] = shipment.nextStatuses || [];
  const unpacked = order.shipmentAdvice?.pendingItemIds?.length || 0;
  const waiting = unpacked > 0 && ["created", "ready_for_pickup"].includes(shipment.status);
  const move = async () => {
    if (status === "returned" && !(await toast.confirm(RETURNED_CONFIRM))) return;
    const saved = await run("Shipping status updated", () => api(`/admin/shipments/${shipment.shipmentId}/status`, { method: "PUT", body: { status, location: location.trim() || undefined, note: note.trim() || undefined } }));
    if (!saved) return;
    setStatus("");
    setLocation("");
    setNote("");
  };

  return (
    <section className="form-section">
      <div className="section-head">
        <h3 className="section-title"><Icon name="truck" size={19} strokeWidth={1.6} /><span>Shipping</span></h3>
        {canEdit && !["delivered", "returned", "cancelled"].includes(shipment.status) && (
          <button type="button" className="btn btn-outline btn-pill btn-sm btn-icon" disabled={busy} onClick={() => openShipment(order, shipment)}>
            <Icon name="edit" size={15} strokeWidth={1.8} />
            Edit details
          </button>
        )}
      </div>
      <div className="ship-cols">
        <div>
          <dl className="detail-grid">
            <div className="detail-item"><dt>Shipping status</dt><dd><ShippingChip value={shipment.status} /></dd></div>
            <div className="detail-item"><dt>Shipping company</dt><dd>{company?.name || shipment.courier || "—"}</dd></div>
            <div className="detail-item"><dt>AWB number</dt><dd>{shipment.awb || "—"}</dd></div>
            <div className="detail-item"><dt>Tracking</dt><dd>{shipment.trackingUrl ? <a className="text-link" href={shipment.trackingUrl} target="_blank" rel="noopener noreferrer">Track parcel</a> : "No tracking link for this company"}</dd></div>
            <div className="detail-item"><dt>Shipment date</dt><dd>{day(shipment.shipmentDate)}</dd></div>
            <div className="detail-item"><dt>Expected delivery</dt><dd>{day(shipment.eta)}</dd></div>
            <div className="detail-item"><dt>Shipping charge</dt><dd>{rupees(shipment.shippingCharge)}</dd></div>
            <div className="detail-item"><dt>COD to collect</dt><dd>{Number(shipment.codAmount) ? rupees(shipment.codAmount) : "Nothing, already paid"}</dd></div>
            {company?.contactPhone && <div className="detail-item"><dt>Company phone</dt><dd><a className="text-link" href={`tel:${company.contactPhone}`}>{company.contactPhone}</a></dd></div>}
            {company?.contactEmail && <div className="detail-item"><dt>Company email</dt><dd><a className="text-link" href={`mailto:${company.contactEmail}`}>{company.contactEmail}</a></dd></div>}
          </dl>

          {canEdit && next.length > 0 && (
            <div className="ship-update">
              <div className="form-grid">
                <FormField id="ship-status" label="Update status to" icon="truck" className="span-2" hint={waiting ? `${unpacked} item(s) still have to be packed before the parcel can be ready or shipped.` : status === "shipped" ? "The invoice is issued when the parcel is shipped." : undefined}>
                  <select id="ship-status" value={status} onChange={(e) => setStatus(e.target.value)} disabled={busy}>
                    <option value="">Choose a status</option>
                    {next.map((s) => <option key={s} value={s}>{shippingLabel(s)}</option>)}
                  </select>
                </FormField>
                <FormField id="ship-location" label="Location (optional)" icon="pin"><input id="ship-location" value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} disabled={busy} /></FormField>
                <FormField id="ship-note" label="Note (optional)" icon="edit"><input id="ship-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} disabled={busy} /></FormField>
              </div>
              <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !status} onClick={move}>Update status</button>
            </div>
          )}
        </div>

        <div className="ship-track">
          <h4>Tracking history</h4>
          <ol>
            {(shipment.tracking || []).map((t: any) => (
              <li key={t.shipmentTrackingHistoryId}>
                <strong>{shippingLabel(t.status)}</strong>
                <span>{[when(t.occurredAt || t.createdAt), t.location].filter(Boolean).join(", ")}</span>
                {t.note && <p>{t.note}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
