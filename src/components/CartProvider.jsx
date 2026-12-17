"use client";
// Cart kept in localStorage. One line per SKU.
import { createContext, useContext, useEffect, useState } from "react";

const CartContext = createContext(null);
const KEY = "pod-cart-v1";

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setItems(JSON.parse(localStorage.getItem(KEY)) || []);
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify(items));
  }, [items, ready]);

  const add = (line) =>
    setItems((cur) => {
      const found = cur.find((i) => i.skuId === line.skuId);
      if (found) return cur.map((i) => (i.skuId === line.skuId ? { ...i, qty: Math.min(10, i.qty + line.qty) } : i));
      return [...cur, line];
    });
  const setQty = (skuId, qty) => setItems((cur) => cur.map((i) => (i.skuId === skuId ? { ...i, qty: Math.max(1, Math.min(10, qty)) } : i)));
  const remove = (skuId) => setItems((cur) => cur.filter((i) => i.skuId !== skuId));

  const count = items.reduce((n, i) => n + i.qty, 0);
  const total = items.reduce((n, i) => n + i.qty * i.price, 0);

  return <CartContext.Provider value={{ items, ready, add, setQty, remove, count, total }}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
