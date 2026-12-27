// Store API calls made while a page renders on the server. Admin changes show within REFRESH_SECONDS.
import { notFound } from "next/navigation";
import { LOOKS, onePerType } from "./looks";
import type { Banner, ProductSummary, Site } from "./types";

const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:3002";
const REFRESH_SECONDS = 60;

/** Throws when the API fails; a 404 shows the not-found page. */
export async function serverApi<T>(path: string): Promise<T> {
  const res = await fetch(`${BACKEND_URL}/store${path}`, { next: { revalidate: REFRESH_SECONDS }, signal: AbortSignal.timeout(10000) });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`Store API ${path}: ${res.status}`);
  return (await res.json()).data;
}

const EMPTY: Site = { announcement: null, nav: [], pages: [], hasFaqs: false, hasCollections: false, freeShippingFrom: null, returnDays: 0, cod: false, whatsapp: null, maintenance: false };
/** Header and footer content. The shop still opens without it. */
export const loadSite = () => serverApi<Site>("/site").catch((error) => { console.error(error); return EMPTY; });

/** The product types on sale, for the Shop menu. */
export const loadTypes = async () => onePerType(await serverApi<ProductSummary[]>("/products").catch((error): ProductSummary[] => { console.error(error); return []; }))
  .map(({ productType: t, image }) => ({ slug: t.slug, name: LOOKS[t.slug]?.many || t.name, art: LOOKS[t.slug]?.art || image }));

/** Banners whose picture is really there, so a missing file never leaves an empty box. */
export const loadBanners = async (): Promise<Banner[]> => {
  const rows = await serverApi<Banner[]>("/banners?placement=home_hero").catch((error): Banner[] => { console.error(error); return []; });
  const there = await Promise.all(rows.map((b) => fetch(`${BACKEND_URL}${String(b.desktop || b.mobile).replace(/^\/api/, "")}`, { method: "HEAD", next: { revalidate: REFRESH_SECONDS }, signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)));
  return rows.filter((_, i) => there[i]);
};
