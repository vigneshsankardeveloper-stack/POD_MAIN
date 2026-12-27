"use client";
// Customize: choose a Shunya design or upload your own picture, tick the products to print it on, then add them all to the cart.
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { LOOKS, smallArt } from "@/lib/looks";
import { centred } from "@/lib/place";
import { bySize, dpiAt, rupees, storeApi } from "@/lib/store";
import type { OwnDesign, Place, Product, ProductSummary, Spot } from "@/lib/types";
import { useCart } from "./CartProvider";
import Icon from "./Icon";
import LineIcon from "./LineIcon";
import Mockup from "./Mockup";
import PlaceTool from "./PlaceTool";
import QtyStepper from "./QtyStepper";
import useShowcase from "./useShowcase";

interface Choice { on: boolean; styleId?: number; colourId?: number; size?: string; qty: number }
const NONE: Choice = { on: false, qty: 1 };
const KEY = "pod-own-v1"; // the shopper's uploads, kept in this browser
const KEEP = 4;
const MAX_MB = 25; // the back end's limit
const SHARP_DPI = 120;

const readOwn = (): OwnDesign[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]") || []; } catch { return []; } };
const saveOwn = (list: OwnDesign[]) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {} };

/** A product with this shopper's choices filled in; what they have not chosen falls back to the product's own first style and colour. */
const settle = (p: Product, c: Choice) => {
  const style = p.styles.find((s) => s.productStyleId === c.styleId) || p.styles.find((s) => s.productStyleId === p.defaultProductStyleId) || p.styles[0];
  const colour = style.colours.find((x) => x.styleColourId === c.colourId) || style.colours.find((x) => x.styleColourId === p.defaultStyleColourId) || style.colours[0];
  const skus = style.skus.filter((s) => s.styleColourId === colour?.styleColourId).sort((a, b) => bySize(a.size, b.size));
  const sku = skus.find((s) => s.size === c.size && s.stockStatus !== "out") || (skus.length === 1 && skus[0].stockStatus !== "out" ? skus[0] : undefined);
  return { style, colour, skus, sku, soldOut: skus.every((s) => s.stockStatus === "out") };
};

export default function Customizer({ products, blanks, start }: { products: ProductSummary[]; blanks: Product[]; start: string | null }) {
  const { add } = useCart();
  const designs = [...new Map(products.map((p) => [p.design, p])).values()];
  const [own, setOwn] = useState<OwnDesign[]>([]);
  // The slug of a Shunya design, or the key of an upload.
  const [picked, setPicked] = useState<string | null>(start === "own" ? null : designs.find((d) => d.design === start)?.design || designs[0]?.design || null);
  const mine = own.find((o) => o.key === picked);
  const design = designs.find((d) => d.design === picked);

  const [full, setFull] = useState<Record<string, Product[]>>({});
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [mayPrint, setMayPrint] = useState(false);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  // Where each upload sits on each product: "key:product type".
  const [places, setPlaces] = useState<Record<string, Place>>({});
  const [moving, setMoving] = useState<string | null>(null);
  const [front, setFront] = useState("mug");
  const [asked, setAsked] = useState(false);
  const [added, setAdded] = useState(0);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = readOwn();
    setOwn(saved);
    if (start === "own" && saved[0]) setPicked(saved[0].key);
  }, [start]);
  useEffect(() => {
    if (!design || full[design.design]) return;
    let stale = false;
    setError("");
    Promise.all(products.filter((p) => p.design === design.design).map((p) => storeApi<Product>(`/products/${p.listingId}`)))
      .then((rows) => !stale && setFull((cur) => ({ ...cur, [design.design]: rows })))
      .catch((e) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [design, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = Object.keys(LOOKS);
  const place = (slug: string) => order.indexOf(slug) + 1 || order.length + 1;
  const list = (mine ? blanks.flatMap((b) => (mine.listings[b.productType.slug] ? [{ ...b, listingId: mine.listings[b.productType.slug], title: "Your own design", image: mine.image }] : [])) : design ? full[design.design] || [] : [])
    .filter((p) => p.styles.length).sort((a, b) => place(a.productType.slug) - place(b.productType.slug));
  const rows = list.map((p) => {
    const slug = p.productType.slug;
    const c = choices[slug] || NONE;
    const now = settle(p, c);
    const area = (now.sku || now.skus[0])?.printMm;
    const spot: Spot | null = mine && area ? { ...(places[`${mine.key}:${slug}`] || centred(area, mine)), w: area.w, h: area.h, wrap: Boolean(now.style.wrap) } : null;
    return { p, c, slug, spot, ...now };
  });
  const chosen = rows.filter((r) => r.c.on && !r.soldOut);
  const shown = rows.find((r) => r.slug === front) || rows[0];
  const pieces = chosen.reduce((n, r) => n + r.c.qty, 0);
  const total = chosen.reduce((n, r) => n + (r.sku || r.style).price * r.c.qty, 0);
  const noSize = chosen.filter((r) => !r.sku);

  const { canvas, ready: is3d, waiting } = useShowcase({ type: shown?.slug || "", hex: shown?.colour?.hex || "#1c1c1c", art: shown?.p.image, box: shown?.style.printBox || null, spot: shown?.spot });

  const pick = (id: string) => { setPicked(id); setAdded(0); setAsked(false); };
  const change = (slug: string, part: Partial<Choice>) => {
    setChoices((cur) => ({ ...cur, [slug]: { ...(cur[slug] || NONE), ...part } }));
    setFront(slug);
    setAdded(0);
  };
  const forget = (key: string) => {
    const left = own.filter((o) => o.key !== key);
    setOwn(left);
    saveOwn(left);
    if (picked === key) pick(left[0]?.key || designs[0]?.design || "");
  };

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosenFile = e.target.files?.[0];
    e.target.value = ""; // the same file can be chosen again
    if (!chosenFile) return;
    setUploadError("");
    if (chosenFile.size > MAX_MB * 1048576) return setUploadError(`This file is over ${MAX_MB} MB. Save it a little smaller and try again.`);
    setBusy(true);
    try {
      const made = await storeApi<OwnDesign>("/own-designs", { method: "POST", body: chosenFile });
      const next = [made, ...own].slice(0, KEEP);
      setOwn(next);
      saveOwn(next);
      setMayPrint(false);
      pick(made.key);
    } catch (err) { setUploadError((err as Error).message); } finally { setBusy(false); }
  };

  const addAll = () => {
    setAsked(true);
    if (!chosen.length || noSize.length || (mine && !mayPrint)) {
      // Go to the first thing that is missing.
      requestAnimationFrame(() => document.querySelector(".make .needs")?.scrollIntoView({ block: "center" }));
      return;
    }
    for (const { p, c, style, colour, sku, spot } of chosen) {
      add({ skuId: sku!.skuId, listingId: p.listingId, title: p.title, productType: p.productType.name, style: style.name, colour: colour?.name, size: sku!.size, price: sku!.price, image: p.image, photo: colour?.image || style.image, printBox: style.printBox, qty: c.qty, own: mine?.key, spot: spot || undefined });
    }
    setAdded(pieces);
    setMoving(null);
    setAsked(false);
    setChoices((cur) => Object.fromEntries(Object.entries(cur).map(([slug, c]) => [slug, { ...c, on: false, size: undefined, qty: 1 }])));
  };

  return (
    <div className="make">
      <section className="make-designs" aria-labelledby="make-1">
        <h2 id="make-1"><b>1</b> Choose your design</h2>
        <div className="make-row" role="group" aria-label="Design">
          <button type="button" className="make-upload" onClick={() => file.current?.click()} disabled={busy} aria-describedby="make-file">
            <span>{busy ? <i className="make-wait" /> : <Icon name="gallery" size={54} />}</span>{busy ? "Uploading…" : "Upload your own"}
          </button>
          {own.map((o, i) => (
            <div key={o.key} className="make-own">
              <button type="button" aria-pressed={o.key === picked} onClick={() => pick(o.key)}><span><img src={o.image} alt="" onError={() => forget(o.key)} /></span>{own.length > 1 ? `Yours ${own.length - i}` : "Yours"}</button>
              <button type="button" className="make-forget" onClick={() => forget(o.key)} aria-label={`Remove your picture ${own.length - i}`}><LineIcon name="close" size={14} /></button>
            </div>
          ))}
          {designs.map((d) => <button key={d.design} type="button" aria-pressed={d.design === picked} onClick={() => pick(d.design)}><span>{d.image && <img src={smallArt(d.image)} alt="" />}</span>{d.title}</button>)}
        </div>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={upload} />
        <p id="make-file" className="small muted">Your own picture: PNG, JPG or WebP, up to {MAX_MB} MB and at least 800 pixels on the short side. Only you and our print team see it.</p>
        {uploadError && <p className="error" role="alert">{uploadError}</p>}
        {mine && !mine.seeThrough && <p className="make-tip">This picture has a solid background, and it will be printed too. For only the artwork, upload a PNG with a clear background.</p>}
      </section>

      <section className="make-products" aria-labelledby="make-2">
        <div className={`make-view ${is3d ? "live" : ""}`}>
          <canvas ref={canvas} role="img" aria-label={shown ? `${shown.p.title} on ${shown.p.productType.name}, in 3D` : "Preview"} hidden={!shown || (!waiting && !is3d)} />
          {shown && !is3d && <Mockup rendered={shown.colour?.mockup} baseImage={shown.colour?.image || shown.style.image} printBox={shown.style.printBox} art={shown.p.image} spot={shown.spot} alt={`${shown.p.title} on ${shown.p.productType.name}`} />}
          {!shown && <img className="make-empty" src="/home/lotus-flower.webp" alt="" />}
          {is3d && <p className="studio-hint" aria-hidden="true">Drag to turn <b>360°</b></p>}
        </div>

        <div className="make-list">
          <h2 id="make-2"><b>2</b> Choose your products</h2>
          {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={() => setAttempt(attempt + 1)}>Try again</button></p>}
          {!picked && <p className="make-tip">Upload your picture, or pick a design above. Then choose what to print it on.</p>}
          {design && !rows.length && !error && <div className="skeleton make-loading" role="status" aria-label="Loading products" />}
          {asked && !chosen.length && rows.length > 0 && <p className="error needs" role="alert">Tick at least one product.</p>}
          {rows.map(({ p, c, slug, style, colour, skus, sku, soldOut, spot }) => {
            const on = c.on && !soldOut;
            const prices = skus.map((s) => s.price);
            const dpi = mine && sku && spot ? dpiAt(spot.scale * spot.w, mine) : null;
            return (
              <article key={slug} className={`make-item ${on ? "on" : ""} ${shown?.slug === slug ? "seen" : ""}`}>
                <label className="make-head">
                  <input type="checkbox" checked={on} disabled={soldOut} onChange={(e) => change(slug, { on: e.target.checked })} />
                  <Mockup className="make-thumb" rendered={colour?.mockup} baseImage={colour?.image || style.image} printBox={style.printBox} art={p.image} spot={spot} alt="" />
                  <span><strong>{p.productType.name}</strong><small>{soldOut ? "Out of stock" : <>{!sku && new Set(prices).size > 1 && "From "}{rupees(sku?.price ?? Math.min(...prices))}</>}</small></span>
                </label>
                {!on && !soldOut && shown?.slug !== slug && <button type="button" className="link small make-see" onClick={() => setFront(slug)} aria-label={`Preview on ${p.productType.name}`}>Preview</button>}
                {on && (
                  <div className="make-picks">
                    {p.styles.length > 1 && <div className="chips" role="group" aria-label="Style">{p.styles.map((s) => <button key={s.productStyleId} type="button" className={`chip ${s === style ? "on" : ""}`} aria-pressed={s === style} onClick={() => change(slug, { styleId: s.productStyleId, size: undefined })}>{s.name}</button>)}</div>}
                    {style.colours.length > 1 && <div className="studio-colours" role="group" aria-label="Colour">{style.colours.map((x) => <button key={x.styleColourId} type="button" aria-pressed={x === colour} onClick={() => change(slug, { colourId: x.styleColourId })}><i style={{ background: x.hex }} />{x.name}</button>)}</div>}
                    <div className="chips" role="group" aria-label="Size">{skus.map((s) => <button key={s.skuId} type="button" className={`chip ${s === sku ? "on" : ""}`} aria-pressed={s === sku} disabled={s.stockStatus === "out"} onClick={() => change(slug, { size: s.size })}>{s.size}</button>)}</div>
                    {asked && !sku && <p className="small error needs" role="alert">Choose a size</p>}
                    {sku?.stockStatus === "low" && <p className="small warn">Only a few left</p>}
                    {mine && spot && <button type="button" className="make-move" aria-expanded={moving === slug} onClick={() => { setMoving(moving === slug ? null : slug); setFront(slug); }}>{moving === slug ? "Done" : "Move or resize your picture"}</button>}
                    {mine && spot && moving === slug && <PlaceTool spot={spot} art={mine} hex={slug === "frame" ? "#fffdf8" : colour?.hex || "#fff"} name={p.productType.name} onChange={(place) => { setPlaces((cur) => ({ ...cur, [`${mine.key}:${slug}`]: place })); setFront(slug); setAdded(0); }} />}
                    {dpi !== null && dpi < SHARP_DPI && <p className="small warn">Your picture may look a little soft at this size. Make it smaller, or upload a larger picture.</p>}
                    <QtyStepper value={c.qty} onChange={(qty) => change(slug, { qty })} label={`Quantity of ${p.productType.name}`} />
                  </div>
                )}
              </article>
            );
          })}
          {mine && (
            <label className={`make-right ${asked && !mayPrint ? "needs" : ""}`}>
              <input type="checkbox" checked={mayPrint} onChange={(e) => setMayPrint(e.target.checked)} />
              <span>This picture is mine, or I have permission to print it.{asked && !mayPrint && <em className="error" role="alert"> Please tick this to go on.</em>}</span>
            </label>
          )}
        </div>
      </section>

      <div className="make-bar">
        <p aria-live="polite">{added ? <><strong>{added} {added === 1 ? "piece" : "pieces"} added to your cart</strong><small>Pick another size or design to add more.</small></> : <><strong>{pieces ? rupees(total) : "Nothing chosen yet"}</strong><small>{pieces ? `${pieces} ${pieces === 1 ? "piece" : "pieces"}, taxes included` : "Tick the products you want."}</small></>}</p>
        {added ? <Link href="/cart" className="btn">View cart <LineIcon name="right" size={18} /></Link> : <button type="button" className="btn" onClick={addAll} disabled={!rows.length}>Add to cart</button>}
      </div>
    </div>
  );
}
