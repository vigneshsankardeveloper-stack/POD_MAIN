"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import ProductCard from "@/components/ProductCard";
import { useWishlist } from "@/components/WishlistProvider";
import { storeApi } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";

export default function WishlistPage() {
  const { ids, ready } = useWishlist();
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [error, setError] = useState("");

  // Loaded once: taking a product off only hides it.
  useEffect(() => {
    if (!ready) return;
    if (!ids.length) return setProducts([]);
    storeApi<ProductSummary[]>(`/products?ids=${ids.join(",")}`).then(setProducts).catch((e) => setError(e.message));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <p className="notice error">{error}</p>;
  if (!products) return <p className="notice">Loading…</p>;
  const saved = ids.flatMap((id) => products.find((p) => p.listingId === id) || []);
  if (!ids.length) return <p className="notice">Your wishlist is empty. <Link href="/">Find something you love</Link></p>;

  return (
    <>
      <h1>Your wishlist</h1>
      {saved.length < ids.length && <p className="muted small">Some saved products aren&apos;t on sale right now.</p>}
      <div className="grid">{saved.map((p) => <ProductCard key={p.listingId} product={p} />)}</div>
    </>
  );
}
