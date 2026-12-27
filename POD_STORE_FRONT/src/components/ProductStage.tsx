"use client";
// The picture side of a product page: the piece on a round stage in 3D, or its photo. The round buttons open the same product with another design.
import Link from "next/link";
import { useState } from "react";
import { smallArt } from "@/lib/looks";
import type { Product, ProductSummary, Style } from "@/lib/types";
import Mockup from "./Mockup";
import useShowcase from "./useShowcase";

interface Props { product: Product; style: Style; colour?: Style["colours"][number]; siblings: ProductSummary[] }

export default function ProductStage({ product, style, colour, siblings }: Props) {
  const [photo, setPhoto] = useState(false);
  const { canvas, ready, waiting } = useShowcase({ type: product.productType.slug, hex: colour?.hex || "#1c1c1c", art: product.image, box: style.printBox || null });
  const live = ready && !photo;
  const name = `${product.title} ${product.productType.name}`;
  return (
    <div className={`stage ${live ? "live" : ""}`}>
      <canvas ref={canvas} role="img" aria-label={`${name}${colour ? ` in ${colour.name}` : ""}, in 3D`} hidden={!waiting && !live} />
      {!live && <Mockup className="product-media" rendered={colour?.mockup} baseImage={colour?.image || style.image} printBox={style.printBox} art={product.image} alt={name} tint={colour?.hex} />}
      {ready && (
        <div className="stage-views" role="group" aria-label="View">
          <button type="button" aria-pressed={live} onClick={() => setPhoto(false)}>3D view</button>
          <button type="button" aria-pressed={!live} onClick={() => setPhoto(true)}>Photo</button>
        </div>
      )}
      {siblings.length > 1 && (
        <nav className="stage-designs" aria-label={`${product.productType.name} designs`}>
          {siblings.map((p) => <Link key={p.listingId} href={`/product/${p.listingId}`} scroll={false} title={p.title} aria-label={p.title} aria-current={p.listingId === product.listingId ? "page" : undefined}><img src={smallArt(p.image || "")} alt="" /></Link>)}
        </nav>
      )}
      {live && <p className="studio-hint" aria-hidden="true">Drag to turn <b>360°</b></p>}
    </div>
  );
}
