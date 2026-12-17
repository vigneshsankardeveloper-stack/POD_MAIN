"use client";
import Link from "next/link";
import { useCart } from "./CartProvider";

export default function Header() {
  const { count } = useCart();
  return (
    <header className="header">
      <div className="wrap header-inner">
        <Link href="/" className="brand">Shunya</Link>
        <nav>
          <Link href="/">Shop</Link>
          <Link href="/cart" className="cart-link">
            Cart{count > 0 && <span className="badge">{count}</span>}
          </Link>
        </nav>
      </div>
    </header>
  );
}
