"use client";
import Icon from "./Icon";
import { useWishlist } from "./WishlistProvider";

// Heart that saves a product to the wishlist, or takes it off.
export default function WishButton({ listingId, title, className = "" }: { listingId: number; title: string; className?: string }) {
  const { has, toggle } = useWishlist();
  const saved = has(listingId);
  return (
    <button type="button" className={`wish ${saved ? "on" : ""} ${className}`} aria-pressed={saved} aria-label={`Save ${title} to wishlist`} title={saved ? "Remove from wishlist" : "Add to wishlist"} onClick={() => toggle(listingId)}>
      <Icon name={saved ? "wishlist-heart" : "round-heart"} size={40} />
    </button>
  );
}
