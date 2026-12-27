// API and money helpers for the storefront. Prices come from the API in integer paise.
import type { Price, ProductSummary } from "./types";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export const rupees = (paise?: number | string | null) => money.format(Number(paise || 0) / 100);

/** Whole percent off the MRP; 0 when there is nothing to show. */
export const percentOff = ({ price, mrp, showMrp }: Partial<Price>) => (showMrp && price != null && mrp ? Math.floor(((mrp - price) * 100) / mrp) : 0);

const SIZES = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL"];
/** Clothing sizes small to large; other sizes (10 * 20, 250 ml) keep the order they came in. */
export const bySize = (a: string, b: string) => {
  const [i, j] = [SIZES.indexOf(a.toUpperCase()), SIZES.indexOf(b.toUpperCase())];
  return i < 0 || j < 0 ? 0 : i - j;
};

export const SORTS = [
  { value: "", label: "Popular" },
  { value: "new", label: "Newest" },
  { value: "low", label: "Price: low to high" },
  { value: "high", label: "Price: high to low" },
];

/** Filters and sorts a loaded product list. The API already sends it most popular first. */
export interface ShopFilter { category?: string; type?: string; sort?: string; colour?: string; size?: string; tag?: string; /** most, in rupees */ max?: string }
export const arrange = (products: ProductSummary[], { category, type, sort, colour, size, tag, max }: ShopFilter) => {
  const rows = products.filter((p) =>
    (!category || p.productType.category === category) &&
    (!type || p.productType.slug === type) &&
    (!colour || p.colours.some((c) => c.name === colour)) &&
    (!size || p.sizes.includes(size)) &&
    (!tag || p.tags.some((t) => t.slug === tag)) &&
    (!Number(max) || (p.price != null && p.price <= Number(max) * 100)));
  // A product without a price goes last either way.
  const price = (p: ProductSummary, missing: number) => p.price ?? missing;
  if (sort === "new") rows.sort((a, b) => b.listingId - a.listingId);
  if (sort === "low") rows.sort((a, b) => price(a, Infinity) - price(b, Infinity) || 0);
  if (sort === "high") rows.sort((a, b) => price(b, -1) - price(a, -1));
  return rows;
};

/** Other products to show beside one: the same design first (on other products), then designs that share the most tags. */
export const alongside = (products: ProductSummary[], one: { listingId: number; design: string; tags: { slug: string }[] }) => {
  const others = products.filter((p) => p.listingId !== one.listingId);
  const mine = new Set(one.tags.map((t) => t.slug));
  const shared = (p: ProductSummary) => p.tags.filter((t) => mine.has(t.slug)).length;
  return {
    sameDesign: others.filter((p) => p.design === one.design),
    similar: others.filter((p) => p.design !== one.design).sort((a, b) => shared(b) - shared(a)).slice(0, 4),
  };
};

/** GET, or another method with a JSON body (a File is sent as it is). */
export async function storeApi<T>(path: string, { method = "GET", body }: { method?: string; body?: unknown } = {}): Promise<T> {
  let res;
  try {
    res = await fetch(`/api/store${path}`, {
      method,
      signal: AbortSignal.timeout(body instanceof File ? 180000 : 30000),
      ...(body instanceof File ? { headers: { "Content-Type": body.type }, body } : body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new Error("We can't reach the shop right now. Please try again in a moment.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || "Something went wrong"), { status: res.status });
  return data.data;
}

/** Pixels per inch of a picture printed this many millimetres wide. */
export const dpiAt = (widthMm: number, art: { width: number }) => Math.round((25.4 * art.width) / widthMm);

export const CATEGORIES = [
  { value: "", label: "All", icon: "storefront" },
  { value: "clothing", label: "Clothing", icon: "tshirt" },
  { value: "accessories", label: "Accessories", icon: "gift" },
  { value: "prints", label: "Prints", icon: "gallery" },
] as const;

/** Opens a WhatsApp chat with the shop, with the message ready to send. */
export const whatsappLink = (number: string, message: string) => `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
