import Link from "next/link";
import { bySize, percentOff, rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import CardButton from "./CardButton";
import Mockup from "./Mockup";
import WishButton from "./WishButton";

// A product in the shop grid and on the wishlist.
export default function ProductCard({ product: p }: { product: ProductSummary }) {
  const off = percentOff(p);
  const sizes = [...p.sizes].sort(bySize);
  const note = [p.colours.map((c) => c.name).join(" or "), sizes.length > 1 && `${sizes[0]} to ${sizes[sizes.length - 1]}`].filter(Boolean).join(", ");
  return (
    <div className="card-wrap card">
      <Link href={`/product/${p.listingId}`}>
        <Mockup lazy className="thumb" rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt={p.title} />
        <div className="card-body">
          <div className="card-title">{p.title} {p.productType.name}</div>
          {note && <div className="card-note">{note}</div>}
          <div className="price">
            {p.price != null && <strong>{p.sizes.length > 1 && "From "}{rupees(p.price)}</strong>}
            {p.showMrp && <s className="muted">{rupees(p.mrp)}</s>}
            {off > 0 && <span className="off">{off}% off</span>}
          </div>
        </div>
      </Link>
      <CardButton product={p} />
      <WishButton listingId={p.listingId} title={p.title} />
    </div>
  );
}
