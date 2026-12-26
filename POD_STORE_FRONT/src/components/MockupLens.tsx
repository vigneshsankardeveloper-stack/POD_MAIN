"use client";
// A magnifier over the viewer's Mockup: draws the photo and the artwork as one picture for the lens to enlarge.
import { useEffect, useRef, useState } from "react";
import type { Box } from "@/lib/types";
import FocusLens from "./FocusLens";

const SIDE = 1600;
const load = (src: string) => new Promise<HTMLImageElement>((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = fail;
  img.src = src;
});

/** Same fitting as object-fit: contain. */
function contain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const [iw, ih] = [img.naturalWidth * k, img.naturalHeight * k];
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

interface LensProps { rendered?: string | null; baseImage?: string | null; printBox?: Box | null; art?: string | null; tint: string; alt: string }

export default function MockupLens({ rendered, baseImage, printBox, art, tint, alt }: LensProps) {
  const [src, setSrc] = useState("");
  const mark = useRef<HTMLSpanElement>(null);
  const photo = rendered || baseImage;

  useEffect(() => {
    if (!photo || !mark.current) return;
    let url = "";
    let gone = false;
    const draw = async () => {
      const [base, print] = await Promise.all([load(photo), rendered || !art ? null : load(art)]);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SIDE;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      // the stage behind the product: its tint and pale circle (500 of 560 px, see .viewer-stage)
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, SIDE, SIDE);
      ctx.fillStyle = "rgb(255 255 255 / 0.42)";
      ctx.beginPath();
      ctx.arc(SIDE / 2, SIDE / 2, (SIDE / 2) * (500 / 560), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "multiply";
      contain(ctx, base, 0, 0, SIDE, SIDE);
      ctx.globalCompositeOperation = "source-over";
      const box = printBox || { x: 0.3, y: 0.25, w: 0.4, h: 0.45 };
      if (print) contain(ctx, print, box.x * SIDE, box.y * SIDE, box.w * SIDE, box.h * SIDE);
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
      if (!blob || gone) return;
      url = URL.createObjectURL(blob);
      setSrc(url);
    };
    // only when the section comes near; if a picture fails there is simply no magnifier
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      draw().catch(() => {});
    }, { rootMargin: "300px" });
    near.observe(mark.current);
    return () => { gone = true; near.disconnect(); if (url) URL.revokeObjectURL(url); };
  }, [photo, rendered, art, printBox, tint]);

  return src ? <FocusLens src={src} alt={alt} diameter={200} zoom={2.4} dispersion={0.2} /> : <span ref={mark} aria-hidden="true" />;
}
