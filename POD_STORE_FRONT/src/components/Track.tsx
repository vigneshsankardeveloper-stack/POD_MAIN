"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { day, statusText } from "@/lib/orders";
import { storeApi } from "@/lib/store";
import type { TrackedOrder } from "@/lib/types";
import Icon from "./Icon";
import OrderSteps from "./OrderSteps";
import Parcels from "./Parcels";

export default function Track({ number }: { number: string }) {
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const find = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    setOrder(null);
    try { setOrder(await storeApi<TrackedOrder>("/track", { method: "POST", body: { number: form.get("number"), phone: form.get("phone") } })); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="signin">
      <Icon name="package-location" size={120} />
      <h1>Track your <em>order</em></h1>
      <p className="muted">The number starts with AS and is on your order page.</p>
      <form className="form" onSubmit={find}>
        <label>Order number<input name="number" defaultValue={number} placeholder="AS-2026-000123" required maxLength={30} autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
        <label>Mobile number used for the order<input name="phone" type="tel" autoComplete="tel-national" required /></label>
        {error && <p className="small error" role="alert">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? "Looking…" : "Find order"}</button>
      </form>
      {order && (
        <div className="tracked" role="status">
          <h2>{statusText(order.status)}</h2>
          <p className="muted">{order.number}, placed on {day(order.placedAt)}{order.city && `, going to ${order.city}`}</p>
          <OrderSteps order={order} />
          <ul>{order.items.map((i, n) => <li key={n}>{i.title}{i.productType && `, ${i.productType}`}: {statusText(i.status)}</li>)}</ul>
          {order.shipments.length ? <Parcels parcels={order.shipments} /> : <p className="small">Delivery details appear here once it ships.</p>}
          <Link href={`/account/orders/${order.number}`} className="link">Sign in for full details</Link>
        </div>
      )}
    </section>
  );
}
