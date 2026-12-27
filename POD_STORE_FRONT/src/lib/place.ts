// Where a shopper's own picture sits inside the print area. The back end uses the same numbers (POD_BACK_END/services/artwork.ts).
import type { Place, Spot } from "./types";

interface Area { w: number; h: number }
interface Art { width: number; height: number }

/** Scale at which the whole picture just fits inside the area. */
export const fitScale = (area: Area, art: Art) => Math.min(1, (area.h * art.width) / (art.height * area.w));
/** Scale at which the picture covers the whole area. */
export const fillScale = (area: Area, art: Art) => Math.max(1, (area.h * art.width) / (art.height * area.w));
export const centred = (area: Area, art: Art): Place => ({ x: 0.5, y: 0.5, scale: fitScale(area, art) });

/** Moves the picture's centre, kept on the area; it settles on the middle when it is very close. */
export const moveTo = (p: Place, x: number, y: number): Place => {
  const keep = (n: number) => { const v = Math.min(1, Math.max(0, n)); return Math.abs(v - 0.5) < 0.012 ? 0.5 : v; };
  return { ...p, x: keep(x), y: keep(y) };
};

/** True when part of the picture is outside the area and will not be printed. */
export const isCut = (area: Area, art: Art, p: Place) => {
  const [w, h] = [p.scale, (p.scale * area.w * art.height) / art.width / area.h];
  return p.x - w / 2 < -0.002 || p.x + w / 2 > 1.002 || p.y - h / 2 < -0.002 || p.y + h / 2 > 1.002;
};

export const samePlace = (a?: Spot | null, b?: Spot | null) => a?.x === b?.x && a?.y === b?.y && a?.scale === b?.scale;
/** What goes to the back end with a cart line. */
export const placeOf = (s?: Spot | null): Place | undefined => (s ? { x: s.x, y: s.y, scale: s.scale } : undefined);
