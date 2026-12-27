"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import PageTop from "@/components/PageTop";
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
  if (!products) return <div className="grid" role="status" aria-label="Loading your wishlist"><div className="skeleton" /><div className="skeleton" /></div>;
  const saved = ids.flatMap((id) => products.find((p) => p.listingId === id) || []);
  if (!ids.length) return <section className="empty"><Icon name="wishlist-heart" size={140} /><h1>Your wishlist is empty</h1><p className="muted">Tap the heart on a product to keep it here.</p><Link href="/?all=1#shop" className="btn">Find something you love</Link></section>;

  return (
    <>
      <PageTop title="Your wishlist"><span className="page-count">{ids.length} {ids.length === 1 ? "piece" : "pieces"} saved</span></PageTop>
      {saved.length < ids.length && <p className="muted small">Some saved products aren&apos;t on sale right now.</p>}
      <div className="grid">{saved.map((p) => <ProductCard key={p.listingId} product={p} />)}</div>
    </>
  );
}
