"use client";
// Popular pieces in an endless row that moves on by itself. The piece in the middle faces the shopper and is the largest; the others turn away (home.css).
// The pieces are drawn three times. The row rests in the middle copy: once it stops in the first or the last one, it jumps to the same piece in the middle, which looks the same.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ProductSummary } from "@/lib/types";
import LineIcon from "./LineIcon";
import PieceCard from "./PieceCard";

const WAIT = 2600; // ms between two moves
const MIN = 4; // fewer pieces than this stand still, once each

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** children: shown between the two arrows */
export default function PieceRow({ products, children }: { products: ProductSummary[]; children?: ReactNode }) {
  const row = useRef<HTMLUListElement>(null);
  const aim = useRef<number | null>(null); // where the row is moving to, so quick presses add up
  const held = useRef(false); // the shopper is pointing at the row, touching it or using it with the keyboard
  const [playing, setPlaying] = useState(true);
  const count = products.length;
  const loops = count >= MIN;

  const step = (el: HTMLUListElement) => (el.children.length > 1 ? (el.children[1] as HTMLElement).offsetLeft - (el.children[0] as HTMLElement).offsetLeft : 1);
  const jump = (el: HTMLUListElement, index: number) => el.scrollTo({ left: index * step(el), behavior: "instant" });

  const slide = useCallback((by: number) => {
    const el = row.current;
    if (!el) return;
    const last = el.children.length - 1;
    const next = (aim.current ?? Math.round(el.scrollLeft / step(el))) + by;
    aim.current = loops ? Math.min(last, Math.max(0, next)) : (next + count) % count;
    el.scrollTo({ left: aim.current * step(el), behavior: calm() ? "instant" : "smooth" });
  }, [count, loops]);

  useEffect(() => {
    const el = row.current;
    if (!el || !count) return;
    jump(el, loops ? count : Math.floor((count - 1) / 2));
    // The copies are there to look at and to click; the keyboard and screen readers meet each piece once.
    el.querySelectorAll<HTMLElement>("[aria-hidden] a, [aria-hidden] button").forEach((x) => { x.tabIndex = -1; });
    let timer = 0;
    const settle = () => {
      aim.current = null;
      const index = Math.round(el.scrollLeft / step(el));
      if (loops && (index < count || index >= 2 * count)) jump(el, count + (index % count));
    };
    const moved = () => { clearTimeout(timer); timer = window.setTimeout(settle, 140); };
    el.addEventListener("scroll", moved, { passive: true });
    return () => { clearTimeout(timer); el.removeEventListener("scroll", moved); };
  }, [count, loops]);

  useEffect(() => {
    const el = row.current;
    if (!el || !loops || !playing || calm()) return;
    let seen = false;
    const watch = new IntersectionObserver((all) => { seen = all[all.length - 1].isIntersecting; }, { threshold: 0.4 });
    watch.observe(el);
    const timer = setInterval(() => { if (seen && !held.current && !document.hidden) slide(1); }, WAIT);
    return () => { clearInterval(timer); watch.disconnect(); };
  }, [loops, playing, slide]);

  if (!count) return null;
  const hold = (on: boolean) => () => { held.current = on; };
  return (
    <>
      <ul className="pieces" ref={row} onPointerEnter={hold(true)} onPointerLeave={hold(false)} onPointerCancel={hold(false)} onTouchStart={hold(true)} onTouchEnd={hold(false)}
        onFocus={(e) => { if (e.target.matches(":focus-visible")) held.current = true; }} onBlur={hold(false)}>
        {(loops ? [0, 1, 2] : [1]).flatMap((copy) => products.map((p) => <li key={`${copy}-${p.listingId}`} aria-hidden={copy !== 1 || undefined}><PieceCard product={p} /></li>))}
      </ul>
      {count > 1 && (
        <div className="piece-turn">
          <button type="button" className="back" aria-label="Previous piece" onClick={() => slide(-1)}><LineIcon name="right" /></button>
          {children}
          <button type="button" aria-label="Next piece" onClick={() => slide(1)}><LineIcon name="right" /></button>
          {loops && <button type="button" className="hold" aria-label={playing ? "Stop the row moving" : "Let the row move"} onClick={() => setPlaying(!playing)}><LineIcon name={playing ? "pause" : "play"} /></button>}
        </div>
      )}
    </>
  );
}
