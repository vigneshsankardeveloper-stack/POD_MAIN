import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Cormorant_Garamond, DM_Sans } from "next/font/google";
import { CartProvider } from "@/components/CartProvider";
import { WishlistProvider } from "@/components/WishlistProvider";
import PageTracker from "@/components/PageTracker";
import Header from "@/components/Header";
import "./globals.css";

const serif = Cormorant_Garamond({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-serif" });
const sans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "Shunya Store",
  description: "Original designs, printed on demand.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <CartProvider>
          <WishlistProvider>
            <PageTracker />
            <Header />
            <main className="wrap main">{children}</main>
            <footer className="footer wrap">© {new Date().getFullYear()} Shunya · Printed on demand</footer>
          </WishlistProvider>
        </CartProvider>
      </body>
    </html>
  );
}
