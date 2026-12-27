// The artwork an ordered item is printed with: picture, print size and the full-size file to download.
// A customer's own picture is shown where they put it inside the print area, with its distance from the edges.
import Icon from "./Icon";

interface Spot { x: number; y: number; scale: number; w: number; h: number; wrap: boolean }
interface Print { hasFile: boolean; own: boolean; widthPx: number | null; heightPx: number | null; method: string | null; printMm: { w: number; h: number } | null; leftMm?: number; topMm?: number; cut?: boolean; spot: Spot | null }

const edge = (mm: number, side: string) => (mm < 0 ? `${-mm} mm past the ${side} edge` : `${mm} mm from the ${side}`);

/** path: the artwork's API address, e.g. /admin/print-jobs/12/artwork */
export default function PrintArt({ print, path, title }: { print: Print | null; path: string; title: string }) {
  const spot = print?.spot;
  return (
    <div className={`print-art ${spot ? "placed" : ""}`}>
      {!print?.hasFile ? <span className="print-none"><Icon name="image" size={18} /></span> : spot ? (
        <span className="print-area" style={{ aspectRatio: `${spot.w} / ${spot.h}`, width: `${Math.min(96, (110 * spot.w) / spot.h)}px` }} role="img" aria-label="Position in the print area">
          <img src={`/api${path}`} alt="" loading="lazy" style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%`, width: `${spot.scale * 100}%` }} />
        </span>
      ) : <img src={`/api${path}`} alt="" loading="lazy" />}
      <div>
        <strong>{title}</strong>
        {print?.own && <span className="badge">Customer&apos;s own</span>}
        {print?.printMm && <small>Print {print.printMm.w} × {print.printMm.h} mm{!spot && ", centred"}</small>}
        {spot && <small>{edge(print!.leftMm!, "left")}, {edge(print!.topMm!, "top")}</small>}
        {spot && <small>Print area {spot.w} × {spot.h} mm{spot.wrap && ", goes around"}</small>}
        {print?.cut && <small className="print-cut">Cut at the edge of the print area</small>}
        {print?.hasFile ? <a href={`/api${path}?download=1`} download aria-label={`Download the print file of ${title}`}>Download print file</a> : <small>Print file missing</small>}
      </div>
    </div>
  );
}
