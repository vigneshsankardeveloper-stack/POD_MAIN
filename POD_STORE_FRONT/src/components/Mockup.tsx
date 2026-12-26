"use client";
// Design on a blank product photo: the artwork is fitted inside the print box (fractions 0–1 of the photo).
// rendered: a server render of the design on the photo (realistic mockup); shown when set and it loads.
// Without a photo (or when it does not load) it falls back to the artwork alone on a tinted tile, then to an icon.
import { useState } from "react";
import type { Box } from "@/lib/types";

interface MockupProps {
  rendered?: string | null;
  baseImage?: string | null;
  printBox?: Box | null;
  art?: string | null;
  alt: string;
  tint?: string;
  className?: string;
  /** far down the page: load the pictures when they come near */
  lazy?: boolean;
}

export default function Mockup({ rendered, baseImage, printBox, art, alt, tint, className = "", lazy }: MockupProps) {
  const [failed, setFailed] = useState<string[]>([]);
  const ok = (src?: string | null): src is string => Boolean(src) && !failed.includes(src as string);
  const fail = (src: string) => () => setFailed((cur) => [...cur, src]);
  if (ok(rendered)) {
    return (
      <div className={`mockup ${className}`}>
        <img className="mockup-base" src={rendered} alt={alt} loading={lazy ? "lazy" : undefined} onError={fail(rendered)} />
      </div>
    );
  }
  if (!ok(baseImage)) {
    return (
      <div className={`mockup plain ${className}`} style={tint ? { background: tint } : undefined}>
        {ok(art) ? <img src={art} alt={alt} loading={lazy ? "lazy" : undefined} onError={fail(art)} /> : (
          <svg role="img" aria-label={`${alt}: photo coming soon`} width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#8b9385" strokeWidth="1.2" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M4 18l5-5 4 4 3-3 4 4" /></svg>
        )}
      </div>
    );
  }
  const box = printBox || { x: 0.3, y: 0.25, w: 0.4, h: 0.45 };
  return (
    <div className={`mockup ${className}`}>
      <img className="mockup-base" src={baseImage} alt="" aria-hidden="true" loading={lazy ? "lazy" : undefined} onError={fail(baseImage)} />
      {ok(art) && (
        <div className="mockup-area" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}>
          <img src={art} alt={alt} loading={lazy ? "lazy" : undefined} onError={fail(art)} />
        </div>
      )}
    </div>
  );
}
