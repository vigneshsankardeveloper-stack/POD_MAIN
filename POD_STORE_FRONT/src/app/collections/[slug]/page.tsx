import type { Metadata } from "next";
import Link from "next/link";
import PageTop from "@/components/PageTop";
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
      <PageTop title={collection.title} text={collection.intro} crumb={<Link href="/collections">Collections</Link>}><span className="page-count">{products.length} {products.length === 1 ? "product" : "products"}</span></PageTop>
      {collection.banner && <img className="collection-banner" src={collection.banner} alt="" />}
      <div className="grid">{products.map((p) => <ProductCard key={p.listingId} product={p} />)}</div>
    </>
  );
}
