"use client";
import Link from "next/link";
import { useCart } from "./CartProvider";
import { useWishlist } from "./WishlistProvider";

export default function Header() {
  const { count } = useCart();
  const { ids } = useWishlist();
  return (
    <header className="header">
      <div className="wrap header-inner">
        <Link href="/" className="brand">Shunya</Link>
        <nav>
          <Link href="/">Shop</Link>
          <Link href="/wishlist" className="cart-link">
            Wishlist{ids.length > 0 && <span className="badge">{ids.length}</span>}
          </Link>
          <Link href="/cart" className="cart-link">
            Cart{count > 0 && <span className="badge">{count}</span>}
          </Link>
        </nav>
      </div>
    </header>
  );
}
