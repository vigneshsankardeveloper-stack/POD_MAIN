"use client";
// A product in the shop grid and on the wishlist: photo, sizes to tap, a line about the design, price and Add to Cart.
import Link from "next/link";
import { useState } from "react";
import { bySize, percentOff, rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import { useQuickAdd } from "./CardButton";
import Icon from "./Icon";
import Mockup from "./Mockup";
import WishButton from "./WishButton";

export default function ProductCard({ product: p }: { product: ProductSummary }) {
  const { state, quickAdd, open } = useQuickAdd(p);
  const [colourId, setColourId] = useState((p.picks.find((c) => c.isDefault) || p.picks[0])?.styleColourId);
  const [size, setSize] = useState("");
  const [ask, setAsk] = useState(false); // Add to Cart was pressed before a size was chosen
  const colour = p.picks.find((c) => c.styleColourId === colourId);
  const sizes = [...(colour?.sizes || [])].sort((a, b) => bySize(a.size, b.size));
  const chosen = sizes.length === 1 ? sizes[0] : sizes.find((s) => s.size === size);
  const cheapest = sizes.length ? sizes.reduce((a, b) => (b.price < a.price ? b : a)) : p;
  const price = chosen || cheapest;
  const varies = !chosen && sizes.some((s) => s.price !== price.price);
  const off = percentOff(price);
  const name = `${p.title} ${p.productType.name}`;
  const press = () => {
    if (!colour) return open();
    if (!chosen) return setAsk(true);
    quickAdd({ styleColourId: colour.styleColourId, size: chosen.size });
  };
  return (
    <article className="card product-card">
      <Link href={`/product/${p.listingId}`} className="card-photo">
        <span className="card-zoom"><Mockup key={colourId} lazy className="thumb" rendered={colour ? colour.mockupImage : p.mockupImage} baseImage={colour ? colour.baseImage : p.baseImage} printBox={p.printBox} art={p.image} alt="" /></span>
        <span className="card-title">{name}</span>
      </Link>
      {off > 0 && <span className="card-off">{off}% off</span>}
      {p.picks.length > 1 && (
        <div className="card-picks" role="group" aria-label={`Colour of ${name}`}>
          {p.picks.map((c) => (
            <button key={c.styleColourId} type="button" aria-pressed={c.styleColourId === colourId} onClick={() => setColourId(c.styleColourId)}>
              <i style={{ background: c.hex }} />{c.name}
            </button>
          ))}
        </div>
      )}
      {sizes.length > 0 && (p.picks.length === 1 || sizes.length > 1) && (
        <div className={`card-picks${ask && !chosen ? " ask" : ""}`} role="group" aria-label={`Size of ${name}`}>
          {sizes.map((s) => (
            <button key={s.size} type="button" aria-pressed={s === chosen} onClick={() => { setSize(s.size); setAsk(false); }}>{s.size}</button>
          ))}
        </div>
      )}
      <p className="card-ask" role="status">{ask && !chosen && "Choose a size first"}</p>
      {p.story && <p className="card-story">{p.story}</p>}
      <div className="card-buy">
        <div className="card-price">
          {price.price != null && <strong>{varies && <small>From </small>}{rupees(price.price)}</strong>}
          {price.showMrp && off > 0 && <s>{rupees(price.mrp)}</s>}
        </div>
        {p.inStock ? (
          <button type="button" className="btn card-add" disabled={state === "busy"} onClick={press} aria-label={`${colour ? "Add to cart" : "Choose options"}: ${name}`}>
            <Icon name={state === "added" ? "round-check" : "cart"} size={30} />
            {state === "added" ? "Added" : colour ? "Add to Cart" : "Options"}
          </button>
        ) : <span className="card-out">Out of stock</span>}
        <span className="sr-only" aria-live="polite">{state === "added" && `${name} added to cart`}</span>
      </div>
      <WishButton listingId={p.listingId} title={p.title} />
    </article>
  );
}
