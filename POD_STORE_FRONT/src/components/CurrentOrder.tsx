"use client";
// The newest order still on its way: what it is, when it comes and how far it has got.
import Link from "next/link";
import { useState } from "react";
import { dayShort, headline, longDay, statusText, STEPS, stepOf } from "@/lib/orders";
import { rupees } from "@/lib/store";
import type { Order } from "@/lib/types";
import Icon from "./Icon";
import Mockup from "./Mockup";
import Parcels from "./Parcels";

const GONE = new Set(["cancelled", "expired", "refunded"]);

export default function CurrentOrder({ order }: { order: Order }) {
  const [open, setOpen] = useState(false);
  const at = stepOf(order.status);
  const items = order.items.filter((i) => !GONE.has(i.status));
  const seen = new Set<string>();
  const pictures = items.filter((i) => { const key = `${i.listingId} ${i.variant?.colour}`; return !seen.has(key) && seen.add(key); }).slice(0, 2);
  const eta = order.shipments.find((s) => s.eta && s.status !== "delivered")?.eta;
  const sent = order.shipments.flatMap((s) => s.history).find((h) => h.status === "shipped")?.at;
  const dates = [dayShort(order.placedAt), "", "", sent ? `Since ${dayShort(sent)}` : "", eta ? `By ${dayShort(eta)}` : ""];

  return (
    <section className="now" aria-labelledby="now-title">
      <div className="now-text">
        <h2 id="now-title">{headline(items.map((i) => i.variant?.productType || i.title), order.status)}</h2>
        {eta && <p className="now-when">Expected {longDay(eta)}</p>}
        <p>Order {order.number}. {order.paymentMethod === "cod" ? (order.dueOnDelivery > 0 ? `Keep ${rupees(order.dueOnDelivery)} ready, you pay in cash on delivery.` : "Cash on delivery.") : order.paymentStatus === "paid" ? "Paid online." : "Online payment not completed."}</p>
        <div className="form-links">
          <Link href={`/account/orders/${order.number}`} className="btn">View order</Link>
          {order.shipments.length > 0 && <button type="button" className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide updates" : "See every update"}</button>}
        </div>
      </div>
      <div className={`now-picture ${pictures.length > 1 ? "two" : ""}`}>
        {pictures.map((i) => <Mockup key={i.orderItemId} baseImage={i.baseImage} printBox={i.printBox} art={i.image} alt={[i.title, i.variant?.productType, i.variant?.colour].filter(Boolean).join(", ")} />)}
      </div>
      <ol className="now-steps" aria-label="Order progress">
        {STEPS.map((step, i) => (
          <li key={step} className={i > at ? "todo" : ""} aria-current={i === at ? "step" : undefined}>
            <span>{i === at ? <Icon name="package-location" size={32} /> : i < at && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}</span>
            <strong>{i === at && i > 0 && order.status !== "shipped" ? statusText(order.status.split("+")[0]) : step}</strong>
            {dates[i] && <small>{dates[i]}</small>}
          </li>
        ))}
      </ol>
      {open && <div className="now-updates"><Parcels parcels={order.shipments} /></div>}
    </section>
  );
}
