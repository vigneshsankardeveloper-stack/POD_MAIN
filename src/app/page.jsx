"use client";
// Shop: product grid with category filter and search.
import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORIES, rupees, storeApi } from "@/lib/store";
import Mockup from "@/components/Mockup";
import HeroBanners from "@/components/HeroBanners";

export default function ShopPage() {
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [products, setProducts] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (q.trim()) params.set("q", q.trim());
    const t = setTimeout(() => {
      setError("");
      storeApi(`/products?${params}`).then(setProducts).catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [category, q]);

  return (
    <>
      <HeroBanners />

      <div className="toolbar">
        <div className="chips" role="tablist">
          {CATEGORIES.map((c) => (
            <button key={c.value} role="tab" aria-selected={category === c.value} className={`chip ${category === c.value ? "on" : ""}`} onClick={() => setCategory(c.value)}>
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
        {products?.map((p) => (
          <Link key={p.id} href={`/product/${p.id}`} className="card">
            <Mockup className="thumb" rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt={p.title} />
            <div className="card-body">
              <div className="muted small">{p.productType.name}</div>
              <div className="card-title">{p.title}</div>
              <div className="price">
                {p.price != null && <>From {rupees(p.price)}</>}
                {p.showMrp && <s className="muted">{rupees(p.mrp)}</s>}
              </div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}
