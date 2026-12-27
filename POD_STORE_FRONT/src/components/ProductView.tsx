"use client";
// One listing, with style, colour and size pickers. The server sends it ready to read; prices and stock are asked for again here, so they are current.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCart } from "@/components/CartProvider";
import { alongside, bySize, percentOff, rupees, storeApi, whatsappLink } from "@/lib/store";
import type { Product, ProductSummary, SizeChart, Style } from "@/lib/types";
import ProductCard from "@/components/ProductCard";
import ProductStage from "@/components/ProductStage";
import Ruled from "@/components/Ruled";
import QtyStepper from "@/components/QtyStepper";
import Icon from "./Icon";
import WhatsAppMark from "./WhatsAppMark";
import WishButton from "@/components/WishButton";
import SizeChartDiagram, { productKind } from "@/components/SizeChartDiagram";

const STOCK_LABEL: Record<string, string> = { low: "Only a few left", out: "Out of stock" };
// Same columns the admin uses for each product kind (productKind: type name, else category).
const CHART_COLUMNS = {
  clothing: [{ key: "chest", label: "Chest (in)" }, { key: "length", label: "Length (in)" }],
  prints: [{ key: "finished", label: "Frame size" }, { key: "print", label: "Print size" }],
  accessories: [{ key: "dimensions", label: "Dimensions" }],
};
const parseChart = (c: Style["sizeChart"]): SizeChart => { try { return (typeof c === "string" ? JSON.parse(c) : c) || {}; } catch { return {}; } };

// The style and colour a product opens with.
const firstChoice = (p: Product) => {
  const style = p.styles.find((s) => s.productStyleId === p.defaultProductStyleId) || p.styles[0];
  return { styleId: style?.productStyleId ?? null, colourId: (style?.colours.find((c) => c.styleColourId === p.defaultStyleColourId) || style?.colours[0])?.styleColourId ?? null };
};

export default function ProductView({ start, whatsapp }: { start: Product; whatsapp: string | null }) {
  const id = start.listingId;
  const { items, add, setQty: setCartQty } = useCart();
  const router = useRouter();
  const [pageUrl, setPageUrl] = useState("");
  useEffect(() => setPageUrl(window.location.href), [id]);
  const [others, setOthers] = useState<ProductSummary[]>([]);
  const [product, setProduct] = useState<Product>(start);
  const [error, setError] = useState("");
  const [styleId, setStyleId] = useState<number | null>(firstChoice(start).styleId);
  const [colourId, setColourId] = useState<number | null>(firstChoice(start).colourId);
  const [pickedSize, setSize] = useState<string | null>(null);
  const [askSize, setAskSize] = useState(false);
  const [shared, setShared] = useState("");
  const sizes = useRef<HTMLFieldSetElement>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => { storeApi<ProductSummary[]>("/products").then(setOthers).catch(() => {}); }, []); // the page is complete without them
  useEffect(() => {
    storeApi<Product>(`/products/${id}`)
      .then(setProduct)
      .catch((e) => e.status === 404 && setError("This product isn't available.")); // else the page stays usable; the cart checks prices and stock
  }, [id]);

  const style = product.styles.find((s) => s.productStyleId === styleId);
  const skus = useMemo(() => (style?.skus.filter((s) => s.styleColourId === colourId) || []).sort((a, b) => bySize(a.size, b.size)), [style, colourId]);
  const size = pickedSize ?? (skus.length === 1 ? skus[0].size : null); // one size only: nothing to choose
  const sku = skus.find((s) => s.size === size);
  const colour = style?.colours.find((c) => c.styleColourId === colourId);

  if (error) return <section className="empty"><h1>{error}</h1><Link href="/?all=1#shop" className="btn">See all products</Link></section>;
  if (!style) return <p className="notice">This product has no sizes on sale yet. <Link href="/">Back to shop</Link></p>;

  const shown = sku || style;
  const chartCols = CHART_COLUMNS[productKind(product.productType)] || CHART_COLUMNS.accessories;
  const chart = parseChart(style.sizeChart);
  const sizeOrder = [...new Set(style.skus.map((k) => k.size))].sort(bySize);
  const chartRows = sizeOrder.map((sz) => [sz, chart[sz] || {}] as const).filter(([, v]) => chartCols.some((c) => v[c.key]));
  const guideSize = chartRows.some(([sz]) => sz === size) ? size : chartRows[0]?.[0];
  const soldOut = skus.length === 0 || skus.every((s) => s.stockStatus === "out") || sku?.stockStatus === "out";
  const off = percentOff(shown);

  const pickStyle = (s: Style) => {
    setStyleId(s.productStyleId);
    if (!s.colours.some((c) => c.styleColourId === colourId)) setColourId(s.colours[0]?.styleColourId ?? null);
    setSize(null);
  };

  const needSize = () => {
    setAskSize(true);
    sizes.current?.scrollIntoView({ block: "center" });
  };
  const addToCart = () => {
    if (!sku) return needSize();
    add({ skuId: sku.skuId, listingId: product.listingId, title: product.title, productType: product.productType.name, style: style.name, colour: colour?.name, size: sku.size, price: sku.price, image: product.image, photo: colour?.image || style.image, printBox: style.printBox, qty });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  };
  // Straight to checkout. Coming back and pressing it again must not order twice as many.
  const quickCheckout = () => {
    if (!sku) return needSize();
    const line = items.find((i) => i.listingId === product.listingId && i.skuId === sku.skuId);
    if (line) setCartQty(line, qty);
    else addToCart();
    router.push("/checkout");
  };
  const options = [product.styles.length > 1 && style.name, colour?.name, size].filter(Boolean).join(", ");
  const question = `Hi Shunya, I'd like to know more about the ${product.title} ${product.productType.name}${options ? ` (${options})` : ""}. ${pageUrl}`.trim();
  const { sameDesign, similar } = alongside(others, product);
  const siblings = others.filter((p) => p.productType.slug === product.productType.slug && p.image).slice(0, 5);

  const share = async () => {
    const data = { title: `${product.title} · Shunya`, url: window.location.href };
    try {
      if (navigator.share) return await navigator.share(data);
      await navigator.clipboard.writeText(data.url);
      setShared("Link copied");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setShared("Couldn't share. Copy the link from the address bar.");
    }
  };

  const buyLabel = soldOut ? "Out of stock" : added ? "Added to Bag" : "Add to Bag";

  return (
    <div className="product">
      <div className="product-photo">
        <ProductStage product={product} style={style} colour={colour} siblings={siblings} />
      </div>

      <div className="product-info">
        <nav className="crumbs muted small" aria-label="Breadcrumb"><Link href="/?all=1#shop">Shop</Link> / <Link href={`/?type=${product.productType.slug}#shop`}>{product.productType.name}</Link></nav>
        <h1>{product.title} <em>{product.productType.name}</em></h1>
        <div className="price big">
          {rupees(shown.price)} {shown.showMrp && <s className="muted">{rupees(shown.mrp)}</s>}
          {off > 0 && <span className="off">{off}% off</span>}
        </div>
        <p className="muted small tax">Includes all taxes</p>

        {product.styles.length > 1 && (
          <fieldset>
            <legend>Style</legend>
            <div className="chips">
              {product.styles.map((s) => (
                <button key={s.productStyleId} className={`chip ${s.productStyleId === styleId ? "on" : ""}`} onClick={() => pickStyle(s)}>{s.name}</button>
              ))}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend>Colour</legend>
          <div className="studio-colours">
            {style.colours.map((c) => <button key={c.styleColourId} type="button" aria-pressed={c.styleColourId === colourId} onClick={() => { setColourId(c.styleColourId); setSize(null); }}><i style={{ background: c.hex }} />{c.name}</button>)}
          </div>
        </fieldset>

        <fieldset ref={sizes}>
          <legend className="size-legend">
            Size
            {chartRows.length > 0 && <button type="button" className="guide-link" onClick={() => setGuideOpen(!guideOpen)} aria-expanded={guideOpen}>{guideOpen ? "Hide size guide" : "Size guide"}</button>}
          </legend>
          {guideOpen && chartRows.length > 0 && (
            <div className="size-guide">
              <SizeChartDiagram kind={productKind(product.productType)} box={style.printBox} image={colour?.image || style.image} size={guideSize} values={chart[guideSize ?? ""] || {}} />
              <table>
                <thead><tr><th>Size</th>{chartCols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {chartRows.map(([sz, v]) => (
                    <tr key={sz} className={sz === guideSize ? "on" : ""} onClick={() => setSize(sz)}><td>{sz}</td>{chartCols.map((c) => <td key={c.key}>{v[c.key] || "—"}</td>)}</tr>
                  ))}
                </tbody>
              </table>
              {productKind(product.productType) === "clothing" && <p className="muted small">Measured flat: chest is armpit to armpit × 2; length is shoulder to hem.</p>}
            </div>
          )}
          <div className="chips">
            {skus.map((s) => (
              <button key={s.skuId} disabled={s.stockStatus === "out"} className={`chip ${s.size === size ? "on" : ""}`} aria-pressed={s.size === size} onClick={() => { setSize(s.size); setAskSize(false); }}>{s.size}</button>
            ))}
          </div>
          {askSize && !sku && <p className="small error" role="alert">Choose a size first</p>}
          {sku && STOCK_LABEL[sku.stockStatus] && <p className="small warn">{STOCK_LABEL[sku.stockStatus]}</p>}
        </fieldset>

        <div className="buy">
          <QtyStepper value={qty} onChange={setQty} label="Quantity" />
          <WishButton listingId={product.listingId} title={product.title} className="wish-inline" />
          {!soldOut && <button type="button" className="btn buy-way" onClick={quickCheckout}><Icon name="round-check" size={34} />Quick Checkout</button>}
          <button type="button" className="btn btn-quiet buy-way buy-btn" disabled={soldOut} onClick={addToCart}><Icon name="round-bag" size={34} />{buyLabel}</button>
          {whatsapp && <a className="btn btn-quiet buy-way buy-ask" href={whatsappLink(whatsapp, question)} target="_blank" rel="noopener noreferrer"><WhatsAppMark />Enquire on WhatsApp</a>}
        </div>
        <p className="small ok" role="status">{added && <>Added to your bag. <Link href="/cart">View cart</Link></>}</p>
        <div className="form-links"><button type="button" className="link small" onClick={share}>Share this product</button> <a className="link small" href={`https://wa.me/?text=${encodeURIComponent(`${product.title}, ${product.productType.name} ${pageUrl}`)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a> <span className="small muted" role="status">{shared}</span></div>

        <ul className="assured">
          <li><Icon name="round-layers" size={48} />Printed after you order</li>
          <li><Icon name="round-quality" size={48} />Checked before we pack it</li>
          <li><Icon name="round-delivery" size={48} />Tracked to your door</li>
        </ul>

        {product.story && <div className="story"><h2>About this design</h2><p>{product.story}</p></div>}
        <p className="small"><Link href={`/art/${product.design}`} className="link">See this design on everything</Link></p>
        {product.tags.length > 0 && <div className="chips tags">{product.tags.map((t) => <Link key={t.slug} className="chip" href={`/?tag=${t.slug}#shop`}>{t.name}</Link>)}</div>}
      </div>

      {[["The same design on", sameDesign], ["You may also like", similar]].map(([title, rows]) => (rows as ProductSummary[]).length > 0 && (
        <section key={title as string} className="alongside"><Ruled title={title as string} /><div className="grid spaced">{(rows as ProductSummary[]).map((p) => <ProductCard key={p.listingId} product={p} />)}</div></section>
      ))}

      <div className="buy-bar">
        <strong>{rupees(shown.price * qty)}</strong>
        <button type="button" className="btn" disabled={soldOut} onClick={addToCart}><Icon name="round-bag" size={30} />{buyLabel}</button>
      </div>
    </div>
  );
}
