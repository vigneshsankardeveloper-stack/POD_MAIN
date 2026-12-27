"use client";
// Cart kept in localStorage. One line per product, SKU and position of an own picture: a SKU is a blank (e.g. Black, M) that many designs share.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { storeApi } from "@/lib/store";
import { placeOf, samePlace } from "@/lib/place";
import { listSender } from "@/lib/track";
import type { CartLine, Quote } from "@/lib/types";

type LineKey = Pick<CartLine, "listingId" | "skuId" | "spot">;
const same = (a: LineKey, b: LineKey) => a.listingId === b.listingId && a.skuId === b.skuId && samePlace(a.spot, b.spot);
/** Tells cart lines apart in a list. */
export const lineId = (i: LineKey) => [i.listingId, i.skuId, i.spot?.x, i.spot?.y, i.spot?.scale].join("-");

interface Cart {
  items: CartLine[];
  /** false until the saved cart has been read */
  ready: boolean;
  add: (line: CartLine) => void;
  setQty: (line: LineKey, qty: number) => void;
  remove: (line: LineKey) => void;
  count: number;
  /** paise */
  total: number;
  /** coupon code the shopper entered; "" for none */
  coupon: string;
  setCoupon: (code: string) => void;
  /** empties the cart after an order */
  clear: () => void;
}

const CartContext = createContext<Cart | null>(null);
const KEY = "pod-cart-v1";
const COUPON_KEY = "pod-coupon-v1";
const sendCart = listSender("/cart");

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  const [coupon, setCouponCode] = useState("");

  useEffect(() => {
    try {
      setItems(JSON.parse(localStorage.getItem(KEY) || "[]") || []);
      setCouponCode(localStorage.getItem(COUPON_KEY) || "");
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(KEY, JSON.stringify(items));
    sendCart({ items: items.map(({ skuId, listingId, qty }) => ({ skuId, listingId, qty })) });
  }, [items, ready]);

  const add = (line: CartLine) =>
    setItems((cur) => {
      const found = cur.find((i) => same(i, line));
      if (found) return cur.map((i) => (same(i, line) ? { ...i, qty: Math.min(10, i.qty + line.qty) } : i));
      return [...cur, line];
    });
  const setQty = (line: LineKey, qty: number) => setItems((cur) => cur.map((i) => (same(i, line) ? { ...i, qty: Math.max(1, Math.min(10, qty)) } : i)));
  const remove = (line: LineKey) => setItems((cur) => cur.filter((i) => !same(i, line)));

  const setCoupon = (code: string) => {
    setCouponCode(code);
    try { localStorage.setItem(COUPON_KEY, code); } catch {}
  };
  const clear = () => { setItems([]); setCoupon(""); };

  const count = items.reduce((n, i) => n + i.qty, 0);
  const total = items.reduce((n, i) => n + i.qty * i.price, 0);

  return <CartContext.Provider value={{ items, ready, add, setQty, remove, count, total, coupon, setCoupon, clear }}>{children}</CartContext.Provider>;
}

export const useCart = () => {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("useCart must be used inside <CartProvider>");
  return cart;
};

/** The cart priced by the shop: current prices, coupon, shipping and whether cash on delivery is possible. Asks again when anything changes. */
export const useQuote = (place?: { pincode: string; stateCode: string } | null, shopper?: string) => {
  const { items, ready, coupon } = useCart();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const body = JSON.stringify({ lines: items.map(({ listingId, skuId, qty, own, spot }) => ({ listingId, skuId, qty, own, place: placeOf(spot) })), couponCode: coupon, pincode: place?.pincode, stateCode: place?.stateCode });
  useEffect(() => {
    if (!ready || !items.length) return;
    let stale = false;
    setLoading(true);
    const t = setTimeout(() => {
      storeApi<Quote>("/quote", { method: "POST", body: JSON.parse(body) })
        .then((q) => { if (!stale) { setQuote(q); setError(""); } })
        .catch((e) => !stale && setError(e.message))
        .finally(() => !stale && setLoading(false));
    }, 200);
    return () => { stale = true; clearTimeout(t); };
  }, [body, ready, shopper]); // eslint-disable-line react-hooks/exhaustive-deps
  return { quote, error, loading };
};
