import { day, statusText } from "@/lib/orders";
import type { Parcel } from "@/lib/types";

// Where each parcel of an order is.
export default function Parcels({ parcels }: { parcels: Parcel[] }) {
  return parcels.map((s) => (
    <div key={s.shipmentId} className="parcel">
      <p><strong>{statusText(s.status)}</strong>{s.eta && s.status !== "delivered" && <span className="muted">, expected {day(s.eta)}</span>}</p>
      {s.courier && <p className="small">{s.courier}{s.awb && `, tracking number ${s.awb}`} {s.trackingUrl && <a className="link" href={s.trackingUrl} target="_blank" rel="noopener noreferrer">Follow the parcel</a>}</p>}
      {s.history.length > 0 && <ol className="timeline">{s.history.map((t, i) => <li key={i}>{statusText(t.status)} <span className="muted small">{day(t.at)}{t.location && `, ${t.location}`}</span></li>)}</ol>}
    </div>
  ));
}
