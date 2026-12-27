import Link from "next/link";
import { CATEGORIES } from "@/lib/store";
import Promises from "./Promises";
import type { Site } from "@/lib/types";

// Help links are the pages published in the admin (Content > Pages, FAQs), so none of them leads nowhere.
export default function Footer({ site }: { site: Site }) {
  return (
    <footer className="footer">
      <Promises site={site} />
      <div className="wrap footer-inner">
        <div className="footer-about">
          <img src="/brand/logo-dark.webp" alt="Shunya" width={640} height={146} loading="lazy" />
          <p>Original art on things you use every day, printed after you order.</p>
        </div>
        <nav aria-labelledby="footer-shop">
          <h2 id="footer-shop">Shop</h2>
          {CATEGORIES.map((c) => <Link key={c.value} href={c.value ? `/?category=${c.value}#shop` : "/?all=1#shop"}>{c.value ? c.label : "All products"}</Link>)}
          {site.hasCollections && <Link href="/collections">Collections</Link>}
          <Link href="/wishlist">Wishlist</Link>
          <Link href="/account">Your account</Link>
        </nav>
        {(site.pages.length > 0 || site.hasFaqs) && (
          <nav aria-labelledby="footer-help">
            <h2 id="footer-help">Help</h2>
            {site.pages.map((p) => <Link key={p.slug} href={`/pages/${p.slug}`}>{p.title}</Link>)}
            {site.hasFaqs && <Link href="/faq">Questions and answers</Link>}
          </nav>
        )}
        <form className="footer-track" action="/track">
          <h2>Track your order</h2>
          <p>Your order number is on your order page.</p>
          <div><input name="number" placeholder="AS-2026-000123" aria-label="Order number" required maxLength={30} autoComplete="off" spellCheck={false} /><button className="btn">Track</button></div>
        </form>
        <p className="footer-end">© {new Date().getFullYear()} Shunya</p>
      </div>
    </footer>
  );
}
