import Link from "next/link";
import { rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import Mockup from "./Mockup";
import WishButton from "./WishButton";

// A product in the shop grid and on the wishlist.
export default function ProductCard({ product: p }: { product: ProductSummary }) {
  return (
    <div className="card-wrap">
      <Link href={`/product/${p.listingId}`} className="card">
        <Mockup className="thumb" rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt={p.title} />
        <div className="card-body">
          <div className="muted small">{p.productType.name}</div>
          <div className="card-title">{p.title}</div>
          <div className="price">
            {p.price != null && <>From {rupees(p.price)}</>}
            {p.showMrp && <s className="muted">{rupees(p.mrp)}</s>}
          </div>
        </div>
      </Link>
      <WishButton listingId={p.listingId} title={p.title} />
    </div>
  );
}
