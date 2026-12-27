"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { dayShort, phoneText, stateName, statusText, stepOf } from "@/lib/orders";
import { rupees, storeApi } from "@/lib/store";
import type { AddressFields, Order, SavedAddress, Shopper } from "@/lib/types";
import { useAccount } from "./AccountProvider";
import AddressForm from "./AddressForm";
import CurrentOrder from "./CurrentOrder";
import Icon from "./Icon";
import Mockup from "./Mockup";
import ProfilePhoto from "./ProfilePhoto";
import SavedPieces from "./SavedPieces";
import SignIn from "./SignIn";
import { useWishlist } from "./WishlistProvider";

const MAX_ADDRESSES = 10;
const MAX_ORDERS = 50; // the most the shop sends
const UNDO_SECONDS = 10;
const DELIVERED = new Set(["delivered", "completed"]);
const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "None yet");

// contact: whether the shop has a contact page
export default function Account({ contact }: { contact: boolean }) {
  const { shopper, ready, setShopper } = useAccount();
  const { ids } = useWishlist();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [editing, setEditing] = useState<SavedAddress | "new" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const phone = shopper?.phone;

  useEffect(() => {
    if (!phone) return;
    setError("");
    Promise.all([storeApi<Order[]>("/orders"), storeApi<SavedAddress[]>("/addresses")]).then(([o, a]) => { setOrders(o); setAddresses(a); }).catch((e) => setError(e.message));
  }, [phone]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!ready) return <div className="skeleton hero-wait" role="status" aria-label="Loading your account" />;
  if (!shopper) {
    return (
      <section className="signin">
        <Icon name="vip-customer" size={120} />
        <h1>Welcome to <em>Shunya</em></h1>
        <p className="muted">Sign in to see your orders and saved addresses. New here? The same steps create your account.</p>
        <SignIn />
        <p className="small"><Link href="/track" className="link">Track an order without signing in</Link></p>
      </section>
    );
  }

  const removed = (text: string, run: () => void) => {
    clearTimeout(timer.current);
    setUndo({ text, run });
    timer.current = setTimeout(() => setUndo(null), UNDO_SECONDS * 1000);
  };
  const signOut = () => storeApi("/auth/logout", { method: "POST" }).then(() => { setShopper(null); setOrders(null); setAddresses(null); setEditing(null); setUndo(null); }).catch((e) => setError(e.message));
  const saveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSaved("");
    try {
      setShopper(await storeApi<Shopper>("/profile", { method: "PUT", body: { name: form.get("name"), email: form.get("email") } }));
      setSaved("Saved");
    } catch (err) { setSaved((err as Error).message); }
  };
  const saveAddress = async (fields: AddressFields) => {
    const path = editing === "new" ? "/addresses" : `/addresses/${(editing as SavedAddress).addressId}`;
    setAddresses(await storeApi<SavedAddress[]>(path, { method: editing === "new" ? "POST" : "PUT", body: fields }));
    setEditing(null);
  };
  const change = (work: Promise<SavedAddress[]>) => { setError(""); return work.then((a) => { setAddresses(a); return true; }).catch((e) => { setError(e.message); return false; }); };
  const removeAddress = async (a: SavedAddress) => {
    if (await change(storeApi(`/addresses/${a.addressId}`, { method: "DELETE" }))) removed("Address removed", () => void change(storeApi("/addresses", { method: "POST", body: a })));
  };

  const current = orders?.find((o) => stepOf(o.status) >= 0);
  const others = orders?.filter((o) => o !== current) || [];

  return (
    <div className="profile">
      <div className="profile-head">
        <ProfilePhoto photo={shopper.photo} onRemoved={removed}>
          <h1>{shopper.name ? <><small>Hello,</small> {shopper.name.split(" ")[0]}</> : "Welcome"}</h1>
          <p>{phoneText(shopper.phone)}</p>
        </ProfilePhoto>
        <nav aria-label="Your account">
          <a href="#orders"><Icon name="package-location" size={56} /><strong>Orders</strong><span>{orders ? (orders.length < MAX_ORDERS ? (orders.length ? `${orders.length} placed` : "None yet") : `Last ${MAX_ORDERS}`) : "…"}</span></a>
          <a href="#saved"><Icon name="wishlist-heart" size={56} /><strong>Saved</strong><span>{count(ids.length, "piece", "pieces")}</span></a>
          <a href="#addresses"><Icon name="map-pin" size={56} /><strong>Addresses</strong><span>{addresses ? count(addresses.length, "saved", "saved") : "…"}</span></a>
          <a href="#details"><Icon name="vip-customer" size={56} /><strong>Details</strong><span>Name, email</span></a>
        </nav>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <div id="orders">
        {!orders && !error && <div className="skeleton" role="status" aria-label="Loading orders" />}
        {orders?.length === 0 && (
          <section className="now" aria-labelledby="none-title">
            <div className="now-text">
              <h2 id="none-title">Your first order will show here</h2>
              <p>You can follow it from the printer to your door.</p>
              <Link href="/?all=1#shop" className="btn">Find something you love</Link>
            </div>
            <div className="now-picture"><img src="/home/lotus-flower.webp" alt="" /></div>
          </section>
        )}
        {current && <CurrentOrder key={current.number} order={current} />}
        {others.length > 0 && (
          <section aria-labelledby="past-title">
            <div className="section-head"><h2 id="past-title">{others.some((o) => stepOf(o.status) >= 0) ? "Other orders" : "Past orders"}</h2>{contact && <Link href="/pages/contact" className="link">Question about an order?</Link>}</div>
            <ul className="past-orders panel">
              {others.map((o) => {
                const [first] = o.items;
                const delivered = o.shipments.find((s) => s.deliveredAt)?.deliveredAt;
                const canReturn = o.items.some((i) => i.canReturn);
                return (
                  <li key={o.number}>
                    <Mockup lazy className="thumb" baseImage={first?.baseImage} printBox={first?.printBox} art={first?.image} spot={first?.spot} alt="" />
                    <div><strong>{first ? [first.title, first.variant?.productType].filter(Boolean).join(" ") : "Order"}{o.items.length > 1 && ` and ${o.items.length - 1} more`}</strong><span className="muted">{o.number}, {dayShort(o.placedAt)}</span></div>
                    <div className={DELIVERED.has(o.status) ? "ok" : ""}><strong>{statusText(o.status)}{delivered && DELIVERED.has(o.status) && ` ${dayShort(delivered)}`}</strong>{canReturn && delivered && <span className="muted">Return by {dayShort(new Date(+new Date(delivered) + o.returnDays * 86400000).toISOString())}</span>}</div>
                    <strong>{rupees(o.total)}</strong>
                    <Link href={`/account/orders/${o.number}`} className={canReturn ? "btn btn-soft" : "link"} aria-label={canReturn ? `Return or exchange, order ${o.number}` : `View order ${o.number}`}>{canReturn ? "Return or exchange" : "View order"}</Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <SavedPieces onRemoved={removed} />

      <div className="profile-cols">
        <section id="addresses" aria-labelledby="addresses-title">
          <div className="section-head"><h2 id="addresses-title">Addresses</h2>{!editing && addresses && addresses.length < MAX_ADDRESSES && <button type="button" className="btn btn-soft" onClick={() => setEditing("new")}>Add an address</button>}</div>
          {editing ? <div className="panel"><AddressForm key={editing === "new" ? "new" : editing.addressId} start={editing === "new" ? { name: shopper.name, phone: shopper.phone } : editing} submitLabel="Save address" onSubmit={saveAddress} onCancel={() => setEditing(null)} /></div> : (
            <>
              {addresses?.length === 0 && <p>Save an address once and it is ready at checkout.</p>}
              <ul className="addresses">
                {addresses?.map((a) => (
                  <li key={a.addressId} className={`panel ${a.isDefault ? "main-address" : ""}`}>
                    <strong>{a.name}</strong>
                    <p>{[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}<br />{a.city}, {stateName(a.stateCode)} {a.pincode}<br />{phoneText(a.phone)}</p>
                    {a.isDefault && <strong>Your default address</strong>}
                    <div className="form-links">
                      <button type="button" className="link" aria-label={`Edit the address for ${a.name}`} onClick={() => setEditing(a)}>Edit</button>
                      {!a.isDefault && <button type="button" className="link" aria-label={`Make the address for ${a.name} the default`} onClick={() => change(storeApi(`/addresses/${a.addressId}`, { method: "PUT", body: { ...a, isDefault: true } }))}>Make default</button>}
                      <button type="button" className="link" aria-label={`Remove the address for ${a.name}`} onClick={() => removeAddress(a)}>Remove</button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section id="details" aria-labelledby="details-title">
          <div className="section-head"><h2 id="details-title">Your details</h2></div>
          <form className="form panel" onSubmit={saveProfile}>
            <label>Name<input name="name" defaultValue={shopper.name} autoComplete="name" maxLength={150} /></label>
            <label>Email<input name="email" type="email" defaultValue={shopper.email} autoComplete="email" spellCheck={false} maxLength={150} /></label>
            <label>Mobile number<input value={phoneText(shopper.phone)} disabled aria-describedby="phone-note" /></label>
            <p id="phone-note" className="small muted">You sign in with this number, so it can&apos;t be changed here.</p>
            <div className="form-links"><button className="btn">Save details</button><span className="small" role="status">{saved}</span><button type="button" className="link" onClick={signOut}>Sign out</button></div>
          </form>
        </section>
      </div>

      {contact && (
        <section className="help">
          <img src="/home/support.webp" alt="" width={48} height={48} />
          <div><h2>Something not right?</h2><p>Tell us your order number and we will sort it out.</p></div>
          <Link href="/pages/contact" className="btn btn-soft">Contact us</Link>
        </section>
      )}
      <div className="undo-note" role="status">{undo && <p><span>{undo.text}</span><button type="button" className="link" onClick={() => { undo.run(); setUndo(null); }}>Undo</button></p>}</div>
    </div>
  );
}
