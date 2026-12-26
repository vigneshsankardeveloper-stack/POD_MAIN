import type { Metadata } from "next";
import Link from "next/link";
import ProductCard from "@/components/ProductCard";
import { serverApi } from "@/lib/server";
import type { Collection, ProductSummary } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };
const load = async ({ params }: Props) => serverApi<Collection>(`/collections/${encodeURIComponent((await params).slug)}`);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const collection = await load(props);
  return { title: `${collection.title} · Shunya`, description: collection.intro || undefined };
}

export default async function CollectionPage(props: Props) {
  const collection = await load(props);
  const products = await serverApi<ProductSummary[]>(`/products?ids=${collection.listingIds.join(",")}`);
  return (
    <>
      {collection.banner && <img className="collection-banner" src={collection.banner} alt="" />}
      <section className="section">
        <nav className="crumbs muted small" aria-label="Breadcrumb"><Link href="/collections">Collections</Link></nav>
        <div className="section-head"><h1>{collection.title}</h1><p className="muted">{products.length} {products.length === 1 ? "product" : "products"}</p></div>
        {collection.intro && <p className="intro">{collection.intro}</p>}
        <div className="grid">{products.map((p) => <ProductCard key={p.listingId} product={p} />)}</div>
      </section>
    </>
  );
}
