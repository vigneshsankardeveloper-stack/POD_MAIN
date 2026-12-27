import Link from "next/link";
import type { Collection, ProductSummary } from "@/lib/types";
import LineIcon from "./LineIcon";
import Mockup from "./Mockup";

// A collection with its banner, or with photos of its first pieces when it has none.
export default function CollectionCard({ collection: c, pieces }: { collection: Collection; pieces: ProductSummary[] }) {
  return (
    <Link href={`/collections/${c.slug}`} className="collection-card">
      <span className="collection-photos">
        {c.banner ? <img src={c.banner} alt="" loading="lazy" /> : pieces.slice(0, 3).map((p) => <Mockup key={p.listingId} lazy rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt="" />)}
      </span>
      <span className="collection-text">
        <strong>{c.title}</strong>
        {c.intro && <span>{c.intro}</span>}
        <small>{c.listingIds.length} {c.listingIds.length === 1 ? "product" : "products"}</small>
        <i aria-hidden="true"><LineIcon name="right" size={20} /></i>
      </span>
    </Link>
  );
}
