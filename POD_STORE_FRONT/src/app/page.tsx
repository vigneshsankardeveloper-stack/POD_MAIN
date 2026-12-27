import type { Metadata } from "next";
import Shop from "@/components/Shop";
import { loadBanners, loadSite, serverApi } from "@/lib/server";
import type { HomeSection, ProductSummary } from "@/lib/types";

export const metadata: Metadata = {
  title: "Shunya: original art on T-shirts, mugs and frames",
  description: "Original designs by one artist, printed after you order on T-shirts, mugs and frames.",
};

// The page still opens, with its standard layout, when some of this content cannot be read.
const list = <T,>(path: string) => serverApi<T[]>(path).catch((error): T[] => { console.error(error); return []; });

// Reading the address here has the server send the whole page, filters included, so it shows at once and search engines can read it.
export default async function HomePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ q }, sections, banners, products, site] = await Promise.all([searchParams, list<HomeSection>("/home-sections"), loadBanners(), list<ProductSummary>("/products"), loadSite()]);
  return <Shop sections={sections} site={site} banners={banners} products={q || !products.length ? null : products} />;
}
