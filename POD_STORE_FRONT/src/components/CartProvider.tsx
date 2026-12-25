"use client";
// Cart kept in localStorage. One line per product and SKU: a SKU is a blank (e.g. Black, M) that many designs share.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { listSender } from "@/lib/track";
import type { CartLine } from "@/lib/types";

type LineKey = Pick<CartLine, "listingId" | "skuId">;
const same = (a: LineKey, b: LineKey) => a.listingId === b.listingId && a.skuId === b.skuId;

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
}

const CartContext = createContext<Cart | null>(null);
const KEY = "pod-cart-v1";
const sendCart = listSender("/cart");

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setItems(JSON.parse(localStorage.getItem(KEY) || "[]") || []);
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

  const count = items.reduce((n, i) => n + i.qty, 0);
  const total = items.reduce((n, i) => n + i.qty * i.price, 0);

  return <CartContext.Provider value={{ items, ready, add, setQty, remove, count, total }}>{children}</CartContext.Provider>;
}

export const useCart = () => {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("useCart must be used inside <CartProvider>");
  return cart;
};
