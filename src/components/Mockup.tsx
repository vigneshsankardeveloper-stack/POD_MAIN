"use client";
// Design on a blank product photo: the artwork is fitted inside the print box (fractions 0–1 of the photo).
// rendered: a server render of the design on the photo (realistic mockup); shown when set and it loads.
// Without a photo it falls back to the artwork alone on a tinted tile.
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
}

export default function Mockup({ rendered, baseImage, printBox, art, alt, tint, className = "" }: MockupProps) {
  const [failed, setFailed] = useState<string | null>(null);
  if (rendered && failed !== rendered) {
    return (
      <div className={`mockup ${className}`}>
        <img className="mockup-base" src={rendered} alt={alt} onError={() => setFailed(rendered)} />
      </div>
    );
  }
  if (!baseImage) {
    return (
      <div className={`mockup plain ${className}`} style={tint ? { background: tint } : undefined}>
        {art ? <img src={art} alt={alt} /> : <span>{alt}</span>}
      </div>
    );
  }
  const box = printBox || { x: 0.3, y: 0.25, w: 0.4, h: 0.45 };
  return (
    <div className={`mockup ${className}`}>
      <img className="mockup-base" src={baseImage} alt="" aria-hidden="true" />
      {art && (
        <div className="mockup-area" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}>
          <img src={art} alt={alt} />
        </div>
      )}
    </div>
  );
}
