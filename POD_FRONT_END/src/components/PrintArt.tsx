// The artwork an ordered item is printed with: picture, print size and the full-size file to download.
import Icon from "./Icon";

interface Print { hasFile: boolean; own: boolean; widthPx: number | null; heightPx: number | null; method: string | null; printMm: { w: number; h: number } | null }

/** path: the artwork's API address, e.g. /admin/print-jobs/12/artwork */
export default function PrintArt({ print, path, title }: { print: Print | null; path: string; title: string }) {
  return (
    <div className="print-art">
      {print?.hasFile ? <img src={`/api${path}`} alt="" loading="lazy" /> : <span className="print-none"><Icon name="image" size={18} /></span>}
      <div>
        <strong>{title}</strong>
        {print?.own && <span className="badge">Customer&apos;s own</span>}
        {print?.printMm && <small>Print {print.printMm.w} × {print.printMm.h} mm, centred</small>}
        {print?.hasFile ? <a href={`/api${path}?download=1`} download aria-label={`Download the print file of ${title}`}>Download print file</a> : <small>Print file missing</small>}
      </div>
    </div>
  );
}
