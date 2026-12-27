"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { day, phoneText, stateName, statusText } from "@/lib/orders";
import { rupees, storeApi } from "@/lib/store";
import type { Order } from "@/lib/types";
import { useAccount } from "./AccountProvider";
import Icon from "./Icon";
import Mockup from "./Mockup";
import OrderSteps from "./OrderSteps";
import Parcels from "./Parcels";
import ReturnForm from "./ReturnForm";
import SignIn from "./SignIn";

export default function OrderView({ number, placed }: { number: string; placed: boolean }) {
  const { shopper, ready } = useAccount();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [returning, setReturning] = useState(false);
  const phone = shopper?.phone;
  const path = `/orders/${encodeURIComponent(number)}`;

  useEffect(() => {
    if (!phone) return;
    setError("");
    storeApi<Order>(path).then(setOrder).catch((e) => setError(e.message));
  }, [phone, path]);

  if (ready && !shopper) return <section className="signin"><Icon name="package-location" size={120} /><h1>Sign in to see this order</h1><SignIn /></section>;
  if (error && !order) return <section className="empty"><h1>{error}</h1><Link href="/account" className="btn">Your orders</Link></section>;
  if (!order) return <div className="skeleton hero-wait" role="status" aria-label="Loading your order" />;

  const cancel = async (itemIds: number[]) => {
    if (!window.confirm(itemIds.length === 1 ? "Cancel this item?" : "Cancel the whole order?")) return;
    setBusy(true);
    setError("");
    try { setOrder(await storeApi<Order>(`${path}/cancel`, { method: "POST", body: { itemIds } })); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const cancellable = order.items.filter((i) => i.canCancel);
  const returnable = order.items.filter((i) => i.canReturn);

  return (
    <div className="account">
      {placed && (
        <section className="placed" role="status">
          <img src="/home/order-success.webp" alt="" width={200} height={200} />
          <div><h1>Thank you. Your order is in.</h1><p>We print each piece after it is ordered, check it, then send it. Follow it here any time.</p></div>
        </section>
      )}
      <nav className="crumbs muted small" aria-label="Breadcrumb"><Link href="/account">Your orders</Link></nav>
      <div className="section-head">{placed ? <h2>{order.number}</h2> : <h1>{order.number}</h1>}<span className="status">{statusText(order.status)}</span></div>
      <p className="muted">Placed on {day(order.placedAt)}</p>
      {error && <p className="error" role="alert">{error}</p>}

      <OrderSteps order={order} />

      <div className="cart-cols">
        <div>
          <ul className="units">
            {order.items.map((i) => (
              <li key={i.orderItemId}>
                {i.spot ? <Mockup className="line-thumb" baseImage={i.baseImage} printBox={i.printBox} art={i.image} spot={i.spot} alt="" /> : <span className="line-thumb">{i.image && <img src={i.image} alt="" />}</span>}
                <div><strong>{i.title}</strong><div className="muted small">{i.variant && [i.variant.productType, i.variant.colour, i.variant.size].filter(Boolean).join(", ")}</div><span className="status">{statusText(i.status)}</span></div>
                <span>{rupees(i.price)}</span>
                {i.canCancel && order.items.length > 1 && <button type="button" className="link small" disabled={busy} onClick={() => cancel([i.orderItemId])} aria-label={`Cancel ${i.title}, ${i.variant?.productType}`}>Cancel</button>}
              </li>
            ))}
          </ul>
          {cancellable.length > 0 && <p className="small muted">You can cancel until printing starts. <button type="button" className="link small" disabled={busy} onClick={() => cancel(cancellable.map((i) => i.orderItemId))}>{cancellable.length === order.items.length ? "Cancel order" : "Cancel all that remain"}</button></p>}
          {order.shipments.length > 0 && <section className="panel"><h2>Delivery</h2><Parcels parcels={order.shipments} /></section>}
          {returnable.length > 0 && (returning
            ? <ReturnForm items={returnable} path={path} onDone={(o) => { setOrder(o); setReturning(false); }} onCancel={() => setReturning(false)} />
            : <p><button type="button" className="btn btn-quiet" onClick={() => setReturning(true)}>Return or exchange</button> <span className="small muted">Within {order.returnDays} days of delivery</span></p>)}
        </div>
        <aside className="summary" aria-label="Order total">
          <dl className="totals">
            <div><dt>Subtotal</dt><dd>{rupees(order.subtotal)}</dd></div>
            {order.discount > 0 && <div className="ok"><dt>Discount</dt><dd>−{rupees(order.discount)}</dd></div>}
            <div><dt>Shipping</dt><dd>{order.shippingFee ? rupees(order.shippingFee) : "Free"}</dd></div>
            {order.codFee > 0 && <div><dt>Cash on delivery fee</dt><dd>{rupees(order.codFee)}</dd></div>}
            <div className="grand"><dt>Total</dt><dd>{rupees(order.total)}</dd></div>
            {order.paymentMethod === "cod" && order.dueOnDelivery > 0 && order.dueOnDelivery !== order.total && <div><dt>To pay on delivery now</dt><dd>{rupees(order.dueOnDelivery)}</dd></div>}
          </dl>
          <p className="small">{order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentStatus === "paid" ? "Paid online" : "Online payment not completed"}</p>
          {order.address && <p className="small"><strong>{order.address.name}</strong><br />{[order.address.line1, order.address.line2, order.address.landmark].filter(Boolean).join(", ")}<br />{order.address.city}, {stateName(order.address.stateCode)} {order.address.pincode}<br />{phoneText(order.address.phone)}</p>}
          {order.invoices.map((i) => <p key={i.number} className="small">Invoice {i.number}, {rupees(i.total)}</p>)}
          <Link href="/?all=1#shop" className="link">Keep shopping</Link>
        </aside>
      </div>
    </div>
  );
}
