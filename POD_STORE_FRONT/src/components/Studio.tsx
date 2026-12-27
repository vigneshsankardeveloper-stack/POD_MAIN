"use client";
// "Customize Your Art": choose a design, a product and a colour, turn it in 3D (src/three/showcase.ts), then open that very product. Everything shown is on sale.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LOOKS, onePerType, smallArt } from "@/lib/looks";
import { rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import LineIcon from "./LineIcon";
import Mockup from "./Mockup";
import useShowcase from "./useShowcase";

export default function Studio({ products }: { products: ProductSummary[] }) {
  const types = onePerType(products).map((p) => p.productType);
  const [slug, setSlug] = useState("mug");
  const type = types.find((t) => t.slug === slug) || types[0];
  const designs = products.filter((p) => p.productType.slug === type?.slug);
  const [design, setDesign] = useState(designs[0]?.design);
  const [colour, setColour] = useState("");
  const piece = designs.find((p) => p.design === design) || designs[0];
  const pick = piece?.picks.find((c) => c.name === colour) || piece?.picks.find((c) => c.isDefault) || piece?.picks[0];

  const { canvas, ready: is3d, waiting } = useShowcase({ type: type?.slug || "", hex: pick?.hex || "#1c1c1c", art: piece?.image, box: piece?.printBox || null });

  // While this section is in the middle of the screen, the menu bar marks Customize (home.css).
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!section.current) return;
    const mark = (on: boolean) => { if (on) document.body.dataset.at = "customize"; else delete document.body.dataset.at; };
    const seen = new IntersectionObserver((entries) => mark(entries[entries.length - 1].isIntersecting), { rootMargin: "-50% 0px -49% 0px" });
    seen.observe(section.current);
    return () => { seen.disconnect(); mark(false); };
  }, []);

  if (!piece || !type) return null;
  const prices = (pick?.sizes || []).map((s) => s.price);
  const price = prices.length ? Math.min(...prices) : piece.price;
  const kind = type.name.toLowerCase().replace("t-shirt", "T-shirt");
  return (
    <section ref={section} id="customize" className="home-block studio" aria-labelledby="studio-title">
      <div className="studio-words">
        <p className="eyebrow">Interactive experience</p>
        <h2 id="studio-title">Customize <br />Your Art</h2>
        <p>Choose your favourite design and see it come to life on your product.</p>
        <div className="studio-designs" role="group" aria-label="Design">
          {designs.slice(0, 6).map((p) => <button key={p.listingId} type="button" aria-pressed={p === piece} onClick={() => setDesign(p.design)}><span>{p.image && <img src={smallArt(p.image)} alt="" loading="lazy" />}</span>{p.title}</button>)}
        </div>
      </div>
      <div className={`studio-view ${is3d ? "live" : ""}`}>
        <canvas ref={canvas} role="img" aria-label={`${piece.title} on a ${kind}, in 3D`} hidden={!waiting && !is3d} />
        {!is3d && <Mockup rendered={pick?.mockupImage} baseImage={pick?.baseImage || piece.baseImage} printBox={piece.printBox} art={piece.image} alt={`${piece.title} on a ${kind}`} lazy />}
        {is3d && <p className="studio-hint" aria-hidden="true">Drag to turn <b>360°</b></p>}
      </div>
      <div className="studio-card">
        <div className="studio-types" role="group" aria-label="Product">
          {types.map((t) => <button key={t.slug} type="button" aria-pressed={t === type} onClick={() => { setSlug(t.slug); setColour(""); }}>{LOOKS[t.slug]?.art && <img src={LOOKS[t.slug].art} alt="" loading="lazy" />}{LOOKS[t.slug]?.many || t.name}</button>)}
        </div>
        <p className="studio-name" aria-live="polite"><strong>{piece.title} {type.name}</strong>{price != null && <span>{new Set(prices).size > 1 && "From "}{rupees(price)}</span>}</p>
        {piece.picks.length > 1 && (
          <div className="studio-colours" role="group" aria-label="Colour">
            {piece.picks.map((c) => <button key={c.styleColourId} type="button" aria-pressed={c === pick} onClick={() => setColour(c.name)}><i style={{ background: c.hex }} />{c.name}</button>)}
          </div>
        )}
        <Link href={`/product/${piece.listingId}`} className="btn">See this {kind} <LineIcon name="right" size={18} /></Link>
      </div>
    </section>
  );
}
