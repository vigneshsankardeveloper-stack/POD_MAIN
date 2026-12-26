import Link from "next/link";
import type { Collection } from "@/lib/types";

export default function CollectionCard({ collection: c }: { collection: Collection }) {
  return (
    <Link href={`/collections/${c.slug}`} className="collection-card">
      {c.banner && <img src={c.banner} alt="" loading="lazy" />}
      <span className="collection-text">
        <strong>{c.title}</strong>
        <span>{c.listingIds.length} {c.listingIds.length === 1 ? "product" : "products"}</span>
      </span>
    </Link>
  );
}
