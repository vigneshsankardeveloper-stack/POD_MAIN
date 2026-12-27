import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { Figtree, Libre_Baskerville } from "next/font/google";
import { AccountProvider } from "@/components/AccountProvider";
import { CartProvider } from "@/components/CartProvider";
import { WishlistProvider } from "@/components/WishlistProvider";
import Icon from "@/components/Icon";
import PageTracker from "@/components/PageTracker";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import FloatingButtons from "@/components/FloatingButtons";
import { loadSite, loadTypes } from "@/lib/server";
import "./globals.css";
import "./classic.css";
import "./home.css";

// The letters of the logo: it is set in Baskerville SemiBold, and this is the free web font of the same design.
const display = Libre_Baskerville({ subsets: ["latin"], weight: ["500", "600"], style: ["normal", "italic"], variable: "--font-display" });
const sans = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans" });

export const viewport: Viewport = { themeColor: "#fdf5f0" };
export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || "http://localhost:3011"),
  title: "Shunya Store",
  description: "Original designs, printed on demand.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [site, types] = await Promise.all([loadSite(), loadTypes()]);
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${display.variable} ${sans.variable}`}>
      <body>
        {site.maintenance ? (
          <main className="wrap main"><section className="empty"><Icon name="storefront" size={140} /><h1>We&apos;ll be back soon</h1><p className="muted">The store is closed for a short while. Please try again later.</p></section></main>
        ) : (
        <AccountProvider>
        <CartProvider>
          <WishlistProvider>
            <PageTracker />
            <a className="skip" href="#content">Skip to content</a>
            {site.announcement && (
              <aside aria-label="Offer"><p className="announcement">{site.announcement.text}{site.announcement.couponCode && <> Use code <Link href={`/cart?code=${encodeURIComponent(site.announcement.couponCode)}`}><strong>{site.announcement.couponCode}</strong></Link></>}</p></aside>
            )}
            <Header site={site} types={types} />
            <main id="content" className="wrap main">{children}</main>
            <Footer site={site} />
            <FloatingButtons whatsapp={site.whatsapp} />
          </WishlistProvider>
        </CartProvider>
        </AccountProvider>
        )}
      </body>
    </html>
  );
}
