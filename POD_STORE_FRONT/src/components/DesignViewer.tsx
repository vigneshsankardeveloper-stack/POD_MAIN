"use client";
// The most popular design on everything it comes on: pick a product to see it large, choose a size and add it to the cart.
import { useState } from "react";
import { bySize, percentOff, rupees } from "@/lib/store";
import type { Product } from "@/lib/types";
import { useCart } from "./CartProvider";
import Mockup from "./Mockup";
import MockupLens from "./MockupLens";

const TINTS = ["#f1cbc9", "#f3dacd", "#f7dfae", "#e2b3b6"];
const WORDS = ["", "one way", "two ways", "three ways", "four ways", "five ways", "six ways"];
const MAX = 6;

/** Every product and colour that has something to buy. */
const choices = (products: Product[]) => products.flatMap((product) => product.styles.flatMap((style) => style.colours.map((colour) => ({
  product, style, colour,
  skus: style.skus.filter((s) => s.styleColourId === colour.styleColourId).sort((a, b) => bySize(a.size, b.size)),
})))).filter((c) => c.skus.some((s) => s.stockStatus !== "out")).slice(0, MAX);

export default function DesignViewer({ products }: { products: Product[] }) {
  const { add } = useCart();
  const [at, setAt] = useState(0);
  const [size, setSize] = useState("");
  const [ask, setAsk] = useState(false);
  const [added, setAdded] = useState(false);
  const all = choices(products);
  const now = all[at];
  if (all.length < 2 || !now) return null;
  const { product, style, colour, skus } = now;
  const sku = skus.length === 1 ? skus[0] : skus.find((s) => s.size === size);
  const shown = sku || skus.find((s) => s.stockStatus !== "out") || skus[0];
  const off = percentOff(shown);
  const label = (c: typeof now) => `${c.product.productType.name}, ${c.colour.name}`;
  const picture = (c: typeof now, alt: string) => <Mockup lazy rendered={c.colour.mockup} baseImage={c.colour.image || c.style.image} printBox={c.style.printBox} art={c.product.image} alt={alt} />;

  const pick = (i: number) => { setAt(i); setSize(""); setAsk(false); setAdded(false); };
  const addToCart = () => {
    if (!sku) return setAsk(true);
    add({ skuId: sku.skuId, listingId: product.listingId, title: product.title, productType: product.productType.name, style: style.name, colour: colour.name, size: sku.size, price: sku.price, image: product.image, photo: colour.image || style.image, printBox: style.printBox, qty: 1 });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  };

  return (
    <section className="home-block viewer" style={{ background: TINTS[at % TINTS.length] }} aria-labelledby="viewer-title">
      <div className="viewer-head">
        <h2 id="viewer-title">See the {product.title} on it</h2>
        <p>One design, {WORDS[all.length]} to use it. Pick a product to see it up close.</p>
      </div>
      <div className="viewer-buy">
        <strong className="viewer-name">{product.productType.name}</strong>
        <span>{style.name}, {colour.name}</span>
        <p className="viewer-price"><strong>{rupees(shown.price)}</strong>{shown.showMrp && <s>{rupees(shown.mrp)}</s>}{off > 0 && <b>{off}% off</b>}</p>
        {skus.length > 1 && (
          <div className="viewer-sizes" role="group" aria-label="Size">
            {skus.map((s) => <button key={s.skuId} type="button" disabled={s.stockStatus === "out"} aria-pressed={s.size === size} onClick={() => { setSize(s.size); setAsk(false); }}>{s.size}</button>)}
          </div>
        )}
        {ask && <p className="small error" role="alert">Choose a size first</p>}
        <button type="button" className="btn" onClick={addToCart} disabled={sku?.stockStatus === "out"}>{added ? "Added to cart" : "Add to cart"}</button>
        <span className="sr-only" role="status">{added && "Added to cart"}</span>
      </div>
      <div className="viewer-stage">
        {picture(now, `${product.title} on ${label(now)}`)}
        <MockupLens key={at} tint={TINTS[at % TINTS.length]} rendered={colour.mockup} baseImage={colour.image || style.image} printBox={style.printBox} art={product.image} alt={`Magnify the ${product.title} on ${label(now)}`} />
      </div>
      <div className="viewer-picks" role="group" aria-label="Choose a product">
        {all.map((c, i) => <button key={`${c.product.listingId}-${c.colour.styleColourId}`} type="button" aria-pressed={i === at} aria-label={`Show ${label(c)}`} onClick={() => pick(i)}>{picture(c, "")}</button>)}
      </div>
    </section>
  );
}
