"use client";
// Wishlist kept in localStorage: product (listing) ids, newest first.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { listSender } from "@/lib/track";

interface Wishlist {
  ids: number[];
  /** false until the saved wishlist has been read */
  ready: boolean;
  has: (listingId: number) => boolean;
  toggle: (listingId: number) => void;
}

const WishlistContext = createContext<Wishlist | null>(null);
const KEY = "pod-wishlist-v1";
const MAX = 200;
const sendWishlist = listSender("/wishlist");

export function WishlistProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<number[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
      if (Array.isArray(saved)) setIds(saved.filter((id) => Number.isInteger(id)));
    } catch {}
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch {}
    sendWishlist({ listingIds: ids });
  }, [ids, ready]);

  const has = (listingId: number) => ids.includes(listingId);
  const toggle = (listingId: number) => setIds((cur) => (cur.includes(listingId) ? cur.filter((id) => id !== listingId) : [listingId, ...cur].slice(0, MAX)));

  return <WishlistContext.Provider value={{ ids, ready, has, toggle }}>{children}</WishlistContext.Provider>;
}

export const useWishlist = () => {
  const wishlist = useContext(WishlistContext);
  if (!wishlist) throw new Error("useWishlist must be used inside <WishlistProvider>");
  return wishlist;
};
