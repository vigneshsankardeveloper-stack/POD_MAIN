"use client";
// The store's own hero: a mug floats over a stone podium in a blush room, with a ring of light. A small card names it, and its round buttons put another design on it.
// The page opens with a still picture of the lotus mug; the 3D one (src/three/hero.ts) takes its place once it is ready, and can be turned by hand.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { smallArt } from "@/lib/looks";
import { rupees } from "@/lib/store";
import type { ProductSummary } from "@/lib/types";
import LineIcon from "./LineIcon";

type Hero = Awaited<ReturnType<typeof import("@/three/hero").startHero>>;

const look = (p?: ProductSummary) => ({ hex: (p?.picks.find((c) => c.isDefault) || p?.picks[0])?.hex || "#1c1c1c", art: p?.image || "/brand/lotus.png" });

export default function HeroScene({ products }: { products: ProductSummary[] }) {
  const mugs = products.filter((p) => p.productType.slug === "mug" && p.image).slice(0, 4);
  const first = mugs.find((p) => p.design === "lotus") || mugs[0]; // the still picture shows the lotus
  const [picked, setPicked] = useState<number | null>(null);
  const mug = mugs.find((p) => p.listingId === picked) || first;

  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const place = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLSpanElement>(null);
  const hero = useRef<Hero | null>(null);
  const start = useRef(look(first));
  const [live, setLive] = useState(false);

  useEffect(() => {
    let gone = false;
    import("@/three/hero")
      .then((m) => (gone ? null : m.startHero(canvas.current!, place.current!, section.current!, shade.current!, start.current)))
      .then((made) => { if (gone) made?.dispose(); else if (made) { hero.current = made; setLive(true); } })
      .catch(() => {}); // no WebGL: the still picture stays
    return () => { gone = true; hero.current?.dispose(); hero.current = null; };
  }, []);
  const pick = (p: ProductSummary) => { setPicked(p.listingId); hero.current?.show(look(p)).catch(() => {}); };

  return (
    <section ref={section} className={`scene ${live ? "live" : ""}`}>
      <div className="scene-view">
        <div className="scene-room">
          <img className="scene-back" src="/home/scene.webp" alt="" width={1536} height={1024} fetchPriority="high" />
          <span ref={shade} className="scene-shade" />
        </div>
      </div>
      <canvas ref={canvas} className="scene-3d" aria-hidden="true" />
      <div className="scene-view scene-front">
        <div className="scene-room">
          <div ref={place} className="scene-float"><img className="scene-mug" src="/hero/mug-black.webp" alt="A mug with a Shunya design" width={800} height={688} fetchPriority="high" draggable={false} /></div>
          <p className="scene-hint" aria-hidden="true">Drag to turn <b>360°</b></p>
        </div>
      </div>
      <div className="scene-text">
        <p className="eyebrow">Art • Mindfulness • You</p>
        <h1>Art you don’t <br />just see. <br />Art you <em>experience.</em></h1>
        <p>Explore the timeless beauty of Mandala art on everyday essentials.</p>
        <div className="scene-go"><a href="#collections" className="btn">Explore Collections <LineIcon name="right" size={18} /></a><Link href="/customize" className="btn btn-line">Customize yours</Link></div>
      </div>
      {mug && (
        <div className="scene-card">
          <Link href={`/product/${mug.listingId}`}>
            <span><strong>{mug.title} {mug.productType.name}</strong>{mug.price != null && rupees(mug.price)}</span>
            <i><LineIcon name="right" size={20} /></i>
          </Link>
          {live && mugs.length > 1 && (
            <div role="group" aria-label="Design on the mug">
              {mugs.map((p) => <button key={p.listingId} type="button" aria-pressed={p === mug} aria-label={p.title} title={p.title} onClick={() => pick(p)}><img src={smallArt(p.image || "")} alt="" /></button>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
