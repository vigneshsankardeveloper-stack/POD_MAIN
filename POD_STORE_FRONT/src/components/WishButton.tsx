"use client";
import { useWishlist } from "./WishlistProvider";

// Heart that saves a product to the wishlist, or takes it off.
export default function WishButton({ listingId, title, className = "" }: { listingId: number; title: string; className?: string }) {
  const { has, toggle } = useWishlist();
  const saved = has(listingId);
  return (
    <button type="button" className={`wish ${saved ? "on" : ""} ${className}`} aria-pressed={saved} aria-label={`Save ${title} to wishlist`} title={saved ? "Remove from wishlist" : "Add to wishlist"} onClick={() => toggle(listingId)}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20.5s-8-4.9-8-10.7A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.8c0 5.8-8 10.7-8 10.7z" />
      </svg>
    </button>
  );
}
