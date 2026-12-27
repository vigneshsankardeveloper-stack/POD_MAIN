// "Find your piece": one tall picture for each product type.
import Link from "next/link";
import { LOOKS, onePerType } from "@/lib/looks";
import type { ProductSummary } from "@/lib/types";
import Mockup from "./Mockup";

export default function TypeTiles({ products, title }: { products: ProductSummary[]; title: string }) {
  const types = onePerType(products).map((p) => p.productType);
  if (!types.length) return null;
  return (
    <section className="home-block" aria-labelledby="types-title">
      <h2 id="types-title" className="centred">{title}</h2>
      <div className="arches">
        {types.map((t, i) => {
          const look = LOOKS[t.slug];
          // The first type shows its second design, so the same one is not on every picture.
          const own = products.filter((p) => p.productType.slug === t.slug);
          const p = (i === 0 && own[1]) || own[0];
          return (
            <Link key={t.slug} href={`/?type=${t.slug}#shop`}>
              <span>{look?.scene ? <img src={look.scene} alt="" loading="lazy" /> : <Mockup rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt="" lazy />}</span>
              <strong>{look?.many || t.name}</strong>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
