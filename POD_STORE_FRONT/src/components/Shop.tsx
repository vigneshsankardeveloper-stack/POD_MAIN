"use client";
// Shop: hero, the home sections set in the admin (or product types when there are none), and the product grid. Category, type, sort and search live in the address,
// so header links, the back button and shared links all work.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { arrange, bySize, CATEGORIES, SORTS, storeApi } from "@/lib/store";
import type { Banner, Faq, HomeSection, Product, ProductSummary, Site } from "@/lib/types";
import Icon from "@/components/Icon";
import ProductCard from "@/components/ProductCard";
import SmartLink from "@/components/SmartLink";
import Offer from "@/components/Offer";
import HomeStory from "@/components/HomeStory";
import HomeHelp from "@/components/HomeHelp";
import TypeTiles from "@/components/TypeTiles";
import Places from "@/components/Places";
import DesignViewer from "@/components/DesignViewer";
import { track } from "@/lib/track";
import HeroBanners from "@/components/HeroBanners";

interface ShopProps { sections: HomeSection[]; faqs: Faq[]; site: Site; banners: Banner[]; /** the most popular design on each of its products */ viewer: Product[]; /** every product, already loaded; null when the browser has to ask */ products: ProductSummary[] | null }

function ShopView({ sections, faqs, site, banners, viewer, products: loaded }: ShopProps) {
  const router = useRouter();
  const params = useSearchParams();
  const category = params.get("category") || "";
  const type = params.get("type") || "";
  const sort = params.get("sort") || "";
  const urlQ = params.get("q") || "";
  const colour = params.get("colour") || "";
  const size = params.get("size") || "";
  const tag = params.get("tag") || "";
  const max = params.get("max") || "";
  const [q, setQ] = useState(urlQ);
  const sentQ = useRef(urlQ); // the search this page last put in the address, so its own update never overwrites typing
  const [products, setProducts] = useState<ProductSummary[] | null>(loaded);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const go = (changes: Record<string, string>) => {
    const next = new URLSearchParams(window.location.search);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    router.replace(next.size ? `/?${next}` : "/", { scroll: false });
  };

  useEffect(() => {
    if (urlQ === sentQ.current) return;
    sentQ.current = urlQ;
    setQ(urlQ);
  }, [urlQ]);
  useEffect(() => {
    const text = q.trim();
    if (text === sentQ.current) return;
    const t = setTimeout(() => { sentQ.current = text; go({ q: text }); }, 250);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  // shortcut: filters and sorts the one list the API sends (200 products at most); page on the server past that.
  useEffect(() => {
    let stale = false;
    setError("");
    storeApi<ProductSummary[]>(`/products?${new URLSearchParams(urlQ ? { q: urlQ } : {})}`)
      .then((rows) => !stale && setProducts(rows))
      .catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [urlQ, attempt]);

  // Store tracking: a search counts once typing stops.
  useEffect(() => {
    if (urlQ.length < 2) return;
    const t = setTimeout(() => track({ action: "search", q: urlQ }), 950);
    return () => clearTimeout(t);
  }, [urlQ]);
  const firstCategory = useRef(true);
  useEffect(() => {
    if (firstCategory.current && !category) { firstCategory.current = false; return; }
    firstCategory.current = false;
    track({ action: "filter", category: category || "all" });
  }, [category]);

  const types = [...new Map((products || []).filter((p) => !category || p.productType.category === category).map((p) => [p.productType.slug, p])).values()];
  const shown = arrange(products || [], { category, type, sort, colour, size, tag, max });
  const filtered = Boolean(category || type || urlQ || colour || size || tag || max);
  // Choices come from the products in view, so none of them leads to an empty page on its own.
  const inView = arrange(products || [], { category, type });
  const unique = (values: string[]) => [...new Set(values)];
  const colours = unique(inView.flatMap((p) => p.colours.map((c) => c.name))).sort();
  const sizes = unique(inView.flatMap((p) => p.sizes)).sort(bySize);
  const tags = [...new Map(inView.flatMap((p) => p.tags).map((t) => [t.slug, t.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const prices = inView.flatMap((p) => (p.price == null ? [] : p.price / 100));
  const steps = [200, 500, 1000, 2000, 5000].filter((n) => prices.some((x) => x <= n) && prices.some((x) => x > n));
  // With a handful of products, one list is enough: no separate popular row and nothing to filter.
  const few = !filtered && (products || []).length <= 5;
  const [banner, setBanner] = useState<Banner | null>(null);
  useEffect(() => { if (category) storeApi<Banner[]>("/banners?placement=category").then((rows) => setBanner(rows[0] || null)).catch(() => {}); }, [category]);
  const heading = urlQ ? `Results for “${urlQ}”` : types.find((p) => p.productType.slug === type)?.productType.name || CATEGORIES.find((c) => c.value && c.value === category)?.label || tags.find(([slug]) => slug === tag)?.[1] || (few ? "Popular pieces" : "All pieces");

  // The tiles, the artist and the collections have a fixed place on the page; the admin (Content > Home Sections) sets their words. Product rows come above the shop.
  const block = (type: HomeSection["type"]) => sections.find((s) => s.type === type);
  const [tiles, artist] = [block("categories"), block("meet_artist")];

  // One row of products from the admin. A row with nothing to show is left out.
  const productRow = (s: HomeSection) => {
    const all = products || [];
    const rows = (s.type === "new_drops" ? arrange(all, { sort: "new" }) : s.listingIds ? all.filter((p) => s.listingIds?.includes(p.listingId)) : all).slice(0, s.limit);
    return rows.length ? (
      <section key={s.homeSectionId} className="section">
        <h2>{s.title}</h2>
        <div className="grid spaced">{rows.map((p) => <ProductCard key={p.listingId} product={p} />)}</div>
      </section>
    ) : null;
  };

  return (
    <>
      {!filtered && <HeroBanners rows={banners} />}
      {!filtered && <TypeTiles products={products || []} title={tiles?.title || "Choose what it goes on"} />}
      {!filtered && <HomeStory title={artist?.title} text={artist?.text} link={artist?.link} />}
      {!filtered && sections.filter((s) => s.type === "new_drops" || s.type === "featured").map(productRow)}
      {!filtered && !few && products && (
        <section className="section">
          <div className="section-head"><h2>Popular pieces</h2><a href="#shop" className="link">View all</a></div>
          <div className="grid five">{products.slice(0, 5).map((p) => <ProductCard key={p.listingId} product={p} />)}</div>
        </section>
      )}

      <section id="shop" className="section" aria-labelledby="shop-title">
        {category && banner && <SmartLink href={banner.link}><img className="collection-banner" src={banner.desktop || banner.mobile || undefined} alt={banner.title} onError={() => setBanner(null)} /></SmartLink>}
        <div className="section-head">
          {filtered ? <h1 id="shop-title">{heading}</h1> : <h2 id="shop-title">{heading}</h2>}
          {products && !error && <p className="muted" aria-live="polite">{shown.length} {shown.length === 1 ? "product" : "products"}{!filtered && ". Prices include all taxes"}</p>}
        </div>

        {!few && <div className="toolbar">
          <div className="chips" role="group" aria-label="Category">
            {CATEGORIES.map((c) => (
              <button key={c.value} type="button" aria-pressed={category === c.value} className={`chip ${category === c.value ? "on" : ""}`} onClick={() => go({ category: c.value, type: "", colour: "", size: "", tag: "", max: "" })}>
                <Icon name={c.icon} size={32} />{c.label}
              </button>
            ))}
          </div>
          <div className="toolbar-end">
            <input className="search" type="search" placeholder="Search designs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search designs" />
            {types.length > 1 && (
              <select className="select" aria-label="Product type" value={type} onChange={(e) => go({ type: e.target.value })}>
                <option value="">All types</option>
                {types.map((p) => <option key={p.productType.slug} value={p.productType.slug}>{p.productType.name}</option>)}
              </select>
            )}
            <select className="select" aria-label="Sort by" value={sort} onChange={(e) => go({ sort: e.target.value })}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>}
        {!few && (colours.length > 1 || sizes.length > 1 || steps.length > 0 || tags.length > 1) && (
          <div className="filters" role="group" aria-label="Filters">
            {colours.length > 1 && <select className="select" aria-label="Colour" value={colour} onChange={(e) => go({ colour: e.target.value })}><option value="">Any colour</option>{colours.map((c) => <option key={c}>{c}</option>)}</select>}
            {sizes.length > 1 && <select className="select" aria-label="Size" value={size} onChange={(e) => go({ size: e.target.value })}><option value="">Any size</option>{sizes.map((s) => <option key={s}>{s}</option>)}</select>}
            {steps.length > 0 && <select className="select" aria-label="Price" value={max} onChange={(e) => go({ max: e.target.value })}><option value="">Any price</option>{steps.map((n) => <option key={n} value={n}>Up to ₹{n}</option>)}</select>}
            {tags.length > 1 && <select className="select" aria-label="Theme" value={tag} onChange={(e) => go({ tag: e.target.value })}><option value="">Any theme</option>{tags.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}</select>}
            {(colour || size || tag || max) && <button type="button" className="link" onClick={() => go({ colour: "", size: "", tag: "", max: "" })}>Clear filters</button>}
          </div>
        )}

        {error && (
          <div className="empty" role="alert">
            <p>{error}</p>
            <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
        )}
        {!error && !products && (
          <div className="grid" role="status" aria-label="Loading products">
            {Array.from({ length: 4 }, (_, i) => <div key={i} className="skeleton" />)}
          </div>
        )}
        {!error && products && shown.length === 0 && (
          <div className="empty">
            <Icon name="search" size={120} />
            <h2>{filtered ? "Nothing matches that" : "No products here yet"}</h2>
            <p className="muted">{filtered ? "Try another word or category." : "New pieces are on the way."}</p>
            {filtered && <button type="button" className="btn" onClick={() => go({ category: "", type: "", q: "", colour: "", size: "", tag: "", max: "" })}>Show everything</button>}
          </div>
        )}
        {!error && shown.length > 0 && <div className="grid">{shown.map((p) => <ProductCard key={p.listingId} product={p} />)}</div>}
      </section>

      {!filtered && (
        <section id="how" className="how" aria-labelledby="how-title">
          <div className="wrap">
            <h2 id="how-title">Nothing is printed until you order it</h2>
            <div className="steps">
              <svg className="path-wide" viewBox="0 0 1320 170" preserveAspectRatio="none" aria-hidden="true"><path d="M10 120C90 120 90 78 165 78S390 118 495 118S720 78 825 78S1050 118 1155 118S1270 60 1310 60" /></svg>
              <svg className="path-tall" viewBox="0 0 100 400" preserveAspectRatio="none" aria-hidden="true"><path d="M19 48C19 106 81 92 81 150S19 192 19 250S81 292 81 352" /></svg>
              <ol>
                <li><span><Icon name="art-palette" size={120} /></span><strong>You choose</strong><p>A design, a colour and your size</p></li>
                <li><span><Icon name="printer" size={120} /></span><strong>We print it</strong><p>Made for your order, not taken off a shelf</p></li>
                <li><span><Icon name="quality-badge" size={120} /></span><strong>We check it</strong><p>Every print is looked over before it is packed</p></li>
                <li><span><Icon name="delivery-truck" size={120} /></span><strong>We send it</strong><p>Tracked all the way to your door</p></li>
              </ol>
            </div>
          </div>
        </section>
      )}
      {!filtered && sections.filter((s) => s.type === "collections").map((s) => <Places key={s.homeSectionId} title={s.title} collections={(s.collections || []).slice(0, s.limit)} products={products || []} />)}
      {!filtered && <DesignViewer products={viewer} />}
      {!filtered && <Offer site={site} />}
      {!filtered && <HomeHelp faqs={faqs} />}
    </>
  );
}

export default function Shop(props: ShopProps) {
  return <Suspense fallback={<div className="skeleton hero-wait full" />}><ShopView {...props} /></Suspense>;
}
