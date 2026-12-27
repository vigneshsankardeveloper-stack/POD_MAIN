// A product on the home page: a large photo, its name and its price. The full list uses ProductCard, with sizes and Add to Cart.
import Link from "next/link";
import { percentOff, rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import Mockup from "./Mockup";
import WishButton from "./WishButton";

export default function PieceCard({ product: p }: { product: ProductSummary }) {
  const name = `${p.title} ${p.productType.name}`;
  const sizes = p.picks.flatMap((c) => c.sizes);
  const price = sizes.length ? sizes.reduce((a, b) => (b.price < a.price ? b : a)) : p;
  const varies = sizes.some((s) => s.price !== price.price);
  return (
    <article className="piece">
      <Link href={`/product/${p.listingId}`}>
        <span className="piece-photo"><Mockup rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt="" lazy /></span>
        <h3>{name}</h3>
        <p>
          {!p.inStock ? "Out of stock" : price.price != null && <>{varies && "From "}{rupees(price.price)}{price.showMrp && percentOff(price) > 0 && <> <s>{rupees(price.mrp)}</s></>}</>}
        </p>
      </Link>
      <WishButton listingId={p.listingId} title={name} />
    </article>
  );
}
