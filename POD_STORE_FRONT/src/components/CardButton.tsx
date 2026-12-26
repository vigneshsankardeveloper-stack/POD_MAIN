"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { storeApi } from "@/lib/store";
import type { Product, ProductSummary } from "@/lib/types";
import { useCart } from "./CartProvider";
import Icon from "./Icon";

// Adds a product that comes in one colour and size only; otherwise opens its page to choose.
// wide: a button with words instead of the round one.
export default function CardButton({ product: p, wide }: { product: ProductSummary; wide?: boolean }) {
  const router = useRouter();
  const { add } = useCart();
  const [state, setState] = useState<"" | "busy" | "added">("");
  const single = p.colours.length === 1 && p.sizes.length === 1;
  const press = async () => {
    if (!single) return router.push(`/product/${p.listingId}`);
    setState("busy");
    try {
      const full = await storeApi<Product>(`/products/${p.listingId}`);
      const buyable = full.styles.flatMap((style) => style.skus.filter((s) => s.stockStatus !== "out").map((sku) => ({ style, sku })));
      if (buyable.length !== 1) return router.push(`/product/${p.listingId}`);
      const { style, sku } = buyable[0];
      const colour = style.colours.find((c) => c.styleColourId === sku.styleColourId);
      add({ skuId: sku.skuId, listingId: p.listingId, title: full.title, productType: full.productType.name, style: style.name, colour: colour?.name, size: sku.size, price: sku.price, image: full.image, photo: colour?.image || style.image, printBox: style.printBox, qty: 1 });
      setState("added");
      setTimeout(() => setState(""), 2500);
    } catch { router.push(`/product/${p.listingId}`); }
  };
  if (!p.inStock) return <span className="card-out">Out of stock</span>;
  const label = single ? "Add to cart" : "Choose options";
  return (
    <button type="button" className={wide ? "btn" : "card-btn"} disabled={state === "busy"} onClick={press} aria-label={`${label}: ${p.title}, ${p.productType.name}`} title={label}>
      {wide ? (state === "added" ? "Added" : label) : <Icon name={state === "added" ? "round-check" : "round-bag"} size={44} />}
      <span className="sr-only" aria-live="polite">{state === "added" && "Added to cart"}</span>
    </button>
  );
}
