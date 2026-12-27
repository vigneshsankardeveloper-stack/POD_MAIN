"use client";
// Menu bar: the logo on the left, the pages in the middle, search, wishlist, account and cart on the right.
// Smaller screens get one menu.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LOOKS } from "@/lib/looks";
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
  const path = usePathname();
  const links = [
    ...(site.hasCollections ? [["/collections", "Collections"]] : []),
    ["/#customize", "Customize"],
    ...(site.pages.some((p) => p.slug === "about") ? [["/pages/about", "Our Story"]] : []),
  ];
  // The page you are on, or the part of the store it belongs to. home.css adds the shop list and Customize, which share the address of the home page.
  const at = (href: string) => (path === href ? "page" : path.startsWith(`${href}/`) ? "true" : undefined);
  const inShop = /^\/(product|art)\//.test(path);
  const { count } = useCart();
  const { ids } = useWishlist();
  const [open, setOpen] = useState<"menu" | "search" | null>(null);
  const bar = useRef<HTMLElement>(null);
  const close = () => setOpen(null);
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
    router.push(q ? `/?q=${encodeURIComponent(q)}#shop` : "/?all=1#shop");
  };

  return (
    <header ref={bar} className="header" onKeyDown={(e) => e.key === "Escape" && close()}>
      <div className="wrap">
        <div className="bar">
          <Link href="/" className="brand" onClick={close}><img src="/brand/logo-dark.webp" alt="Shunya, home" width={640} height={146} /></Link>
          <nav className="bar-links" aria-label="Main">
            <button type="button" className="bar-link bar-shop" aria-current={inShop ? "true" : undefined} onClick={() => toggle("menu")} aria-expanded={open === "menu"} aria-controls="shop-menu">Shop</button>
            {links.map(([href, label]) => <Link key={href} href={href} className="bar-link" aria-current={at(href)} onClick={close}>{label}</Link>)}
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
          <div className="bar-actions">
            <button type="button" className="icon-btn wide-only" onClick={() => toggle("search")} aria-expanded={open === "search"} aria-label="Search"><Icon name="search" size={38} /></button>
            <Link href="/wishlist" className="icon-btn wide-only" aria-label={`Wishlist, ${ids.length} saved`}><Icon name="wishlist-heart" size={38} />{ids.length > 0 && <span className="badge">{ids.length}</span>}</Link>
            <Link href="/account" className="icon-btn wide-only" aria-label="Your account"><Icon name="vip-customer" size={38} /></Link>
            <Link href="/cart" className="icon-btn" onClick={close} aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}><Icon name="cart" size={38} />{count > 0 && <span className="badge">{count}</span>}</Link>
          </div>
        </div>
        {open === "menu" && (
          <div id="shop-menu" className="bar-panel shop-menu">
            <div className="shop-types">
              {types.map((t) => <Link key={t.slug} href={`/?type=${t.slug}#shop`} onClick={close}><span>{t.art && <img src={t.art} alt="" />}</span>{t.name}</Link>)}
            </div>
            <Link href="/?all=1#shop" className="shop-all" onClick={close}>All products <LineIcon name="right" size={18} /></Link>
            <div className="menu-more">
              {site.nav.flatMap((n) => [n, ...n.children]).map((n) => <SmartLink key={n.navItemId} href={n.link} onClick={close}>{n.label}</SmartLink>)}
              {links.map(([href, label]) => <Link key={href} href={href} onClick={close}>{label}</Link>)}
              <div>
                <button type="button" className="icon-btn" onClick={() => setOpen("search")} aria-label="Search"><Icon name="search" size={38} /></button>
                <Link href="/wishlist" className="icon-btn" onClick={close} aria-label={`Wishlist, ${ids.length} saved`}><Icon name="wishlist-heart" size={38} />{ids.length > 0 && <span className="badge">{ids.length}</span>}</Link>
                <Link href="/account" className="icon-btn" onClick={close} aria-label="Your account"><Icon name="vip-customer" size={38} /></Link>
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
