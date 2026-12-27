"use client";
// "Our Collections": tiles of different sizes, each product type in its own small room, and one tile with the designs. The room and the product are two layers, so the card turns in 3D under the mouse (home.css).
import Link from "next/link";
import type { PointerEvent } from "react";
import { LOOKS, onePerType, smallArt } from "@/lib/looks";
import { rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import LineIcon from "./LineIcon";
import Mockup from "./Mockup";
import Ruled from "./Ruled";

const TURN = 9; // degrees, at the edge of the card

const lean = (e: PointerEvent<HTMLElement>) => {
  if (e.pointerType !== "mouse") return;
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--ry", `${((e.clientX - box.left) / box.width - 0.5) * 2 * TURN}deg`);
  e.currentTarget.style.setProperty("--rx", `${(0.5 - (e.clientY - box.top) / box.height) * TURN}deg`);
};
const rest = (e: PointerEvent<HTMLElement>) => { e.currentTarget.style.removeProperty("--ry"); e.currentTarget.style.removeProperty("--rx"); };

export default function TypeTiles({ products, title }: { products: ProductSummary[]; title: string }) {
  const types = onePerType(products);
  if (!types.length) return null;
  const designs = [...new Map(products.filter((p) => p.image).map((p) => [p.title, p])).values()].slice(0, 4);
  const from = (slug: string) => {
    const prices = products.flatMap((p) => (p.productType.slug === slug && p.price != null ? [p.price] : []));
    return prices.length ? `From ${rupees(Math.min(...prices))}` : null;
  };
  return (
    <section id="collections" className="home-block rooms-block" aria-labelledby="types-title">
      <Ruled id="types-title" title={title} text="Timeless designs. Infinite possibilities." />
      <div className="rooms">
        {types.map((p) => {
          const { slug, name } = p.productType;
          const look = LOOKS[slug];
          return (
            <Link key={slug} href={`/?type=${slug}#shop`} onPointerMove={lean} onPointerLeave={rest}>
              <span className={`room ${slug}`}>
                {look ? <img src={look.art} alt="" loading="lazy" /> : <Mockup rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt="" lazy />}
                <span className="room-name"><strong>{look?.many || name}</strong>{from(slug)}</span>
                <span className="room-go"><LineIcon name="right" /></span>
              </span>
            </Link>
          );
        })}
        {designs.length > 1 && (
          <div className="room-art">
            <h3>Shop by art</h3>
            <ul>
              {designs.map((p) => (
                <li key={p.title}><Link href={`/?q=${encodeURIComponent(p.title)}#shop`}><span><img src={smallArt(p.image || "")} alt="" loading="lazy" /></span>{p.title}</Link></li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
