"use client";
// The first few pieces on the wishlist, on the profile page.
import Link from "next/link";
import { useEffect, useState } from "react";
import { rupees, storeApi } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import CardButton from "./CardButton";
import Icon from "./Icon";
import Mockup from "./Mockup";
import { useWishlist } from "./WishlistProvider";

const SHOWN = 3;

export default function SavedPieces({ onRemoved }: { onRemoved: (title: string, undo: () => void) => void }) {
  const { ids, ready, toggle } = useWishlist();
  const [products, setProducts] = useState<ProductSummary[] | null>(null);
  const [error, setError] = useState("");
  // Loaded once: taking a piece off only hides it.
  useEffect(() => {
    if (!ready) return;
    if (!ids.length) return setProducts([]);
    storeApi<ProductSummary[]>(`/products?ids=${ids.join(",")}`).then(setProducts).catch((e) => setError(e.message));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = ids.flatMap((id) => products?.find((p) => p.listingId === id) || []);

  return (
    <section id="saved" aria-labelledby="saved-title">
      <div className="section-head"><h2 id="saved-title">Saved for later</h2>{saved.length > SHOWN && <Link href="/wishlist" className="link">See all {saved.length}</Link>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      {!products && !error && <div className="skeleton" role="status" aria-label="Loading saved pieces" />}
      {products && !ids.length && <p>Nothing saved yet. Tap the heart on a piece you like and it will wait here. <Link href="/?all=1#shop" className="link">See the shop</Link></p>}
      {products && ids.length > 0 && !saved.length && <p>Your saved pieces aren&apos;t on sale right now.</p>}
      <ul className="saved">
        {saved.slice(0, SHOWN).map((p) => {
          const name = `${p.title} ${p.productType.name}`;
          return (
            <li key={p.listingId}>
              <Link href={`/product/${p.listingId}`}>
                <Mockup lazy className="thumb" rendered={p.mockupImage} baseImage={p.baseImage} printBox={p.printBox} art={p.image} alt="" />
                <strong>{name}</strong>
                <span className="muted">{p.colours.map((c) => c.name).join(" or ")}</span>
              </Link>
              <button type="button" className="saved-heart" aria-label={`Remove ${name} from saved`} onClick={() => { toggle(p.listingId); onRemoved(`${name} removed`, () => toggle(p.listingId)); }}><Icon name="wishlist-heart" size={36} /></button>
              <div>{p.price != null && <strong>{p.sizes.length > 1 && "From "}{rupees(p.price)}</strong>}<CardButton product={p} /></div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
