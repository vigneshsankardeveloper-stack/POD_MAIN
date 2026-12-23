"use client";
import { useEffect, useState } from "react";
import type { Box, ChartRow } from "@/lib/types";

// Measurement diagram for the size chart: arrows over the product photo (or a simple outline when there is none)
// showing what each column means, with the selected size's values on the arrows.
// category: clothing | prints | accessories. values: { chest, length } / { finished, print } / { dimensions }.

interface ArrowSpec {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  value?: string;
  side?: string; // above | below | left | right
}
export type Kind = "clothing" | "prints" | "accessories";

const Arrow = ({ x1, y1, x2, y2, label, value, side = "above" }: ArrowSpec) => {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const vertical = Math.abs(x2 - x1) < Math.abs(y2 - y1);
  const text = value ? `${label}: ${value}` : label;
  const w = Math.max(64, text.length * 6.6 + 16);
  const tx = Math.max(w / 2 + 2, Math.min(398 - w / 2, vertical ? mx + (side === "left" ? -w / 2 - 10 : w / 2 + 10) : mx));
  const ty = vertical ? my : my + (side === "below" ? 20 : -20);
  return (
    <g className="scd-arrow">
      <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart="url(#scd-head)" markerEnd="url(#scd-head)" />
      <rect x={tx - w / 2} y={ty - 12} width={w} height={24} rx={12} />
      <text x={tx} y={ty + 4} textAnchor="middle">{text}</text>
    </g>
  );
};

// Simple outlines used when there is no product photo yet (400 × 400 viewBox).
const Outline = ({ category }: { category: Kind }) => {
  if (category === "clothing") {
    return <path className="scd-outline" d="M152 62 L100 78 L38 132 L70 182 L116 160 L116 362 L284 362 L284 160 L330 182 L362 132 L300 78 L248 62 Q200 104 152 62 Z" />;
  }
  if (category === "prints") {
    return (
      <g className="scd-outline">
        <rect x="90" y="50" width="220" height="300" rx="4" />
        <rect x="122" y="88" width="156" height="224" rx="2" />
      </g>
    );
  }
  return (
    <g className="scd-outline">
      <rect x="110" y="110" width="160" height="200" rx="14" />
      <path d="M270 150 Q330 150 330 210 Q330 270 270 270" fill="none" />
    </g>
  );
};

// Which layout a product gets: from its type's name first (a "Photo Frame" filed under accessories is still a
// frame), else its category.
export const productKind = (productType?: { name?: string; slug?: string; category?: string } | null): Kind => {
  const name = `${productType?.name || ""} ${productType?.slug || ""}`.toLowerCase();
  if (/shirt|tee|hoodie|sweat|top|kurta|polo|jacket/.test(name)) return "clothing";
  if (/frame|poster|print|canvas|wall art|painting/.test(name)) return "prints";
  if (/mug|cup|bottle|tumbler/.test(name)) return "accessories";
  return productType?.category === "clothing" || productType?.category === "prints" ? productType.category : "accessories";
};

const clamp = (v: number) => Math.max(10, Math.min(390, v));

// Arrows for each kind. With a print box (fractions of the photo) they are placed around the product on the
// photo; without one they use fixed positions that suit the outline drawings.
const arrowsFor = (kind: Kind, r: Box | null, values: ChartRow): ArrowSpec[] => {
  // r: the print box in the 400 × 400 viewBox, or null.
  if (kind === "clothing") {
    if (!r) return [{ x1: 118, y1: 175, x2: 282, y2: 175, label: "Chest", value: values.chest && `${values.chest}″`, side: "above" }, { x1: 300, y1: 70, x2: 300, y2: 360, label: "Length", value: values.length && `${values.length}″`, side: "left" }];
    const cy = clamp(r.y + r.h * 0.05);
    return [
      { x1: clamp(r.x - r.w * 0.2), y1: cy, x2: clamp(r.x + r.w * 1.2), y2: cy, label: "Chest", value: values.chest && `${values.chest}″`, side: "above" },
      { x1: clamp(r.x + r.w * 1.25), y1: clamp(r.y - r.h * 0.4), x2: clamp(r.x + r.w * 1.25), y2: clamp(r.y + r.h * 1.6), label: "Length", value: values.length && `${values.length}″`, side: "left" },
    ];
  }
  if (kind === "prints") {
    if (!r) return [{ x1: 90, y1: 34, x2: 310, y2: 34, label: "Frame", value: values.finished, side: "below" }, { x1: 122, y1: 330, x2: 278, y2: 330, label: "Print", value: values.print, side: "above" }];
    const fx = clamp(r.x - Math.max(14, r.w * 0.1));
    return [
      { x1: fx, y1: clamp(r.y - r.h * 0.06), x2: fx, y2: clamp(r.y + r.h * 1.06), label: "Frame", value: values.finished, side: "right" },
      { x1: clamp(r.x + 6), y1: clamp(r.y + r.h - 22), x2: clamp(r.x + r.w - 6), y2: clamp(r.y + r.h - 22), label: "Print", value: values.print, side: "above" },
    ];
  }
  if (!r) return [{ x1: 92, y1: 110, x2: 92, y2: 310, label: "Size", value: values.dimensions, side: "left" }];
  const sx = clamp(r.x - Math.max(16, r.w * 0.25));
  return [{ x1: sx, y1: clamp(r.y - r.h * 0.15), x2: sx, y2: clamp(r.y + r.h * 1.15), label: "Size", value: values.dimensions, side: sx > 120 ? "left" : "right" }];
};

// kind: clothing | prints | accessories (see productKind; a bare category also works). box: the front print area.
interface SizeChartDiagramProps {
  category?: string;
  kind?: Kind;
  image?: string | null;
  box?: Box | null;
  size?: string | null;
  values?: ChartRow;
}
export default function SizeChartDiagram({ category, kind, image, box, size, values = {} }: SizeChartDiagramProps) {
  const cat: Kind = kind || (category === "clothing" || category === "prints" ? category : "accessories");
  const [aspect, setAspect] = useState<number | null>(null);
  useEffect(() => {
    if (!image) return setAspect(null);
    const img = new Image();
    img.onload = () => setAspect(img.naturalWidth / img.naturalHeight || 1);
    img.src = image;
  }, [image]);
  // Where the photo sits inside the square viewBox (preserveAspectRatio meet), then the print box on it.
  let r: Box | null = null;
  if (image && aspect && box && box.w > 0) {
    const iw = aspect >= 1 ? 400 : 400 * aspect, ih = aspect >= 1 ? 400 / aspect : 400;
    const ix = (400 - iw) / 2, iy = (400 - ih) / 2;
    r = { x: ix + box.x * iw, y: iy + box.y * ih, w: box.w * iw, h: box.h * ih };
  }
  const arrows = arrowsFor(cat, r, values);
  return (
    <div className="scd">
      <svg viewBox="0 0 400 400" role="img" aria-label={`How ${size || "each size"} is measured`}>
        <defs>
          <marker id="scd-head" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 Z" className="scd-headfill" />
          </marker>
        </defs>
        {image ? <image href={image} x="0" y="0" width="400" height="400" preserveAspectRatio="xMidYMid meet" /> : <Outline category={cat} />}
        {(!image || aspect) && arrows.map((a) => <Arrow key={a.label} {...a} />)}
      </svg>
      {size && <span className="scd-size">Size {size}</span>}
    </div>
  );
}
