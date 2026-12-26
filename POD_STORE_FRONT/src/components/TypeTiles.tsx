import Link from "next/link";
import { LOOKS, onePerType } from "@/lib/looks";
import type { ProductSummary } from "@/lib/types";
import GlareHover from "./GlareHover";
import Mockup from "./Mockup";

const SHINE = { glareColor: "#fff3e6", glareOpacity: 0.4, transitionDuration: 900, playOnce: true };

// Large tiles: one for each product type, then the most popular design.
export default function TypeTiles({ products, title }: { products: ProductSummary[]; title: string }) {
  const types = onePerType(products);
  const top = products.find((p) => p.image);
  if (!types.length) return null;
  return (
    <section className="home-block tiles-block" aria-labelledby="types-title">
      <h2 id="types-title">{title}</h2>
      <div className={`tiles ${types.length === 3 && top ? "mosaic" : ""}`}>
        {types.map((p) => {
          const look = LOOKS[p.productType.slug];
          return (
            <GlareHover key={p.productType.slug} className="tile" {...SHINE}><Link href={`/?type=${p.productType.slug}#shop`}>
              <strong>{look?.many || p.productType.name}</strong>
              {look ? <img src={look.art} alt="" /> : <Mockup rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt="" />}
            </Link></GlareHover>
          );
        })}
        {top?.image && <GlareHover className="tile" {...SHINE}><Link href={`/art/${top.design}`}><strong>The {top.title} design</strong><img src={top.image} alt="" loading="lazy" /></Link></GlareHover>}
      </div>
    </section>
  );
}
