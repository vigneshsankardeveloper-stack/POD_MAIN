"use client";

import type { Box, BoxInput, ChartRow, Row } from "@/lib/types";
import { useCallback, useEffect, useState } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import FormField from "@/components/FormField";
import Loader from "@/components/Loader";
import ImageUploadTile from "@/components/ImageUploadTile";
import PrintAreaEditor from "@/components/PrintAreaEditor";
import SizeChartDiagram, { productKind } from "@/components/SizeChartDiagram";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { rupees, toPaise, readable } from "@/lib/format";
import PageIcon from "@/components/PageIcon";

const COMMON_SIZES = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];
const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL"];
const sortSizes = (list: any) => [...list].sort((a, b) => {
  const ia = SIZE_ORDER.indexOf(String(a).toUpperCase()), ib = SIZE_ORDER.indexOf(String(b).toUpperCase());
  if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  return String(a).localeCompare(String(b), undefined, { numeric: true });
});
// Size chart columns follow the product kind (productKind: type name, else category). Saved as { [size]: { [key]: "text" } }; the store uses the same keys.
const CHART_COLUMNS: Record<string, { key: string; label: string; unit: string; example: string }[]> = {
  clothing: [
    { key: "chest", label: "Chest", unit: "inches", example: "e.g. 40" },
    { key: "length", label: "Length", unit: "inches", example: "e.g. 28" },
  ],
  prints: [
    { key: "finished", label: "Frame size", unit: "outer", example: "e.g. 30 × 40 cm" },
    { key: "print", label: "Print size", unit: "art inside", example: "e.g. 21 × 29.7 cm" },
  ],
  accessories: [{ key: "dimensions", label: "Dimensions", unit: "size / capacity", example: "e.g. 11 oz · 9.5 × 8 cm" }],
};
// One-click starting measurements (edit them after filling). Keys are sizes; only sizes this style has are filled.
const CHART_PRESETS: Record<string, { name: string; note: string; values: Record<string, ChartRow> }[]> = {
  clothing: [
    { name: "Regular fit", note: "Typical regular-fit T-shirt, inches", values: { XS: { chest: "36", length: "26" }, S: { chest: "38", length: "27" }, M: { chest: "40", length: "28" }, L: { chest: "42", length: "29" }, XL: { chest: "44", length: "30" }, "2XL": { chest: "46", length: "31" }, "3XL": { chest: "48", length: "32" } } },
    { name: "Oversized fit", note: "Typical oversized T-shirt, inches", values: { XS: { chest: "40", length: "27" }, S: { chest: "42", length: "28" }, M: { chest: "44", length: "29" }, L: { chest: "46", length: "30" }, XL: { chest: "48", length: "31" }, "2XL": { chest: "50", length: "32" }, "3XL": { chest: "52", length: "33" } } },
  ],
  prints: [
    { name: "Paper sizes", note: "Frame and visible print for A-sizes", values: { A5: { finished: "21 × 29.7 cm", print: "14.8 × 21 cm" }, A4: { finished: "30 × 40 cm", print: "21 × 29.7 cm" }, A3: { finished: "40 × 50 cm", print: "29.7 × 42 cm" }, A2: { finished: "50 × 70 cm", print: "42 × 59.4 cm" } } },
  ],
  accessories: [
    { name: "Mug sizes", note: "Common mug capacities", values: { "11 OZ": { dimensions: "11 oz · 9.5 × 8 cm" }, "15 OZ": { dimensions: "15 oz · 11.5 × 8.5 cm" } } },
  ],
};
const chartColumns = (category: string) => CHART_COLUMNS[category] || CHART_COLUMNS.accessories;
const CHART_HELP: Record<string, string> = {
  clothing: "Chest: measure across the T-shirt from armpit to armpit and double it. Length: from the top of the shoulder to the bottom hem.",
  prints: "Frame size: the outside of the frame. Print size: the visible artwork inside the frame or mount.",
  accessories: "Describe the size customers care about, like capacity and height for a mug.",
};
// Print-area sides, with a short explanation and one-click starting positions (fractions of the photo).
interface PrintSide { key: string; label: string; help: string; presets: { name: string; box: Box }[] }
const PA_VIEWS: PrintSide[] = [
  { key: "front", label: "Front", help: "The main print, used for the store preview. For a T-shirt, usually the chest.", presets: [
    { name: "Full chest", box: { x: 0.3, y: 0.25, w: 0.4, h: 0.45 } },
    { name: "Centre", box: { x: 0.33, y: 0.3, w: 0.34, h: 0.34 } },
    { name: "Left chest logo", box: { x: 0.55, y: 0.27, w: 0.12, h: 0.12 } },
    { name: "Whole photo", box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } },
  ] },
  { key: "back", label: "Back", help: "Optional print on the back. Designs only use it when you turn it on for them.", presets: [
    { name: "Full back", box: { x: 0.28, y: 0.2, w: 0.44, h: 0.5 } },
    { name: "Upper back", box: { x: 0.33, y: 0.2, w: 0.34, h: 0.15 } },
  ] },
  { key: "wrap", label: "Wrap", help: "For mugs and other round items: the band printed all the way around.", presets: [
    { name: "Mug band", box: { x: 0.1, y: 0.25, w: 0.8, h: 0.5 } },
  ] },
];
// Non-clothing products get their own help text and quick positions; clothing keeps PA_VIEWS as is.
const PA_OVERRIDES: Record<string, Record<string, Partial<PrintSide>>> = {
  accessories: {
    front: { help: "The main print, used for the store preview. For a mug, the side facing the customer.", presets: [
      { name: "Centre", box: { x: 0.33, y: 0.3, w: 0.34, h: 0.34 } },
      { name: "Large front", box: { x: 0.25, y: 0.25, w: 0.45, h: 0.45 } },
      { name: "Small logo", box: { x: 0.42, y: 0.38, w: 0.15, h: 0.15 } },
      { name: "Whole photo", box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } },
    ] },
    back: { help: "Optional print on the other side (for a mug, the side behind the handle). Designs only use it when you turn it on for them.", presets: [
      { name: "Centre", box: { x: 0.33, y: 0.3, w: 0.34, h: 0.34 } },
      { name: "Small logo", box: { x: 0.42, y: 0.38, w: 0.15, h: 0.15 } },
    ] },
  },
  prints: {
    front: { help: "The artwork area, used for the store preview. For a framed print, the visible area inside the frame.", presets: [
      { name: "Inside frame", box: { x: 0.15, y: 0.15, w: 0.7, h: 0.7 } },
      { name: "Centre", box: { x: 0.33, y: 0.3, w: 0.34, h: 0.34 } },
      { name: "Whole photo", box: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } },
    ] },
  },
};
const paViewsFor = (category: string) => {
  if (category === "clothing") return PA_VIEWS;
  const o = PA_OVERRIDES[category] || PA_OVERRIDES.accessories;
  return PA_VIEWS.map((v) => (o[v.key] ? { ...v, ...o[v.key] } : v));
};
const STOCK_LABEL: Record<string, string> = { in_stock: "In stock", low: "Low", out: "Out" };
const HEX_OK = (v: any) => /^#[0-9a-fA-F]{6}$/.test(v || "");
// Common garment colours; clicking one fills the hex (and the name when it is empty).
const PRESET_COLOURS = [
  { name: "Black", hex: "#1c1c1c" }, { name: "White", hex: "#f7f7f5" }, { name: "Grey Melange", hex: "#b5b5b0" }, { name: "Charcoal", hex: "#3a3d40" },
  { name: "Navy", hex: "#1f2a44" }, { name: "Royal Blue", hex: "#2a4d9c" }, { name: "Sky Blue", hex: "#8ec5e8" }, { name: "Bottle Green", hex: "#1f4d36" },
  { name: "Olive", hex: "#6b6b3a" }, { name: "Sage", hex: "#9caf88" }, { name: "Maroon", hex: "#6b1f2a" }, { name: "Red", hex: "#c0272d" },
  { name: "Mustard", hex: "#d4a020" }, { name: "Beige", hex: "#e3d5b8" }, { name: "Lavender", hex: "#b9a7d6" }, { name: "Baby Pink", hex: "#f4c2cc" },
];

// One style: colours, SKUs (colour × size), print spec (versioned) and print areas (doc 04 §4.1–4.2).
export default function StylePage() {
  const { id } = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { menuFor } = useSession();
  const canEdit = Boolean(menuFor(pathname)?.isWritable);
  const [style, setStyle] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [colour, setColour] = useState({ name: "", hex: "#1f2a22" });
  const [picked, setPicked] = useState<string[]>([]); // sizes chosen for "Create SKUs"
  const [extra, setExtra] = useState<Record<string, string>>({}); // size -> surcharge in ₹ (text)
  const [customSize, setCustomSize] = useState("");
  const [skuView, setSkuView] = useState("table"); // "table" | "grid"
  const [areaView, setAreaView] = useState("front");
  const [chartSize, setChartSize] = useState<string | null>(null);
  const [spec, setSpec] = useState<Row | null>(null);
  const [areas, setAreas] = useState<Record<string, BoxInput>>({});
  const [chart, setChart] = useState<Record<string, ChartRow>>({});

  const load = useCallback(() => {
    return api(`/admin/styles/${id}`)
      .then(({ data }) => {
        setStyle(data);
        const current = data.printSpecs?.[0];
        setSpec({ printMethod: current?.printMethod || "dtg", printWMm: current?.printWMm || "", printHMm: current?.printHMm || "", bleedMm: current?.bleedMm || 0, safeZoneMm: current?.safeZoneMm || 0, mirror: current?.mirror ? "true" : "false", underbaseMode: current?.underbaseMode || "rip", version: current?.version });
        const a: Record<string, BoxInput> = {};
        ["front", "back", "wrap"].forEach((view) => {
          const box = data.printAreas?.find((p: any) => p.view === view)?.defaultBox;
          a[view] = box ? { x: box.x, y: box.y, w: box.w, h: box.h } : { x: "", y: "", w: "", h: "" };
        });
        setAreas(a);
        // Size chart: per size, the finished product size (e.g. outer frame) and the printed art size.
        const sizes = [...new Set((data.skus || []).map((k: any) => k.size))];
        const saved = data.sizeChart && typeof data.sizeChart === "object" ? data.sizeChart : {};
        const cols = chartColumns(productKind(data.productType));
        setChart(Object.fromEntries(sortSizes(sizes).map((size) => [size, Object.fromEntries(cols.map((c: any) => [c.key, saved[size]?.[c.key] || ""]))])));
      })
      .catch((err) => setError(err.message));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (label: string, fn: () => Promise<any>) => {
    setBusy(true);
    try {
      const result = await fn();
      toast.success(label, result?.message || "Saved.");
      await load();
    } catch (err) {
      toast.error(`Could not ${label.toLowerCase()}`, err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="alert alert-error">{error}</div>;
  if (!style || !spec) return <div className="page-loading"><Loader size={56} /></div>;

  const existingSizes = sortSizes([...new Set(style.skus.map((k: any) => k.size))]);
  const sizeOptions = sortSizes([...new Set([...COMMON_SIZES, ...existingSizes, ...picked])]);
  const togglePick = (size: string) => setPicked((cur) => (cur.includes(size) ? cur.filter((x) => x !== size) : sortSizes([...cur, size])));
  const addCustom = () => {
    const v = customSize.trim();
    if (v && !picked.includes(v)) setPicked((cur) => sortSizes([...cur, v]));
    setCustomSize("");
  };
  const newCount = style.colours.reduce((n: any, c: any) => n + picked.filter((size) => !style.skus.some((k: any) => k.styleColourId === c.styleColourId && k.size === size)).length, 0);
  const createSkus = () =>
    run("SKUs created", () =>
      api(`/admin/styles/${id}/skus`, { method: "POST", body: { sizes: picked, surcharges: Object.fromEntries(picked.map((size) => [size, toPaise(extra[size]) || 0])) } })
    ).then(() => { setPicked([]); setExtra({}); });
  const skuAt = (styleColourId: any, size: string) => style.skus.find((k: any) => k.styleColourId === styleColourId && k.size === size);
  const activeCount = style.skus.filter((k: any) => k.isActive).length;
  const chartCols = chartColumns(productKind(style.productType));
  const photoKey = style.imageKey ? null : style.colours.find((c: any) => c.imageKey);
  const photoUrl = style.imageKey
    ? `/api/admin/styles/${id}/image?v=${encodeURIComponent(style.imageKey.split("/").pop().slice(0, 12))}`
    : photoKey ? `/api/admin/styles/${id}/colours/${photoKey.styleColourId}/image?v=${encodeURIComponent(photoKey.imageKey.split("/").pop().slice(0, 12))}` : null;
  const chartHelp = CHART_HELP[productKind(style.productType)] || CHART_HELP.accessories;
  // Front (else wrap) print area, so the measurement arrows sit around the product on the photo.
  const chartBox = (() => {
    const a = (style.printAreas || []).find((p: any) => p.view === "front" && !p.isRemoved) || (style.printAreas || []).find((p: any) => p.view === "wrap" && !p.isRemoved);
    const b = a && (typeof a.defaultBox === "string" ? JSON.parse(a.defaultBox) : a.defaultBox);
    return b ? { x: Number(b.x), y: Number(b.y), w: Number(b.w), h: Number(b.h) } : null;
  })();
  const activeChartSize = chartSize && chart[chartSize] ? chartSize : Object.keys(chart)[0];
  const chartPresets = CHART_PRESETS[productKind(style.productType)] || [];

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>{style.name}</h1>
          <p className="muted">{style.productType?.name} · {rupees(style.defaultPrice)} (MRP {rupees(style.defaultMrp)}) · cost {rupees(style.productionCost)}</p>
        </div>
        <button type="button" className="btn btn-outline btn-pill btn-icon" onClick={() => router.push("/catalog/products")}>
          <Icon name="chevron" size={17} strokeWidth={1.8} />
          Back
        </button>
      </header>

      <>
        <section className="form-section">
          <h3 className="section-title"><Icon name="box" size={19} strokeWidth={1.6} /><span>Product photos</span></h3>
          <p className="muted">
            Photos of the blank product, front view, on a plain background. The store places the design on them inside the front print area.
            Add one photo per colour; colours without a photo use the main photo. PNG, JPG or WebP, at least 400px (1200px or more looks best).
          </p>
          <div className="img-tile-grid">
            <ImageUploadTile
              label="Main photo"
              src={style.imageKey ? `/api/admin/styles/${id}/image?v=${encodeURIComponent(style.imageKey.split("/").pop().slice(0, 12))}` : null}
              uploadPath={`/admin/styles/${id}/image`}
              disabled={!canEdit}
              onDone={() => { toast.success("Main photo uploaded", "Used for colours without their own photo."); return load(); }}
              onRemove={() => run("Main photo removed", () => api(`/admin/styles/${id}/image`, { method: "DELETE" }))}
            />
            {style.colours.map((c: any) => (
              <ImageUploadTile
                key={c.styleColourId}
                label={c.name}
                swatch={c.hex}
                src={c.imageKey ? `/api/admin/styles/${id}/colours/${c.styleColourId}/image?v=${encodeURIComponent(c.imageKey.split("/").pop().slice(0, 12))}` : null}
                uploadPath={`/admin/styles/${id}/colours/${c.styleColourId}/image`}
                disabled={!canEdit}
                onDone={() => { toast.success(`${c.name} photo uploaded`, "Saved."); return load(); }}
                onRemove={() => run(`${c.name} photo removed`, () => api(`/admin/styles/${id}/colours/${c.styleColourId}/image`, { method: "DELETE" }))}
              />
            ))}
          </div>
          {style.colours.length === 0 && <p className="muted small">Add colours below to give each one its own photo.</p>}
          {!style.printAreas?.some((a: any) => a.view === "front" || a.view === "wrap") && (
            <p className="small warn-text">No front print area yet: set one under Print areas so the store knows where to place the design.</p>
          )}
        </section>

        <section className="form-section">
          <h3 className="section-title"><Icon name="tag" size={19} strokeWidth={1.6} /><span>Colours</span></h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Colour</th><th>Hex</th><th className="align-right">Options</th></tr></thead>
              <tbody>
                {style.colours.length === 0 && <tr><td colSpan={3} className="empty">No colours yet.</td></tr>}
                {style.colours.map((c: any) => (
                  <tr key={c.styleColourId}>
                    <td><span className="colour-cell"><span className="colour-dot" style={{ background: c.hex }} />{c.name}</span></td>
                    <td className="mono">{c.hex}</td>
                    <td className="align-right">
                      <button type="button" className="icon-action danger" disabled={busy || !canEdit} title="Remove colour" aria-label={`Remove ${c.name}`} onClick={async () => (await toast.confirm({ title: `Remove ${c.name}?`, message: "Its SKUs are switched off.", confirmLabel: "Remove", tone: "danger" })) && run("Colour removed", () => api(`/admin/styles/${id}/colours/${c.styleColourId}`, { method: "DELETE" }))}>
                        <Icon name="trash" size={16} strokeWidth={1.7} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="form-grid">
            <FormField id="colour-name" label="Colour name" icon="tag"><input id="colour-name" value={colour.name} onChange={(e) => setColour({ ...colour, name: e.target.value })} maxLength={40} /></FormField>
            <FormField id="colour-hex" label="Colour" hint={HEX_OK(colour.hex) ? "Pick a colour, choose a swatch below, or type a hex code" : "Use a hex code like #1f2a22"} error={colour.hex && !HEX_OK(colour.hex) ? "Use a hex code like #1f2a22" : ""}>
              <div className="hex-picker">
                <input type="color" aria-label="Pick colour" value={HEX_OK(colour.hex) ? colour.hex : "#000000"} onChange={(e) => setColour({ ...colour, hex: e.target.value })} disabled={!canEdit} />
                <input id="colour-hex" value={colour.hex} onChange={(e) => { const v = e.target.value.trim(); setColour({ ...colour, hex: v && !v.startsWith("#") ? `#${v}` : v }); }} maxLength={7} placeholder="#1f2a22" spellCheck={false} disabled={!canEdit} />
              </div>
            </FormField>
          </div>
          <div className="swatch-presets" role="group" aria-label="Common garment colours">
            {PRESET_COLOURS.map((p) => (
              <button
                key={p.hex}
                type="button"
                className={`preset-swatch${colour.hex.toLowerCase() === p.hex ? " on" : ""}`}
                style={{ background: p.hex }}
                title={`${p.name} ${p.hex}`}
                aria-label={p.name}
                disabled={!canEdit}
                onClick={() => setColour({ name: colour.name || p.name, hex: p.hex })}
              />
            ))}
          </div>
          <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !canEdit || !colour.name.trim() || !HEX_OK(colour.hex)} onClick={() => run("Colour added", () => api(`/admin/styles/${id}/colours`, { method: "POST", body: colour })).then(() => setColour({ name: "", hex: "#1f2a22" }))}>Add colour</button>
        </section>

        <section className="form-section">
          <h3 className="section-title"><Icon name="list" size={19} strokeWidth={1.6} /><span>Sizes &amp; SKUs</span></h3>
          <p className="muted">A SKU is one sellable item: a colour in a size. Pick sizes and the missing colour × size SKUs are created for every colour.</p>

          {canEdit && (
            <div className="sku-builder">
              <div className="sku-builder-row">
                <span className="sku-builder-label">Sizes</span>
                <div className="size-chips">
                  {sizeOptions.map((size) => {
                    const exists = existingSizes.includes(size);
                    const on = picked.includes(size);
                    return (
                      <button key={size} type="button" className={`size-chip${on ? " on" : ""}${exists ? " exists" : ""}`} aria-pressed={on} onClick={() => togglePick(size)} title={exists ? "Already has SKUs; picking it adds any missing colours" : ""}>
                        {size}
                        {exists && <Icon name="check" size={11} strokeWidth={3} />}
                      </button>
                    );
                  })}
                  <span className="size-custom">
                    <input value={customSize} onChange={(e) => setCustomSize(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCustom())} placeholder="Other size, e.g. 11 oz, A4" maxLength={20} aria-label="Custom size" />
                    <button type="button" className="btn btn-outline btn-sm" onClick={addCustom} disabled={!customSize.trim()}>Add</button>
                  </span>
                </div>
              </div>

              {picked.length > 0 && (
                <div className="sku-builder-row">
                  <span className="sku-builder-label">Extra price</span>
                  <div className="surcharge-grid">
                    {picked.map((size) => (
                      <label key={size} className="surcharge-cell">
                        <span>{size}</span>
                        <span className="surcharge-input"><span>+₹</span><input type="number" min={0} step="1" value={extra[size] ?? ""} placeholder="0" onChange={(e) => setExtra({ ...extra, [size]: e.target.value })} aria-label={`Extra price for ${size}`} /></span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="sku-builder-foot">
                <span className="muted small">
                  {style.colours.length === 0
                    ? "Add a colour first."
                    : picked.length === 0
                      ? "Pick one or more sizes."
                      : `${newCount} new SKU${newCount === 1 ? "" : "s"}: ${style.colours.length} colour${style.colours.length === 1 ? "" : "s"} × ${picked.length} size${picked.length === 1 ? "" : "s"}${newCount < style.colours.length * picked.length ? " (existing ones are kept)" : ""}`}
                </span>
                <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !style.colours.length || !picked.length || newCount === 0} onClick={createSkus}>Create SKUs</button>
              </div>
            </div>
          )}

          {style.skus.length === 0 ? (
            <div className="sku-empty"><Icon name="list" size={26} strokeWidth={1.5} /><span>No SKUs yet. Pick sizes above to create them.</span></div>
          ) : (
            <>
              <div className="sku-summary">
                <span><strong>{style.skus.length}</strong> SKUs</span>
                <span><strong>{activeCount}</strong> on sale</span>
                <span><strong>{style.skus.filter((k: any) => k.stockStatus === "low").length}</strong> low stock</span>
                <span><strong>{style.skus.filter((k: any) => k.stockStatus === "out").length}</strong> out of stock</span>
                <div className="view-toggle sku-legend" role="tablist" aria-label="SKU view">
                  <button type="button" role="tab" aria-selected={skuView === "table"} className={skuView === "table" ? "on" : ""} onClick={() => setSkuView("table")}><Icon name="list" size={15} /> Table</button>
                  <button type="button" role="tab" aria-selected={skuView === "grid"} className={skuView === "grid" ? "on" : ""} onClick={() => setSkuView("grid")}><Icon name="filter" size={15} /> Grid</button>
                </div>
              </div>
              {skuView === "table" && (
                <div className="table-wrap">
                  <table className="data-table sku-table">
                    <thead><tr><th>SKU</th><th>Colour</th><th>Size</th><th className="align-right">Extra price</th><th>Stock</th><th>On sale</th></tr></thead>
                    <tbody>
                      {style.colours.flatMap((c: any) =>
                        existingSizes.map((size) => skuAt(c.styleColourId, size)).filter(Boolean).map((k) => (
                          <tr key={k.skuId} className={k.isActive ? "" : "row-off"}>
                            <td><span className="sku-code">{k.skuCode}</span></td>
                            <td><span className="colour-cell"><span className="colour-dot" style={{ background: c.hex }} />{c.name}</span></td>
                            <td><strong>{k.size}</strong></td>
                            <td className="align-right">{Number(k.sizeSurcharge) > 0 ? `+${rupees(k.sizeSurcharge)}` : "—"}</td>
                            <td><span className={`stock-pill stock-${k.stockStatus}`}>{STOCK_LABEL[k.stockStatus] || k.stockStatus}</span></td>
                            <td>
                              <button type="button" className="switch-btn" disabled={busy || !canEdit} aria-pressed={k.isActive} aria-label={`${k.skuCode} on sale`} onClick={() => run(k.isActive ? "SKU switched off" : "SKU switched on", () => api(`/admin/styles/${id}/skus/${k.skuId}`, { method: "PUT", body: { isActive: !k.isActive } }))}>
                                <span className={`switch mini${k.isActive ? " on" : ""}`} aria-hidden="true"><span /></span>
                                <span className="small">{k.isActive ? "On" : "Off"}</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
              {skuView === "grid" && (
              <div className="table-wrap">
                <table className="sku-matrix">
                  <thead>
                    <tr>
                      <th>Colour</th>
                      {existingSizes.map((size) => <th key={size}>{size}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {style.colours.map((c: any) => (
                      <tr key={c.styleColourId}>
                        <th scope="row"><span className="colour-cell"><span className="colour-dot" style={{ background: c.hex }} />{c.name}</span></th>
                        {existingSizes.map((size) => {
                          const k = skuAt(c.styleColourId, size);
                          if (!k) return <td key={size} className="sku-none">—</td>;
                          return (
                            <td key={size}>
                              <button
                                type="button"
                                className={`sku-cell ${k.isActive ? "on" : "off"} stock-${k.stockStatus}`}
                                disabled={busy || !canEdit}
                                title={`${k.skuCode}\n${k.isActive ? "On sale: click to switch off" : "Switched off: click to put on sale"}`}
                                onClick={() => run(k.isActive ? "SKU switched off" : "SKU switched on", () => api(`/admin/styles/${id}/skus/${k.skuId}`, { method: "PUT", body: { isActive: !k.isActive } }))}
                              >
                                <span className={`switch mini${k.isActive ? " on" : ""}`} aria-hidden="true"><span /></span>
                                <span className="sku-code small-code">{k.skuCode}</span>
                                <span className="sku-stock">{STOCK_LABEL[k.stockStatus] || k.stockStatus}</span>
                                {Number(k.sizeSurcharge) > 0 && <span className="sku-extra">+{rupees(k.sizeSurcharge)}</span>}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </>
          )}
        </section>

        <section className="form-section">
          <h3 className="section-title"><Icon name="box" size={19} strokeWidth={1.6} /><span>Size Chart</span></h3>
          <p className="muted">
            The real measurements of each size, so customers pick the right one. Shown in the store as a “Size guide” next to the size buttons.
            Leave a size blank if you don’t have its measurements.
          </p>
          {Object.keys(chart).length === 0 ? (
            <div className="sku-empty"><Icon name="box" size={26} strokeWidth={1.5} /><span>Create SKUs first. Each size then gets a row here.</span></div>
          ) : (
            <div className="sc-layout">
              <SizeChartDiagram kind={productKind(style.productType)} box={chartBox} image={photoUrl} size={activeChartSize} values={chart[activeChartSize] || {}} />
              <div className="sc-side">
                {canEdit && chartPresets.length > 0 && (
                  <div className="pa-presets">
                    <span className="muted small">Quick fill:</span>
                    {chartPresets.map((p) => (
                      <button key={p.name} type="button" className="size-chip" onClick={() => setChart(Object.fromEntries(Object.entries(chart).map(([sz, v]) => [sz, { ...v, ...(p.values[sz.toUpperCase()] || p.values[sz] || {}) }])))} title={p.note}>{p.name}</button>
                    ))}
                  </div>
                )}
                <div className="table-wrap">
                  <table className="data-table size-chart-table">
                    <thead>
                      <tr>
                        <th>Size</th>
                        {chartCols.map((c: any) => <th key={c.key}>{c.label} <span className="muted">({c.unit})</span></th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(chart).map(([size, v]) => (
                        <tr key={size} className={size === activeChartSize ? "sc-active" : ""} onClick={() => setChartSize(size)}>
                          <td><strong>{size}</strong></td>
                          {chartCols.map((c: any) => (
                            <td key={c.key}>
                              <input className="chart-input" value={v[c.key] || ""} maxLength={40} placeholder={c.example} disabled={!canEdit} aria-label={`${size} ${c.label}`} onFocus={() => setChartSize(size)} onChange={(e) => setChart({ ...chart, [size]: { ...v, [c.key]: e.target.value } })} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted small">{chartHelp} Click a size to see it on the picture.</p>
              <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !canEdit} onClick={() => run("Size chart saved", () => api(`/admin/styles/${id}`, { method: "PUT", body: { sizeChart: chart } }))}>Save size chart</button>
              </div>
            </div>
          )}
        </section>

        <section className="form-section">
          <h3 className="section-title"><Icon name="shieldCheck" size={19} strokeWidth={1.6} /><span>Print Spec {spec.version ? `(v${spec.version})` : "(none yet)"}</span></h3>
          <p className="muted">Saving makes a new version. Orders already placed keep the version they were made with.</p>
          <div className="form-grid">
            <FormField id="method" label="Print method" icon="list"><select id="method" value={spec.printMethod} onChange={(e) => setSpec({ ...spec, printMethod: e.target.value })}>{["dtg", "sublimation", "uv", "paper"].map((m) => <option key={m} value={m}>{readable(m)}</option>)}</select></FormField>
            <FormField id="underbase" label="Underbase" icon="list"><select id="underbase" value={spec.underbaseMode} onChange={(e) => setSpec({ ...spec, underbaseMode: e.target.value })}>{["rip", "separate_layer", "none"].map((m) => <option key={m} value={m}>{readable(m)}</option>)}</select></FormField>
            <FormField id="pw" label="Print width (mm)" icon="box"><input id="pw" type="number" min={0} value={spec.printWMm} onChange={(e) => setSpec({ ...spec, printWMm: e.target.value })} /></FormField>
            <FormField id="ph" label="Print height (mm)" icon="box"><input id="ph" type="number" min={0} value={spec.printHMm} onChange={(e) => setSpec({ ...spec, printHMm: e.target.value })} /></FormField>
            <FormField id="bleed" label="Bleed (mm)" icon="box"><input id="bleed" type="number" min={0} value={spec.bleedMm} onChange={(e) => setSpec({ ...spec, bleedMm: e.target.value })} /></FormField>
            <FormField id="safe" label="Safe zone (mm)" icon="box"><input id="safe" type="number" min={0} value={spec.safeZoneMm} onChange={(e) => setSpec({ ...spec, safeZoneMm: e.target.value })} /></FormField>
            <FormField id="mirror" label="Mirror" icon="check"><select id="mirror" value={spec.mirror} onChange={(e) => setSpec({ ...spec, mirror: e.target.value })}><option value="false">No</option><option value="true">Yes (sublimation)</option></select></FormField>
          </div>
          <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !canEdit} onClick={() => run("Print spec saved", () => api(`/admin/styles/${id}/print-spec`, { method: "POST", body: { ...spec, mirror: spec.mirror === "true" } }))}>Save new version</button>
        </section>

        <section className="form-section">
          <h3 className="section-title"><Icon name="filter" size={19} strokeWidth={1.6} /><span>Print Areas</span></h3>
          <p className="muted">
            The box where the design is printed on this product. The store places the design inside it on the product photo, and production prints it there.
            Drag the box to move it and drag its corners to resize it, then save.
          </p>
          <div className="view-toggle pa-tabs" role="tablist" aria-label="Product side">
            {paViewsFor(productKind(style.productType)).map((v) => {
              const saved = style.printAreas?.some((p: any) => p.view === v.key && !p.isRemoved);
              return (
                <button key={v.key} type="button" role="tab" aria-selected={areaView === v.key} className={areaView === v.key ? "on" : ""} onClick={() => setAreaView(v.key)}>
                  {v.label}{saved && <Icon name="check" size={12} strokeWidth={3} />}
                </button>
              );
            })}
          </div>
          {(() => {
            const sides = paViewsFor(productKind(style.productType));
            const v = sides.find((x) => x.key === areaView) || sides[0];
            const a = areas[areaView];
            const set = (patch: any) => setAreas({ ...areas, [areaView]: { ...a, ...patch } });
            const pct = (k: keyof BoxInput) => (a[k] === "" || a[k] == null ? "" : Math.round(Number(a[k]) * 1000) / 10);
            const valid = (["x", "y", "w", "h"] as const).every((k) => a[k] !== "" && !Number.isNaN(Number(a[k]))) && Number(a.w) > 0 && Number(a.h) > 0 && Number(a.x) + Number(a.w) <= 1.0001 && Number(a.y) + Number(a.h) <= 1.0001;
            return (
              <div className="pa-layout">
                <PrintAreaEditor image={photoUrl} value={a} onChange={(b) => set(b)} disabled={!canEdit} label={`${v.label} print`} />
                <div className="pa-side">
                  <p className="muted small">{v.help}</p>
                  <div className="pa-fields">
                    {([["x", "From left"], ["y", "From top"], ["w", "Width"], ["h", "Height"]] as const).map(([k, label]) => (
                      <label key={k} className="pa-field">
                        <span>{label}</span>
                        <span className="surcharge-input"><input type="number" min={0} max={100} step="0.5" value={pct(k)} disabled={!canEdit} onChange={(e) => set({ [k]: e.target.value === "" ? "" : Number(e.target.value) / 100 })} aria-label={`${label} (%)`} /><span>%</span></span>
                      </label>
                    ))}
                  </div>
                  <div className="pa-presets">
                    <span className="muted small">Quick positions:</span>
                    {v.presets.map((p: any) => (
                      <button key={p.name} type="button" className="size-chip" disabled={!canEdit} onClick={() => set(p.box)}>{p.name}</button>
                    ))}
                  </div>
                  {canEdit && (
                    <div className="row-actions">
                      <button type="button" className="btn btn-primary btn-pill btn-sm" disabled={busy || !valid} onClick={() => run(`${v.label} print area saved`, () => api(`/admin/styles/${id}/print-areas/${areaView}`, { method: "PUT", body: { x: Number(a.x), y: Number(a.y), w: Number(a.w), h: Number(a.h) } }))}>Save {v.label.toLowerCase()} area</button>
                      {!valid && a.w !== "" && <span className="small error-text">The box must stay inside the photo.</span>}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </section>
      </>
    </section>
  );
}
