import type { Metadata } from "next";
import ProductView from "@/components/ProductView";
import { loadSite, serverApi } from "@/lib/server";
import type { Product } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };
// A product that is missing or no longer on sale answers 404 (serverApi).
const load = async ({ params }: Props) => serverApi<Product>(`/products/${encodeURIComponent((await params).id)}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const product = await load(props);
  return { title: `${product.seoTitle || product.title} · Shunya Store`, description: product.seoDescription || product.story || undefined };
}

export default async function ProductPage(props: Props) {
  const [product, { whatsapp }] = await Promise.all([load(props), loadSite()]);
  const prices = product.styles.flatMap((s) => s.skus.map((k) => k.price / 100));
  const site = process.env.SITE_URL || "http://localhost:3011";
  // What search engines show beside the result
  const data = {
    "@context": "https://schema.org", "@type": "Product", name: `${product.title} ${product.productType.name}`, description: product.story || undefined, image: product.image ? `${site}${product.image}` : undefined, brand: { "@type": "Brand", name: "Shunya" },
    offers: prices.length ? { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, availability: `https://schema.org/${product.styles.some((s) => s.skus.some((k) => k.stockStatus !== "out")) ? "InStock" : "OutOfStock"}` } : undefined,
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
      <ProductView key={product.listingId} start={product} whatsapp={whatsapp} />
    </>
  );
}
