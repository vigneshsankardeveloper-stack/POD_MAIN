// Icons from the brand artwork (public/icons): lotus icons, and round ones for the menu bar and small buttons. Decorative: the text or label beside it says what it is.
type Name = "search" | "wishlist-heart" | "cart" | "storefront" | "tshirt" | "gift" | "gallery" | "art-palette" | "printer" | "package-location" | "chat" | "delivery-truck" | "vip-customer" | "coins" | "package-return" | "map-pin" | "round-search" | "round-heart" | "round-user" | "round-bag" | "round-check" | "round-layers" | "round-quality" | "round-delivery" | "quality-badge";

export default function Icon({ name, size }: { name: Name; size: number }) {
  return <img className="icon" src={`/icons/${name}.webp`} alt="" width={size} height={size} />;
}
