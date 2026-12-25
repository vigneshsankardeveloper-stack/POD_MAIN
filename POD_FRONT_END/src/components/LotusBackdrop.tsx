"use client";

import type { Row } from "@/lib/types";
import { useEffect, useState, type CSSProperties } from "react";

const PETAL = "M12 1C17 7 17.5 16 12 23C6.5 16 7 7 12 1z";
const VEIN = "M12 4V20";

// Small seeded random, so the scatter is stable while you move between pages.
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const makePetals = (seed: number, count: any) => {
  const random = seeded(seed);
  return Array.from({ length: count }, (_, i) => ({
    id: i,
    left: random() * 100, // % of the viewport
    top: random() * 100,
    size: 14 + random() * 34, // px
    rotate: random() * 360,
    opacity: 0.12 + random() * 0.2,
    duration: 18 + random() * 16, // s per drift cycle
    delay: -random() * 24, // start mid-drift
    tone: (() => { const t = random(); return t < 0.5 ? "rose" : t < 0.8 ? "blush" : "sage"; })(), // lotus petals with a few leaves
  }));
};

// Fixed, decorative layer behind every admin page: lotus-tinted gradient plus random drifting petals.
// contained: fills its positioned parent (e.g. a drawer) instead of the viewport.
export default function LotusBackdrop({ contained = false, count = 18 }: { contained?: boolean; count?: number }) {
  const [petals, setPetals] = useState<Row[]>([]);

  // A new scatter per visit (random seed, made on the client only, so server and client HTML match).
  useEffect(() => {
    setPetals(makePetals(Math.floor(Math.random() * 2147483646) + 1, count));
  }, [count]);

  return (
    <div className={`lotus-backdrop${contained ? " contained" : ""}`} aria-hidden="true">
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <defs>
          <linearGradient id="petal-rose" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4b6c2" />
            <stop offset="1" stopColor="#c24d70" />
          </linearGradient>
          <linearGradient id="petal-blush" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fbe6eb" />
            <stop offset="1" stopColor="#f4b6c2" />
          </linearGradient>
          <linearGradient id="petal-sage" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dfe9da" />
            <stop offset="1" stopColor="#7c9674" />
          </linearGradient>
        </defs>
      </svg>
      {petals.map((p) => (
        <span
          key={p.id}
          className="petal"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: p.size,
            height: p.size,
            opacity: p.opacity,
            "--rotate": `${p.rotate}deg`,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
          } as CSSProperties}
        >
          <svg viewBox="0 0 24 24" width="100%" height="100%">
            <path d={PETAL} fill={`url(#petal-${p.tone})`} />
            <path d={VEIN} stroke="#fff" strokeWidth="0.6" strokeLinecap="round" opacity="0.6" />
          </svg>
        </span>
      ))}
    </div>
  );
}
