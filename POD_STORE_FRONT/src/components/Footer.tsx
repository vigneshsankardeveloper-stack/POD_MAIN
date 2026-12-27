import Link from "next/link";
import { CATEGORIES } from "@/lib/store";
import Promises from "./Promises";
import type { Site } from "@/lib/types";

// The end of every page: the promises, then the links on both sides of the brand, over a golden mandala that rises and turns behind a lotus (home.css).
// Help links are the pages published in the admin (Content > Pages, FAQs), so none of them leads nowhere.
export default function Footer({ site }: { site: Site }) {
  return (
    <footer className="footer">
      <Promises site={site} />
      <div className="footer-inner">
        <div className="footer-about">
          <img src="/brand/logo-dark.webp" alt="Shunya" width={640} height={146} loading="lazy" />
          <p>Original art on things you use every day, printed after you order.</p>
          <form className="footer-track" action="/track">
            <label htmlFor="footer-number">Track your order</label>
            <div><input id="footer-number" name="number" placeholder="AS-2026-000123" required maxLength={30} autoComplete="off" spellCheck={false} /><button className="btn">Track</button></div>
          </form>
        </div>
        <nav className="footer-shop" aria-labelledby="footer-shop">
          <h2 id="footer-shop">Shop</h2>
          {CATEGORIES.map((c) => <Link key={c.value} href={c.value ? `/?category=${c.value}#shop` : "/?all=1#shop"}>{c.value ? c.label : "All products"}</Link>)}
          {site.hasCollections && <Link href="/collections">Collections</Link>}
        </nav>
        <nav className="footer-help" aria-labelledby="footer-help">
          <h2 id="footer-help">Help</h2>
          <Link href="/account">Your account</Link>
          <Link href="/wishlist">Wishlist</Link>
          {site.pages.map((p) => <Link key={p.slug} href={`/pages/${p.slug}`}>{p.title}</Link>)}
          {site.hasFaqs && <Link href="/faq">Questions and answers</Link>}
        </nav>
        <div className="footer-rise" aria-hidden="true">
          <img className="footer-mandala" src="/home/mandala-gold.webp" alt="" width={1000} height={1000} loading="lazy" />
          <img className="footer-lotus" src="/home/lotus-flower.webp" alt="" width={900} height={590} loading="lazy" />
        </div>
        <p className="footer-end">© {new Date().getFullYear()} Shunya</p>
      </div>
    </footer>
  );
}
