// How the home page and the Shop menu show a product type, by its slug, in this order. A type that is not listed shows its own name and first product.
export const LOOKS: Record<string, { many: string; art: string }> = {
  "t-shirt": { many: "T-shirts", art: "/hero/tshirt.webp" },
  mug: { many: "Mugs", art: "/hero/mug-yellow.webp" },
  frame: { many: "Framed prints", art: "/hero/frame.webp" },
};

const ORDER = Object.keys(LOOKS);
const place = (slug: string) => (ORDER.indexOf(slug) + 1 || ORDER.length + 1);

/** One product per product type, in the order above. */
export const onePerType = <T extends { productType: { slug: string } }>(products: T[]): T[] =>
  [...new Map(products.map((p) => [p.productType.slug, p])).values()].sort((a, b) => place(a.productType.slug) - place(b.productType.slug));

/** A 256 px copy of a design's artwork, for the round design buttons. Any other picture is used as it is. */
export const smallArt = (src: string) => (src.startsWith("/api/store/designs/") ? `/_next/image?url=${encodeURIComponent(src)}&w=256&q=75` : src);
