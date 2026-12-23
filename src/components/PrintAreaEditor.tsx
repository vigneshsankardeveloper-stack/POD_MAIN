"use client";
// Visual print-area editor: drag the box to move it, drag a corner to resize it, over the product photo.
// value / onChange use fractions of the image (0–1): { x, y, w, h } = left, top, width, height.
import type { Box, BoxInput } from "@/lib/types";
import { useRef } from "react";

const MIN = 0.05;
const clamp = (v: any, lo: any, hi: any) => Math.min(hi, Math.max(lo, v));
const round = (v: any) => Math.round(v * 1000) / 1000;

interface PrintAreaEditorProps {
  image?: string | null;
  value: BoxInput;
  onChange: (box: Box) => void;
  disabled?: boolean;
  label?: string;
}

export default function PrintAreaEditor({ image, value, onChange, disabled, label = "Print area" }: PrintAreaEditorProps) {
  const stage = useRef<HTMLDivElement>(null);
  const box = {
    x: Number(value.x) || 0,
    y: Number(value.y) || 0,
    w: Number(value.w) || 0,
    h: Number(value.h) || 0,
  };

  // mode: "move" or a corner "nw" | "ne" | "sw" | "se"
  const start = (mode: any) => (e: any) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = stage.current!.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const b0 = { ...box };
    const move = (ev: any) => {
      const dx = (ev.clientX - sx) / rect.width, dy = (ev.clientY - sy) / rect.height;
      let { x, y, w, h } = b0;
      if (mode === "move") {
        x = clamp(b0.x + dx, 0, 1 - b0.w);
        y = clamp(b0.y + dy, 0, 1 - b0.h);
      } else {
        if (mode.includes("w")) { x = clamp(b0.x + dx, 0, b0.x + b0.w - MIN); w = b0.x + b0.w - x; }
        if (mode.includes("e")) { w = clamp(b0.w + dx, MIN, 1 - b0.x); }
        if (mode.includes("n")) { y = clamp(b0.y + dy, 0, b0.y + b0.h - MIN); h = b0.y + b0.h - y; }
        if (mode.includes("s")) { h = clamp(b0.h + dy, MIN, 1 - b0.y); }
      }
      onChange({ x: round(x), y: round(y), w: round(w), h: round(h) });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Click an empty spot (when no box yet) to drop a default-sized box there.
  const place = (e: any) => {
    if (disabled || box.w > 0) return;
    const rect = stage.current!.getBoundingClientRect();
    const cx = (e.clientX - rect.left) / rect.width, cy = (e.clientY - rect.top) / rect.height;
    const w = 0.4, h = 0.45;
    onChange({ x: round(clamp(cx - w / 2, 0, 1 - w)), y: round(clamp(cy - h / 2, 0, 1 - h)), w, h });
  };

  return (
    <div ref={stage} className={`pa-stage${disabled ? " disabled" : ""}${image ? "" : " no-image"}`} onPointerDown={place}>
      {image ? <img src={image} alt="" draggable={false} /> : <span className="pa-placeholder">Upload a product photo above to see it here</span>}
      {box.w > 0 && box.h > 0 ? (
        <div
          className="pa-box"
          style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
          onPointerDown={start("move")}
          role="group"
          aria-label={label}
        >
          <span className="pa-tag">{label}</span>
          {!disabled && ["nw", "ne", "sw", "se"].map((c) => <span key={c} className={`pa-handle ${c}`} onPointerDown={start(c)} />)}
        </div>
      ) : (
        !disabled && <span className="pa-hint">Click on the product to place the print area</span>
      )}
    </div>
  );
}
