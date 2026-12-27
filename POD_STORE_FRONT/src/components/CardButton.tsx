"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { storeApi } from "@/lib/store";
import type { Product, ProductSummary } from "@/lib/types";
import { useCart } from "./CartProvider";

type State = "" | "busy" | "added";

/** Adds one of a product to the cart. The product is asked for again first, so price and stock are current; when the choice is no longer clear, its page opens. */
export function useQuickAdd(p: ProductSummary) {
  const router = useRouter();
  const { add } = useCart();
  const [state, setState] = useState<State>("");
  const open = () => router.push(`/product/${p.listingId}`);
  const quickAdd = async (choice?: { styleColourId: number; size: string }) => {
    setState("busy");
    try {
      const full = await storeApi<Product>(`/products/${p.listingId}`);
      const buyable = full.styles.flatMap((style) => style.skus
        .filter((s) => s.stockStatus !== "out" && (!choice || (s.styleColourId === choice.styleColourId && s.size === choice.size)))
        .map((sku) => ({ style, sku })));
      if (buyable.length !== 1) { setState(""); return open(); }
      const { style, sku } = buyable[0];
      const colour = style.colours.find((c) => c.styleColourId === sku.styleColourId);
      add({ skuId: sku.skuId, listingId: p.listingId, title: full.title, productType: full.productType.name, style: style.name, colour: colour?.name, size: sku.size, price: sku.price, image: full.image, photo: colour?.image || style.image, printBox: style.printBox, qty: 1 });
      setState("added");
      setTimeout(() => setState(""), 2500);
    } catch { setState(""); open(); }
  };
  return { state, quickAdd, open };
}

// Adds a product that comes in one colour and size only; otherwise opens its page to choose.
export default function CardButton({ product: p }: { product: ProductSummary }) {
  const { state, quickAdd, open } = useQuickAdd(p);
  const single = p.colours.length === 1 && p.sizes.length === 1;
  if (!p.inStock) return <span className="card-out">Out of stock</span>;
  const label = single ? "Add to cart" : "Choose options";
  return (
    <button type="button" className="btn" disabled={state === "busy"} onClick={() => (single ? quickAdd() : open())} aria-label={`${label}: ${p.title}, ${p.productType.name}`} title={label}>
      {state === "added" ? "Added" : label}
      <span className="sr-only" aria-live="polite">{state === "added" && "Added to cart"}</span>
    </button>
  );
}
