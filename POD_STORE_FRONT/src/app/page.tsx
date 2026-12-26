import type { Metadata } from "next";
import Shop from "@/components/Shop";
import { onePerType } from "@/lib/looks";
import { loadBanners, loadSite, serverApi } from "@/lib/server";
import type { Faq, HomeSection, Product, ProductSummary } from "@/lib/types";

export const metadata: Metadata = {
  title: "Shunya: original art on T-shirts, mugs and frames",
  description: "Original designs by one artist, printed after you order on T-shirts, mugs and frames.",
};

// The page still opens, with its standard layout, when some of this content cannot be read.
const list = <T,>(path: string) => serverApi<T[]>(path).catch((error): T[] => { console.error(error); return []; });

// Reading the address here has the server send the whole page, filters included, so it shows at once and search engines can read it.
export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ q }, sections, faqs, banners, products, site] = await Promise.all([searchParams, list<HomeSection>("/home-sections"), list<Faq>("/faqs"), loadBanners(), list<ProductSummary>("/products"), loadSite()]);
  // The most popular design, in full on each of its products, for the viewer.
  const design = products[0]?.design;
  const onDesign = (await Promise.all(onePerType(products.filter((p) => p.design === design)).slice(0, 4).map((p) => serverApi<Product>(`/products/${p.listingId}`).catch(() => null)))).filter((p) => p !== null);
  return <Shop sections={sections} faqs={faqs} site={site} banners={banners} viewer={onDesign} products={q || !products.length ? null : products} />;
}
