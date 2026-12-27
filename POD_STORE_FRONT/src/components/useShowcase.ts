// Shows a piece in 3D on a canvas (src/three/showcase.ts). The 3D part is fetched when the canvas comes near; until then, and without WebGL, `ready` is false and the page keeps its photo.
import { useEffect, useRef, useState } from "react";
import type { Piece } from "@/three/showcase";

type Showcase = ReturnType<typeof import("@/three/showcase").startShowcase>;

export default function useShowcase(piece: Omit<Piece, "art"> & { art?: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [show, setShow] = useState<Showcase | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const { type, hex, art } = piece;
  const boxKey = JSON.stringify(piece.box);
  const spotKey = JSON.stringify(piece.spot || null);
  const ready = Boolean(show && art && models.includes(type));

  useEffect(() => {
    if (!canvas.current) return;
    let made: Showcase | undefined;
    let gone = false;
    const near = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return; // a fast jump reports far and near together
      near.disconnect();
      import("@/three/showcase").then((m) => { if (gone) return; made = m.startShowcase(canvas.current!); setModels(m.HAS_MODEL); setShow(made); }).catch(() => {});
    }, { rootMargin: "700px" });
    near.observe(canvas.current);
    return () => { gone = true; near.disconnect(); made?.dispose(); };
  }, []);
  useEffect(() => {
    if (ready && art) show!.show({ type, hex, art, box: JSON.parse(boxKey), spot: JSON.parse(spotKey) }).catch(() => setModels([]));
  }, [show, ready, type, hex, art, boxKey, spotKey]);

  return { canvas, ready, waiting: !show };
}
