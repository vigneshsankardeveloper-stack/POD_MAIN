"use client";
// Home hero: the active "home hero" banners from the admin (CMS → Banners) as a slider.
// Mobile image on narrow screens, desktop image otherwise; each slide links to its Link when set.
// Without banners (or when their images do not load) it shows the store's own hero.
import Link from "next/link";
import { useEffect, useState } from "react";
import LineIcon from "./LineIcon";
import type { Banner } from "@/lib/types";

const SLIDE_MS = 6000;

export default function HeroBanners({ rows }: { rows: Banner[] }) {
  const [banners, setBanners] = useState(rows);
  const drop = (id: number) => { setIndex(0); setBanners((cur) => cur.filter((b) => b.bannerId !== id)); };
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (banners.length < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % banners.length), SLIDE_MS);
    return () => clearInterval(t);
  }, [banners, paused]);

  if (!banners.length) {
    return (
      <section className="hero">
        <img className="hero-sky" src="/hero/sky.webp" alt="" width={1920} height={1080} fetchPriority="high" />
        <img className="hero-stage" src="/classic/stage.webp" alt="A framed print, a black T-shirt on a gold rail and a black mug with the lotus design, on a round stone stage above the clouds" width={1784} height={1451} fetchPriority="high" />
        <div className="petals" aria-hidden="true">{[1, 2, 1, 2, 1, 2].map((n, i) => <img key={i} src={`/hero/petal-${n}.webp`} alt="" width={212} height={104} />)}</div>
        <div className="wrap hero-text">
          <h1>Original art on things you use every day</h1>
          <p>Every piece is printed after you order it, then checked and sent to you.</p>
          <div className="hero-links">
            <a href="#shop" className="btn btn-light">Shop the collection <LineIcon name="right" size={20} /></a>
          </div>
        </div>
        <svg className="wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 70 C 130 74 200 6 380 4 C 560 2 640 86 840 82 C 1040 78 1120 8 1270 10 C 1360 11 1400 52 1440 58 V120 H0Z" /></svg>
      </section>
    );
  }

  const go = (i: number) => setIndex((i + banners.length) % banners.length);
  return (
    <section className="banners" aria-roledescription="carousel" aria-label="Featured" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <h1 className="sr-only">Shunya: original art, printed on demand</h1>
      <div className="banners-track" style={{ transform: `translateX(-${index * 100}%)` }}>
        {banners.map((b, i) => {
          const picture = (
            <picture>
              {b.mobile && <source media="(max-width: 640px)" srcSet={b.mobile} />}
              <img src={b.desktop || b.mobile || undefined} alt={b.title} loading={i === 0 ? "eager" : "lazy"} onError={() => drop(b.bannerId)} />
            </picture>
          );
          const external = b.link && /^https?:\/\//.test(b.link);
          return (
            <div className="banner-slide" key={b.bannerId} aria-hidden={i !== index} role="group" aria-label={`${i + 1} of ${banners.length}`}>
              {!b.link ? picture : external ? <a href={b.link} tabIndex={i === index ? 0 : -1}>{picture}</a> : <Link href={b.link} tabIndex={i === index ? 0 : -1}>{picture}</Link>}
            </div>
          );
        })}
      </div>
      {banners.length > 1 && (
        <>
          <button type="button" className="banner-nav prev" onClick={() => go(index - 1)} aria-label="Previous banner">‹</button>
          <button type="button" className="banner-nav next" onClick={() => go(index + 1)} aria-label="Next banner">›</button>
          <div className="banner-dots">
            {banners.map((b, i) => <button key={b.bannerId} type="button" className={i === index ? "on" : ""} onClick={() => go(i)} aria-label={`Show banner ${i + 1}`} aria-current={i === index} />)}
          </div>
        </>
      )}
    </section>
  );
}
