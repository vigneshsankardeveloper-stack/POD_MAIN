"use client";
// Plain bar: Shop on the left, the logo in the middle, search, wishlist, account and cart on the right. See-through over the home hero, cream after it and on other pages.
// Smaller screens get one menu.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Site } from "@/lib/types";
import Icon from "./Icon";
import LineIcon from "./LineIcon";
import SmartLink from "./SmartLink";
import { useCart } from "./CartProvider";
import { useWishlist } from "./WishlistProvider";

export interface ShopType { slug: string; name: string; art: string | null }

// types: the product types on sale. site.nav: extra links set in the admin (Content > Navigation).
export default function Header({ site, types }: { site: Site; types: ShopType[] }) {
  const router = useRouter();
  const { count } = useCart();
  const { ids } = useWishlist();
  const [open, setOpen] = useState<"menu" | "search" | null>(null);
  const bar = useRef<HTMLElement>(null);
  const close = () => setOpen(null);
  // Whether the hero has scrolled away; its wave is cream, so the bar turns before the very end.
  const [past, setPast] = useState(false);
  useEffect(() => {
    const check = () => { const hero = document.querySelector(".hero"); setPast(Boolean(hero) && hero!.getBoundingClientRect().bottom < 190); };
    // The page's size changes as it loads and between pages, so the first measurement alone can be wrong.
    const layout = new ResizeObserver(check);
    layout.observe(document.body);
    window.addEventListener("scroll", check, { passive: true });
    return () => { layout.disconnect(); window.removeEventListener("scroll", check); };
  }, []);
  const toggle = (panel: "menu" | "search") => setOpen((cur) => (cur === panel ? null : panel));
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") || "").trim();
    close();
    router.push(q ? `/?q=${encodeURIComponent(q)}#shop` : "/#shop");
  };

  return (
    <header ref={bar} className={`header ${past ? "past" : ""}`} onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="wrap">
        <div className="bar">
          <nav className="bar-links" aria-label="Main">
            <button type="button" className="bar-link" onClick={() => toggle("menu")} aria-expanded={open === "menu"} aria-controls="shop-menu">Shop</button>
            <Link href="/track" className="bar-link">Track order</Link>
            {site.nav.map((n) => (n.children.length ? (
              <details key={n.navItemId} className="submenu" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}>
                <summary className="bar-link">{n.label}</summary>
                <div>
                  <SmartLink href={n.link}>All {n.label}</SmartLink>
                  {n.children.map((c) => <SmartLink key={c.navItemId} href={c.link}>{c.label}</SmartLink>)}
                </div>
              </details>
            ) : <SmartLink key={n.navItemId} href={n.link} className="bar-link">{n.label}</SmartLink>))}
          </nav>
          <button type="button" className="icon-btn menu-btn" onClick={() => toggle("menu")} aria-expanded={open === "menu"} aria-controls="shop-menu" aria-label={open === "menu" ? "Close menu" : "Open menu"}>
            <LineIcon name={open === "menu" ? "close" : "menu"} />
          </button>
          <Link href="/" className="brand" onClick={close}><img className="logo-dark" src="/brand/logo-dark.webp" alt="Shunya, home" width={640} height={146} /><img className="logo-cream" src="/brand/logo-cream.webp" alt="Shunya, home" width={640} height={146} /></Link>
          <div className="bar-actions">
            <button type="button" className="icon-btn wide-only" onClick={() => toggle("search")} aria-expanded={open === "search"} aria-label="Search"><Icon name="round-search" size={38} /></button>
            <Link href="/wishlist" className="icon-btn wide-only" aria-label={`Wishlist, ${ids.length} saved`}><Icon name="wishlist-heart" size={38} />{ids.length > 0 && <span className="badge">{ids.length}</span>}</Link>
            <Link href="/account" className="icon-btn wide-only" aria-label="Your account"><Icon name="round-user" size={38} /></Link>
            <Link href="/cart" className="icon-btn" onClick={close} aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}><Icon name="cart" size={38} />{count > 0 && <span className="badge">{count}</span>}</Link>
          </div>
        </div>
        {open === "menu" && (
          <div id="shop-menu" className="bar-panel shop-menu">
            <div className="shop-types">
              {types.map((t) => <Link key={t.slug} href={`/?type=${t.slug}#shop`} onClick={close}><span>{t.art && <img src={t.art} alt="" />}</span>{t.name}</Link>)}
            </div>
            <div className="menu-more">
              {site.nav.flatMap((n) => [n, ...n.children]).map((n) => <SmartLink key={n.navItemId} href={n.link} onClick={close}>{n.label}</SmartLink>)}
              <Link href="/track" onClick={close}>Track order</Link>
              <div>
                <button type="button" className="icon-btn" onClick={() => setOpen("search")} aria-label="Search"><Icon name="round-search" size={38} /></button>
                <Link href="/wishlist" className="icon-btn" onClick={close} aria-label={`Wishlist, ${ids.length} saved`}><Icon name="wishlist-heart" size={38} />{ids.length > 0 && <span className="badge">{ids.length}</span>}</Link>
                <Link href="/account" className="icon-btn" onClick={close} aria-label="Your account"><Icon name="round-user" size={38} /></Link>
              </div>
            </div>
          </div>
        )}
        {open === "search" && (
          <form className="bar-panel bar-search" role="search" onSubmit={search}>
            <input name="q" type="search" className="search" placeholder="Search designs" aria-label="Search designs" autoFocus />
            <button className="btn">Search</button>
          </form>
        )}
      </div>
    </header>
  );
}
