"use client";
// Move and resize the shopper's own picture inside the print area, drawn flat and in its true shape.
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { centred, fillScale, fitScale, isCut, moveTo } from "@/lib/place";
import type { OwnDesign, Place, Spot } from "@/lib/types";

const STEP: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] };

export default function PlaceTool({ spot, art, hex, name, onChange }: { spot: Spot; art: OwnDesign; hex: string; name: string; onChange: (place: Place) => void }) {
  const hold = useRef<{ x: number; y: number; from: Place } | null>(null);
  const place: Place = { x: spot.x, y: spot.y, scale: spot.scale };
  const [fit, fill] = [fitScale(spot, art), fillScale(spot, art)];
  const [least, most] = [fit * 0.2, Math.max(fill, fit * 1.5)];
  const resize = (scale: number) => onChange({ ...place, scale: Math.min(most, Math.max(least, scale)) });

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hold.current = { x: e.clientX, y: e.clientY, from: place };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = hold.current;
    if (!h || !e.isPrimary) return;
    const box = e.currentTarget.getBoundingClientRect();
    onChange(moveTo(h.from, h.from.x + (e.clientX - h.x) / box.width, h.from.y + (e.clientY - h.y) / box.height));
  };
  const drop = () => { hold.current = null; };
  const keys = (e: KeyboardEvent) => {
    const step = STEP[e.key];
    if (step) onChange({ ...place, x: Math.min(1, Math.max(0, place.x + step[0])), y: Math.min(1, Math.max(0, place.y + step[1])) });
    else if (e.key === "+" || e.key === "=") resize(place.scale * 1.05);
    else if (e.key === "-") resize(place.scale / 1.05);
    else return;
    e.preventDefault();
  };

  return (
    <div className="placer">
      <div className="placer-area" style={{ aspectRatio: `${spot.w} / ${spot.h}`, background: hex, maxWidth: `${Math.min(420, (300 * spot.w) / spot.h)}px` }} tabIndex={0} role="group"
        aria-label={`Print area of the ${name}. Drag your picture, or use the arrow keys to move it and plus and minus to resize it.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop} onKeyDown={keys}>
        <img src={art.image} alt="" draggable={false} style={{ left: `${place.x * 100}%`, top: `${place.y * 100}%`, width: `${place.scale * 100}%` }} />
        {place.x === 0.5 && <i className="placer-v" />}
        {place.y === 0.5 && <i className="placer-h" />}
      </div>
      <label className="placer-size">Size
        <input type="range" min={0} max={1000} value={Math.round((1000 * Math.log(place.scale / least)) / Math.log(most / least))} onChange={(e) => resize(least * (most / least) ** (Number(e.target.value) / 1000))} aria-valuetext={`${Math.round((place.scale / fit) * 100)}%`} />
        <output>{Math.round((place.scale / fit) * 100)}%</output>
      </label>
      <div className="placer-set">
        <button type="button" onClick={() => onChange(centred(spot, art))}>Fit whole picture</button>
        <button type="button" onClick={() => onChange({ x: 0.5, y: 0.5, scale: fill })}>Fill the area</button>
        <button type="button" onClick={() => onChange({ ...place, x: 0.5, y: 0.5 })}>Centre</button>
      </div>
      {spot.wrap && <p className="small muted">This print goes around the {name.toLowerCase()}. The middle is the front.</p>}
      {isCut(spot, art, place) && <p className="small warn" role="status">The part outside this area will not be printed.</p>}
    </div>
  );
}
