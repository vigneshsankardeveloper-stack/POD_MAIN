"use client";
// Shop: product grid with category filter and search.
import { useEffect, useState } from "react";
import { CATEGORIES, storeApi } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import ProductCard from "@/components/ProductCard";
import { track } from "@/lib/track";
import HeroBanners from "@/components/HeroBanners";

export default function ShopPage() {
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (q.trim()) params.set("q", q.trim());
    const t = setTimeout(() => {
      setError("");
      storeApi<ProductSummary[]>(`/products?${params}`).then(setProducts).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [category, q]);

  // Store tracking: a search counts once typing stops.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    const t = setTimeout(() => track({ action: "search", q: text }), 1200);
    return () => clearTimeout(t);
  }, [q]);
  const pickCategory = (value: string) => {
    if (value === category) return;
    setCategory(value);
    track({ action: "filter", category: value || "all" });
  };

  return (
    <>
      <HeroBanners />

      <div className="toolbar">
        <div className="chips" role="tablist">
          {CATEGORIES.map((c) => (
            <button key={c.value} role="tab" aria-selected={category === c.value} className={`chip ${category === c.value ? "on" : ""}`} onClick={() => pickCategory(c.value)}>
              {c.label}
            </button>
          ))}
        </div>
        <input className="search" type="search" placeholder="Search designs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search designs" />
      </div>

      {error && <p className="notice error">{error}</p>}
      {!error && products === null && <p className="notice">Loading…</p>}
      {!error && products?.length === 0 && <p className="notice">No products here yet. Check back soon.</p>}

      <div className="grid">
        {products?.map((p) => <ProductCard key={p.listingId} product={p} />)}
      </div>
    </>
  );
}
