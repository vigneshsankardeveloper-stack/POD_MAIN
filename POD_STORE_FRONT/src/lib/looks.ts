// How the home page and the Shop menu show a product type, by its slug, in this order. scene: a photo of it in a room. A type that is not listed shows its own name and first product.
export const LOOKS: Record<string, { many: string; art: string; scene?: string }> = {
  "t-shirt": { many: "T-shirts", art: "/hero/tshirt.webp" },
  mug: { many: "Mugs", art: "/hero/mug-yellow.webp", scene: "/home/desk.webp" },
  frame: { many: "Framed prints", art: "/hero/frame.webp" },
};

const ORDER = Object.keys(LOOKS);
const place = (slug: string) => (ORDER.indexOf(slug) + 1 || ORDER.length + 1);

/** One product per product type, in the order above. */
export const onePerType = <T extends { productType: { slug: string } }>(products: T[]): T[] =>
  [...new Map(products.map((p) => [p.productType.slug, p])).values()].sort((a, b) => place(a.productType.slug) - place(b.productType.slug));

// "Opening offer: 10% off orders of ₹300 or more." becomes a large "10% off" and "on orders of ₹300 or more". Other wording is shown as it was typed.
export const offerParts = (text: string) => {
  const found = text.match(/(\d+%|₹\s?[\d,]+) off\b/i);
  if (!found) return { big: "", rest: text };
  const rest = text.slice(found.index! + found[0].length).trim().replace(/\.$/, "").replace(/^(?=orders)/i, "on ");
  return { big: found[0], rest: rest || text };
};
