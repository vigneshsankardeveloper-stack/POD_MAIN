import type { Metadata } from "next";
import Link from "next/link";
import CollectionCard from "@/components/CollectionCard";
import { serverApi } from "@/lib/server";
import type { Collection } from "@/lib/types";

export const metadata: Metadata = { title: "Collections · Shunya" };

export default async function CollectionsPage() {
  const collections = await serverApi<Collection[]>("/collections");
  if (!collections.length) return <section className="empty"><h1>No collections yet</h1><Link href="/?all=1#shop" className="btn">See all products</Link></section>;
  return (
    <section className="section">
      <div className="section-head"><h1>Collections</h1></div>
      <div className="collections">{collections.map((c) => <CollectionCard key={c.collectionId} collection={c} />)}</div>
    </section>
  );
}
