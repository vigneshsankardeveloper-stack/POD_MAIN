"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { lineId, useCart, useQuote } from "@/components/CartProvider";
import Icon from "@/components/Icon";
import Mockup from "@/components/Mockup";
import QtyStepper from "@/components/QtyStepper";
import Totals from "@/components/Totals";
import { rupees } from "@/lib/store";
import type { CartLine } from "@/lib/types";

export default function CartPage() {
  const { items, ready, add, setQty, remove, count, total, coupon, setCoupon } = useCart();
  const { quote, error, loading } = useQuote();
  const [code, setCode] = useState("");
  // A link such as /cart?code=LOTUS10 fills in the coupon.
  useEffect(() => {
    const given = new URLSearchParams(window.location.search).get("code");
    if (ready && given) setCoupon(given.trim().slice(0, 40));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyCoupon = (e: FormEvent) => { e.preventDefault(); setCoupon(code.trim()); setCode(""); };
  const [removed, setRemoved] = useState<CartLine | null>(null);
  if (!ready) return <div className="skeleton hero-wait" role="status" aria-label="Loading your cart" />;

  const undo = removed && (
    <p className="undo" role="status">
      {removed.title} ({removed.productType}) removed.
      <button type="button" className="link" onClick={() => { add(removed); setRemoved(null); }}>Undo</button>
    </p>
  );
  if (items.length === 0) {
    return (
      <>
        {undo}
        <section className="empty">
          <Icon name="cart" size={140} />
          <h1>Your cart is empty</h1>
          <Link href="/?all=1#shop" className="btn">Start shopping</Link>
        </section>
      </>
    );
  }

  const lineOf = (i: CartLine) => quote?.lines.find((l) => l.listingId === i.listingId && l.skuId === i.skuId);
  const pageOf = (i: CartLine) => (i.own ? "/customize?design=own" : `/product/${i.listingId}`);
  const gone = items.some((i) => lineOf(i)?.error);
  const toFree = quote?.totals && quote.freeShippingFrom ? quote.freeShippingFrom - (quote.totals.subtotal - quote.totals.discount) : 0;

  return (
    <div className="cart">
      <h1>Your <em>cart</em></h1>
      {undo}
      <div className="cart-cols">
        <div>
          {items.map((i) => (
            <div key={lineId(i)} className="line">
              <Link href={pageOf(i)} tabIndex={-1} aria-hidden="true"><Mockup className="line-thumb" baseImage={i.photo} printBox={i.printBox} art={i.image} spot={i.spot} alt="" /></Link>
              <div className="line-info">
                <Link href={pageOf(i)} className="card-title">{i.title}</Link>
                <div className="muted small">{[i.productType, i.style?.replace(/\s/g, "") === i.size ? null : i.style, i.colour, i.size].filter(Boolean).join(" · ")}</div>
                <button type="button" className="link small" aria-label={`Remove ${i.title}, ${i.productType}`} onClick={() => { remove(i); setRemoved(i); }}>Remove</button>
              </div>
              <QtyStepper value={i.qty} onChange={(qty) => setQty(i, qty)} label={`Quantity of ${i.title}, ${i.productType}`} />
              <div className="line-price">{rupees((lineOf(i)?.price ?? i.price) * i.qty)}</div>
              {lineOf(i)?.error && <p className="line-note small error" role="alert">{lineOf(i)?.error}</p>}
            </div>
          ))}
          <Link href="/?all=1#shop" className="link keep">Keep shopping</Link>
        </div>
        <aside className="summary" aria-label="Order summary">
          <h2>Summary</h2>
          {toFree > 0 && quote?.freeShippingFrom && (
            <div className="free-ship">
              <p className="small">Add {rupees(toFree)} more for <strong>free shipping</strong></p>
              <progress max={quote.freeShippingFrom} value={quote.freeShippingFrom - toFree} aria-label="Progress to free shipping" />
            </div>
          )}
          {coupon ? (
            <p className="coupon-on small">
              <span>Coupon <strong>{coupon.toUpperCase()}</strong>{quote?.couponError ? <span className="error" role="alert">: {quote.couponError}</span> : quote?.coupon ? " applied" : ""}</span>
              <button type="button" className="link small" onClick={() => setCoupon("")}>Remove</button>
            </p>
          ) : (
            <form className="coupon" onSubmit={applyCoupon}>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Coupon code" aria-label="Coupon code" name="coupon" autoComplete="off" spellCheck={false} maxLength={40} />
              <button className="btn btn-quiet" disabled={!code.trim()}>Apply</button>
            </form>
          )}
          <div aria-live="polite" aria-busy={loading}>
            {quote?.totals ? <Totals totals={quote.totals} /> : <dl className="totals"><div><dt>Subtotal ({count} {count === 1 ? "item" : "items"})</dt><dd>{rupees(total)}</dd></div></dl>}
          </div>
          {error && <p className="small error" role="alert">{error}</p>}
          <p className="muted small">Includes all taxes.</p>
          {gone ? <button className="btn" disabled>Remove the unavailable item first</button> : <Link href="/checkout" className="btn">Go to checkout</Link>}
        </aside>
      </div>
    </div>
  );
}
