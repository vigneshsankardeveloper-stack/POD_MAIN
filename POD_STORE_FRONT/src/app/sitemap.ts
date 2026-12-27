import type { MetadataRoute } from "next";
import { loadSite, serverApi } from "@/lib/server";
import type { Collection, ProductSummary } from "@/lib/types";

export const revalidate = 3600;
const SITE = process.env.SITE_URL || "http://localhost:3011";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [site, products, collections] = await Promise.all([loadSite(), serverApi<ProductSummary[]>("/products").catch(() => []), serverApi<Collection[]>("/collections").catch(() => [])]);
  const paths = ["/", "/customize", ...products.map((p) => `/product/${p.listingId}`), ...new Set(products.map((p) => `/art/${p.design}`)), ...collections.map((c) => `/collections/${c.slug}`), ...site.pages.map((p) => `/pages/${p.slug}`), ...(site.hasFaqs ? ["/faq"] : [])];
  return paths.map((path) => ({ url: `${SITE}${path}` }));
}
