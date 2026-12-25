"use client";
import Link from "next/link";
import { useCart } from "@/components/CartProvider";
import { rupees } from "@/lib/store";

export default function CartPage() {
  const { items, ready, setQty, remove, total } = useCart();
  if (!ready) return <p className="notice">Loading…</p>;
  if (items.length === 0) return <p className="notice">Your cart is empty. <Link href="/">Start shopping</Link></p>;

  return (
    <div className="cart">
      <h1>Your cart</h1>
      {items.map((i) => (
        <div key={`${i.listingId}-${i.skuId}`} className="line">
          <Link href={`/product/${i.listingId}`} className="line-thumb">{i.image && <img src={i.image} alt="" />}</Link>
          <div className="line-info">
            <Link href={`/product/${i.listingId}`} className="card-title">{i.title}</Link>
            <div className="muted small">{[i.productType, i.style, i.colour, i.size].filter(Boolean).join(" · ")}</div>
            <button className="link small" onClick={() => remove(i)}>Remove</button>
          </div>
          <input type="number" min={1} max={10} value={i.qty} onChange={(e) => setQty(i, Number(e.target.value) || 1)} className="qty" aria-label={`Quantity of ${i.title}`} />
          <div className="line-price">{rupees(i.price * i.qty)}</div>
        </div>
      ))}
      <div className="summary">
        <div>Subtotal <strong>{rupees(total)}</strong></div>
        <p className="muted small">Shipping and coupons are worked out at checkout.</p>
        <button className="btn" disabled title="Checkout is not connected yet">Checkout (coming soon)</button>
      </div>
    </div>
  );
}
