"use client";
// Home hero: the active "home hero" banners from the admin (CMS → Banners) as a slider.
// Mobile image on narrow screens, desktop image otherwise; each slide links to its Link when set.
// Without banners (or when their images do not load) it shows the store's own hero.
import Link from "next/link";
import { useEffect, useState } from "react";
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
      <section className="lead">
        <div className="lead-photo"><img src="/home/desk.webp" alt="A black mug with the lotus design on a sunlit desk" width={1600} height={1600} fetchPriority="high" /></div>
        <div className="lead-text">
          <h1>Original art <br />for every day</h1>
          <p>Every piece is printed after you order it, then checked and sent to you.</p>
          <a href="#shop" className="btn">Shop the collection</a>
        </div>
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
