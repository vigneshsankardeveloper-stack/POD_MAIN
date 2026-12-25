"use client";

import type { User } from "@/lib/types";
import { useEffect, useState, type ReactNode } from "react";
import Avatar from "@/components/Avatar";
import Icon from "@/components/Icon";

const CLOSE_MS = 240; // matches the drawer-out animation in globals.css
const dateTime = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const formatDateTime = (value?: string | null) => (value ? dateTime.format(new Date(value)) : "—");

/*
  Read-only details of a user, in the same right-side drawer as Add / Edit.
  onEdit is passed only when the viewer may edit; it switches to the edit drawer.
*/
export default function UserViewDrawer({ user, onClose, onEdit }: { user: User; onClose: () => void; onEdit?: () => void }) {
  const [closing, setClosing] = useState(false);

  const finish = (callback: () => void) => {
    setClosing(true);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(callback, reduceMotion ? 0 : CLOSE_MS);
  };
  const close = () => !closing && finish(onClose);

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

  return (
    <div className={`drawer-overlay${closing ? " closing" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="user-view-title">
        <header className="drawer-header">
          <Avatar name={user.name} photoKey={user.photoKey} className="drawer-icon detail-avatar" />
          <div className="drawer-heading">
            <h2 id="user-view-title">{user.name}</h2>
            <p>@{user.userName}</p>
          </div>
          <button type="button" className="drawer-close" onClick={close} aria-label="Close" autoFocus>
            <Icon name="x" size={22} strokeWidth={1.6} />
          </button>
        </header>

        <div className="drawer-body">
          <section className="form-section">
            <h3 className="section-title"><Icon name="user" size={19} strokeWidth={1.6} /><span>Basic Information</span></h3>
            <dl className="detail-grid">
              {item("Full Name", user.name, "user")}
              {item("Email ID", user.email, "mail")}
              {item("Phone Number", user.phone, "phone")}
              {item("Username", `@${user.userName}`, "at")}
            </dl>
          </section>
          <section className="form-section">
            <h3 className="section-title"><Icon name="shieldCheck" size={19} strokeWidth={1.6} /><span>Role &amp; Status</span></h3>
            <dl className="detail-grid">
              {item("Role", user.roleName || user.roleCode, "userGroup")}
              {item("Status", <span className={`status ${user.isActive ? "on" : "off"}`}>{user.isActive ? "Active" : "Inactive"}</span>, "power")}
            </dl>
          </section>
          <section className="form-section">
            <h3 className="section-title"><Icon name="info" size={19} strokeWidth={1.6} /><span>Record History</span></h3>
            <dl className="detail-grid">
              {item("Created At", formatDateTime(user.createdAt), "check")}
              {item("Created By", user.createdByName || "System", "user")}
              {item("Updated At", formatDateTime(user.updatedAt), "edit")}
              {item("Updated By", user.updatedByName, "user")}
            </dl>
          </section>
        </div>

        <footer className="drawer-footer">
          <button type="button" className="btn btn-outline btn-pill" onClick={close}>Close</button>
          {onEdit && (
            <button type="button" className="btn btn-primary btn-pill btn-icon" onClick={() => finish(onEdit)}>
              <Icon name="edit" size={18} strokeWidth={1.7} />
              Edit User
            </button>
          )}
        </footer>
      </aside>
    </div>
  );
}
