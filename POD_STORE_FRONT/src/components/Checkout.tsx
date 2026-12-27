"use client";
// Phone, address, payment: one page, one step open at a time. The shop prices the order again when it is placed.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { stateName } from "@/lib/orders";
import { placeOf } from "@/lib/place";
import { rupees, storeApi } from "@/lib/store";
import type { AddressFields, SavedAddress } from "@/lib/types";
import { useAccount } from "./AccountProvider";
import AddressForm from "./AddressForm";
import { lineId, useCart, useQuote } from "./CartProvider";
import Icon from "./Icon";
import Mockup from "./Mockup";
import SignIn from "./SignIn";
import Totals from "./Totals";

const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

export default function Checkout() {
  const router = useRouter();
  const { items, ready, coupon, clear } = useCart();
  const { shopper, ready: known, setShopper } = useAccount();
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const key = useRef(""); // the same for every try of one order, so pressing twice cannot order twice
  const placed = useRef(false);

  const address = addresses?.find((a) => a.addressId === picked) || null;
  const { quote, error: quoteError, loading } = useQuote(address, shopper?.phone);

  useEffect(() => {
    if (!shopper) return setAddresses(null);
    setEmail(shopper.email);
    storeApi<SavedAddress[]>("/addresses").then((rows) => { setAddresses(rows); setPicked(rows[0]?.addressId ?? null); }).catch((e) => setError(e.message));
  }, [shopper]);
  const cart = JSON.stringify([items, coupon, picked]);
  useEffect(() => { key.current = newKey(); }, [cart]);

  if (!ready || !known || placed.current) return <div className="skeleton hero-wait" role="status" aria-label="Loading checkout" />;
  if (!items.length) return <section className="empty"><Icon name="cart" size={140} /><h1>Your cart is empty</h1><Link href="/?all=1#shop" className="btn">Start shopping</Link></section>;

  const saveAddress = async (fields: AddressFields) => {
    const had = new Set(addresses?.map((a) => a.addressId));
    const rows = await storeApi<SavedAddress[]>("/addresses", { method: "POST", body: fields });
    setAddresses(rows);
    setPicked(rows.find((a) => !had.has(a.addressId))?.addressId ?? rows[0].addressId);
    setAdding(false);
  };
  const gone = quote?.lines.some((l) => l.error);
  const cod = quote?.cod;
  const canPlace = Boolean(address && quote?.totals && cod?.allowed && !gone && !quote.couponError && !loading);

  const place = async () => {
    if (!address || placing) return;
    setPlacing(true);
    setError("");
    try {
      const { addressId, isDefault, ...fields } = address;
      const { number } = await storeApi<{ number: string }>("/orders", {
        method: "POST",
        body: { lines: items.map(({ listingId, skuId, qty, own, spot }) => ({ listingId, skuId, qty, own, place: placeOf(spot) })), address: fields, couponCode: coupon || null, email: email.trim() || null, paymentMethod: "cod", idempotencyKey: key.current },
      });
      placed.current = true;
      router.replace(`/account/orders/${number}?placed=1`);
      clear();
    } catch (e) {
      if ((e as { status?: number }).status === 401) setShopper(null);
      setError((e as Error).message);
      setPlacing(false);
    }
  };

  return (
    <div className="cart checkout">
      <h1>Checkout</h1>
      <div className="cart-cols">
        <div>
          <section className="step">
            <h2>Your phone</h2>
            {shopper ? <p>{shopper.phone} <button type="button" className="link small" onClick={() => storeApi("/auth/logout", { method: "POST" }).then(() => setShopper(null)).catch((e) => setError(e.message))}>Use another number</button></p>
              : <><p className="muted">We send a code to confirm it is you. Order updates go to this number.</p><SignIn /></>}
          </section>

          <section className="step">
            <h2>Delivery address</h2>
            {shopper && addresses && (
              <>
                {addresses.length > 0 && !adding && (
                  <div className="choices" role="radiogroup" aria-label="Delivery address">
                    {addresses.map((a) => (
                      <label key={a.addressId} className={`choice ${picked === a.addressId ? "on" : ""}`}>
                        <input type="radio" name="address" checked={picked === a.addressId} onChange={() => setPicked(a.addressId)} />
                        <span><strong>{a.name}</strong><br />{[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}<br />{a.city}, {stateName(a.stateCode)} {a.pincode}<br />{a.phone}</span>
                      </label>
                    ))}
                    {addresses.length < 10 && <button type="button" className="link" onClick={() => setAdding(true)}>Add a new address</button>}
                  </div>
                )}
                {(adding || !addresses.length) && <AddressForm start={{ name: shopper.name, phone: shopper.phone }} submitLabel="Deliver here" onSubmit={saveAddress} onCancel={addresses.length ? () => setAdding(false) : undefined} />}
              </>
            )}
          </section>

          <section className="step">
            <h2>Payment</h2>
            {address && !adding && cod && (
              <>
                {cod.allowed ? (
                  <div className="choice on"><Icon name="delivery-truck" size={48} /><span><strong>Cash on delivery</strong><br />Pay when it reaches you.{cod.fee > 0 && ` A fee of ${rupees(cod.fee)} applies.`}</span></div>
                ) : <p className="error" role="alert">{cod.message}</p>}
                {!quote?.online && <p className="small muted">UPI and card payments are coming soon.</p>}
                <form className="form" onSubmit={(e) => { e.preventDefault(); void place(); }}>
                  <label>Email for your invoice (optional)<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" spellCheck={false} maxLength={150} /></label>
                  {error && <p className="small error" role="alert">{error}</p>}
                  <button className="btn" disabled={!canPlace || placing}>{placing ? "Placing your order…" : quote?.totals && cod.allowed ? `Place order for ${rupees(quote.totals.grandTotal + cod.fee)}` : "Place order"}</button>
                </form>
              </>
            )}
            {error && !(address && cod) && <p className="small error" role="alert">{error}</p>}
          </section>
        </div>

        <aside className="summary" aria-label="Your order">
          <h2>Your order</h2>
          <ul className="mini-lines">
            {items.map((i) => {
              const line = quote?.lines.find((l) => l.listingId === i.listingId && l.skuId === i.skuId);
              return <li key={lineId(i)}><Mockup className="line-thumb" baseImage={i.photo} printBox={i.printBox} art={i.image} spot={i.spot} alt="" /><span>{i.title}, {i.productType} × {i.qty}<br /><span className="muted small">{[i.colour, i.size].filter(Boolean).join(", ")}</span>{line?.error && <span className="small error"><br />{line.error}</span>}</span><span>{rupees((line?.price ?? i.price) * i.qty)}</span></li>;
            })}
          </ul>
          {quote?.totals && <Totals totals={quote.totals} cod={address && cod?.allowed ? cod.fee : 0} />}
          {quote?.couponError && <p className="small error" role="alert">Coupon {coupon.toUpperCase()}: {quote.couponError}. Remove it in your cart to continue.</p>}
          {quoteError && <p className="small error" role="alert">{quoteError}</p>}
          <Link href="/cart" className="link">Change cart</Link>
        </aside>
      </div>
    </div>
  );
}
