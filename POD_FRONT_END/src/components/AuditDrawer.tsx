"use client";

import type { Row } from "@/lib/types";
import { useEffect, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { adminAction, changesOf, device, ipLabel } from "@/lib/activity";

const exactTime = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
const CLOSE_MS = 240; // matches the drawer-out animation in globals.css

// One audit entry in full: who, when, from where, and every field that changed.
export default function AuditDrawer({ entry, onClose }: { entry: Row; onClose: () => void }) {
  const [closing, setClosing] = useState(false);
  const close = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : CLOSE_MS);
  };
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("drawer-open");
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove("drawer-open");
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  const item = (label: string, value: ReactNode, icon: string) => (
    <div className="detail-item">
      <dt><Icon name={icon} size={15} strokeWidth={1.7} />{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
  const changes = changesOf(entry);
  const edited = Boolean(entry.before && entry.after);

  return (
    <div className={`drawer-overlay${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="audit-title">
        <header className="drawer-header">
          <span className="drawer-icon"><Icon name="list" /></span>
          <div className="drawer-heading">
            <h2 id="audit-title">{adminAction(entry.action)}</h2>
            <p>{entry.entity === "Session" ? entry.staffName : `${entry.entity}${entry.entityId ? ` #${entry.entityId}` : ""}`}</p>
          </div>
          <button type="button" className="drawer-close" onClick={close} aria-label="Close" autoFocus>
            <Icon name="x" size={22} strokeWidth={1.6} />
          </button>
        </header>
        <div className="drawer-body">
          <section className="form-section">
            <dl className="detail-grid">
              {item("Staff", entry.staffName, "user")}
              {item("When", exactTime.format(new Date(entry.at)), "calendar")}
              {item("Menu", entry.menuName, "menu")}
              {item("IP Address", entry.ip ? (ipLabel(entry.ip) === entry.ip ? entry.ip : `${ipLabel(entry.ip)} (${entry.ip})`) : null, "pin")}
              {item("Device", device(entry.userAgent), "info")}
            </dl>
          </section>
          <section className="form-section">
            <h3 className="section-title"><Icon name="edit" size={19} strokeWidth={1.6} /><span>{edited ? "What changed" : "Details"}</span></h3>
            {changes.length === 0 && <p className="muted">{edited ? "Saved without changing anything." : "No field details were recorded."}</p>}
            {changes.length > 0 && (
              <div className="table-wrap audit-changes">
                <table>
                  <thead><tr><th scope="col">Field</th>{edited ? <><th scope="col">Before</th><th scope="col">After</th></> : <th scope="col">Value</th>}</tr></thead>
                  <tbody>
                    {changes.map((change) => (
                      <tr key={change.field}>
                        <th scope="row">{change.field}</th>
                        {edited ? <><td>{change.from ?? "—"}</td><td>{change.to ?? "—"}</td></> : <td>{change.to ?? change.from ?? "—"}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
        <footer className="drawer-footer">
          <button type="button" className="btn btn-outline btn-pill" onClick={close}>Close</button>
        </footer>
      </aside>
    </div>
  );
}
