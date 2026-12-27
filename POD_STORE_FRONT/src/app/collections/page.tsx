import type { Metadata } from "next";
import Link from "next/link";
import CollectionCard from "@/components/CollectionCard";
import PageTop from "@/components/PageTop";
import { serverApi } from "@/lib/server";
import type { Collection, ProductSummary } from "@/lib/types";

export const metadata: Metadata = { title: "Collections · Shunya" };

export default async function CollectionsPage() {
  const collections = await serverApi<Collection[]>("/collections");
  if (!collections.length) return <section className="empty"><h1>No collections yet</h1><Link href="/?all=1#shop" className="btn">See all products</Link></section>;
  const products = await serverApi<ProductSummary[]>("/products").catch((): ProductSummary[] => []);
  const piecesOf = (c: Collection) => c.listingIds.flatMap((id) => products.find((p) => p.listingId === id) || []);
  return (
    <>
      <PageTop title="Our collections" text="Pieces that belong together, gathered for you." />
      <div className="collections">{collections.map((c) => <CollectionCard key={c.collectionId} collection={c} pieces={piecesOf(c)} />)}</div>
    </>
  );
}
