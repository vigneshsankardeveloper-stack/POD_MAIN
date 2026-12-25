"use client";
// Product page: one listing, with style, colour and size pickers.
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { useCart } from "@/components/CartProvider";
import { rupees, storeApi } from "@/lib/store";
import type { Product, SizeChart, Style } from "@/lib/types";
import Mockup from "@/components/Mockup";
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

export default function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { add } = useCart();
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [styleId, setStyleId] = useState<number | null>(null);
  const [colourId, setColourId] = useState<number | null>(null);
  const [size, setSize] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    storeApi<Product>(`/products/${id}`)
      .then((p) => {
        setProduct(p);
        const style = p.styles.find((s) => s.productStyleId === p.defaultProductStyleId) || p.styles[0];
        if (style) {
          setStyleId(style.productStyleId);
          setColourId((style.colours.find((c) => c.styleColourId === p.defaultStyleColourId) || style.colours[0])?.styleColourId ?? null);
        }
        document.title = `${p.seoTitle || p.title} · Shunya Store`;
      })
      .catch((e) => setError(e.status === 404 ? "This product isn't available." : e.message));
  }, [id]);

  const style = product?.styles.find((s) => s.productStyleId === styleId);
  const skus = useMemo(() => style?.skus.filter((s) => s.styleColourId === colourId) || [], [style, colourId]);
  const sku = skus.find((s) => s.size === size);
  const colour = style?.colours.find((c) => c.styleColourId === colourId);

  if (error) return <p className="notice error">{error} <Link href="/">Back to shop</Link></p>;
  if (!product) return <p className="notice">Loading…</p>;
  if (!style) return <p className="notice">This product has no sizes on sale yet. <Link href="/">Back to shop</Link></p>;

  const shown = sku || style;
  const chartCols = CHART_COLUMNS[productKind(product.productType)] || CHART_COLUMNS.accessories;
  const chart = parseChart(style.sizeChart);
  const sizeOrder = [...new Set(style.skus.map((k) => k.size))];
  const chartRows = sizeOrder.map((sz) => [sz, chart[sz] || {}] as const).filter(([, v]) => chartCols.some((c) => v[c.key]));
  const guideSize = chartRows.some(([sz]) => sz === size) ? size : chartRows[0]?.[0];
  const canAdd = sku && sku.stockStatus !== "out";

  const pickStyle = (s: Style) => {
    setStyleId(s.productStyleId);
    if (!s.colours.some((c) => c.styleColourId === colourId)) setColourId(s.colours[0]?.styleColourId ?? null);
    setSize(null);
  };

  const addToCart = () => {
    if (!sku) return;
    add({ skuId: sku.skuId, listingId: product.listingId, title: product.title, productType: product.productType.name, style: style.name, colour: colour?.name, size: sku.size, price: sku.price, image: product.image, qty });
    setAdded(true);
    setTimeout(() => setAdded(false), 2500);
  };

  return (
    <div className="product">
      <Mockup className="product-media" rendered={colour?.mockup} baseImage={colour?.image || style.image} printBox={style.printBox} art={product.image} alt={product.title} tint={colour?.hex} />

      <div className="product-info">
        <Link href="/" className="muted small">← Shop</Link>
        <div className="muted small">{product.productType.name}</div>
        <h1>{product.title}</h1>
        <div className="price big">
          {rupees(shown.price)} {shown.showMrp && <s className="muted">{rupees(shown.mrp)}</s>}
          <span className="muted small"> incl. taxes</span>
        </div>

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
          <legend>Colour{colour ? `: ${colour.name}` : ""}</legend>
          <div className="swatches">
            {style.colours.map((c) => (
              <button key={c.styleColourId} title={c.name} aria-label={c.name} aria-pressed={c.styleColourId === colourId} className={`swatch ${c.styleColourId === colourId ? "on" : ""}`} style={{ background: c.hex }} onClick={() => { setColourId(c.styleColourId); setSize(null); }} />
            ))}
          </div>
        </fieldset>

        <fieldset>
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
              <button key={s.skuId} disabled={s.stockStatus === "out"} className={`chip ${s.size === size ? "on" : ""}`} onClick={() => setSize(s.size)}>{s.size}</button>
            ))}
          </div>
          {sku && STOCK_LABEL[sku.stockStatus] && <p className="small warn">{STOCK_LABEL[sku.stockStatus]}</p>}
        </fieldset>

        <div className="buy">
          <input type="number" min={1} max={10} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} aria-label="Quantity" className="qty" />
          <button className="btn" disabled={!canAdd} onClick={addToCart}>{!sku ? "Choose a size" : canAdd ? "Add to cart" : "Out of stock"}</button>
          <WishButton listingId={product.listingId} title={product.title} className="wish-inline" />
        </div>
        {added && <p className="small ok">Added to cart. <Link href="/cart">View cart</Link></p>}

        {product.story && <div className="story"><h2>About this design</h2><p>{product.story}</p></div>}
      </div>
    </div>
  );
}
