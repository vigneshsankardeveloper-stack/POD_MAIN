"use client";
// Collections as wide pictures; the chosen one opens up with its words and link. On phones and tablets all are open.
// Pictures and words keep one size while a panel grows, so nothing jumps; only what shows of them changes (CSS).
import Link from "next/link";
import { useState } from "react";
import { LOOKS } from "@/lib/looks";
import type { Collection, ProductSummary } from "@/lib/types";

// A collection of one product type gets that type's scene; others show their own banner.
const SCENES: Record<string, string> = { mug: "/home/desk.webp", frame: "/home/room.webp" };

export default function Places({ title, collections, products }: { title: string; collections: Collection[]; products: ProductSummary[] }) {
  const [open, setOpen] = useState(collections.length > 2 ? 1 : 0);
  if (!collections.length) return null;
  return (
    <section className="home-block" aria-label={title}>
      <h2>{title}</h2>
      <div className="places">
        {collections.map((c, i) => {
          const kinds = new Set(products.filter((p) => c.listingIds.includes(p.listingId)).map((p) => p.productType.slug));
          const kind = kinds.size === 1 ? [...kinds][0] : "";
          const picture = SCENES[kind] || c.banner;
          return (
            <div key={c.collectionId} className={`place ${open === i ? "open" : ""}`}>
              <div className={`place-picture ${kind}`}>
                {kind === "t-shirt" ? <><img className="silk" src="/home/silk.webp" alt="" loading="lazy" /><img className="shirt" src={LOOKS["t-shirt"].art} alt="" loading="lazy" /></> : picture && <img src={picture} alt="" loading="lazy" />}
              </div>
              <div className="place-text">
                <div><h3>{c.title}</h3>{c.intro && <p>{c.intro}</p>}</div>
                <Link href={`/collections/${c.slug}`} className="btn btn-light">{LOOKS[kind] ? `Shop ${LOOKS[kind].many.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}` : "See the collection"}</Link>
              </div>
              <button type="button" className="place-open" onClick={() => setOpen(i)} aria-expanded={open === i} aria-label={`Open ${c.title}`} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
