"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import Icon from "@/components/Icon";
import AccountMenu from "@/components/AccountMenu";

// Closes a dropdown on outside click or Escape.
function useDismiss(ref, open, setOpen) {
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => ref.current && !ref.current.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, setOpen]);
}

const timeAgo = (value) => {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

// Bell with unread count; the list comes from GET /notifications.
function NotificationBell() {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [failed, setFailed] = useState(false);
  useDismiss(ref, open, setOpen);

  const load = useCallback(() => {
    api("/notifications")
      .then((result) => {
        setItems(result.data || []);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  const markRead = async (item) => {
    if (item.isRead) return;
    setItems((list) => list.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
    try {
      await api(`/notifications/${item.id}/read`, { method: "PUT" });
    } catch {
      load();
    }
  };

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <div className="topbar-menu" ref={ref}>
      <button
        type="button"
        className="topbar-icon-btn bell-btn"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) load();
        }}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Icon name="bell" size={24} strokeWidth={1.6} />
        {unread > 0 && <span className="bell-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="dropdown notifications-panel">
          <div className="dropdown-header">
            <strong>Notifications</strong>
            {unread > 0 && <span className="muted">{unread} unread</span>}
          </div>
          {failed && <p className="dropdown-empty">Could not load notifications.</p>}
          {!failed && items.length === 0 && <p className="dropdown-empty">You're all caught up.</p>}
          <ul className="notification-list">
            {items.slice(0, 8).map((item) => (
              <li key={item.id}>
                <button type="button" className={`notification-item${item.isRead ? "" : " unread"}`} onClick={() => markRead(item)}>
                  <span className="notification-title">{item.title}</span>
                  {item.message && <span className="notification-message">{item.message}</span>}
                  <span className="notification-time">{timeAgo(item.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Top bar of every admin page: where you are on the left, notifications and profile on the right.
// onMenu (phones): opens the slide-in sidebar.
export default function TopBar({ title, user, onLogout, onMenu }) {
  return (
    <header className="topbar">
      {onMenu && (
        <button type="button" className="topbar-icon-btn menu-btn" onClick={onMenu} aria-label="Open menu">
          <Icon name="menu" size={19} strokeWidth={1.8} />
        </button>
      )}
      <nav className="crumbs" aria-label="Breadcrumb">
        {title !== "Home" && (
          <>
            <Link href="/home">Home</Link>
            <Icon name="chevronRight" size={15} strokeWidth={2} />
          </>
        )}
        <strong aria-current="page">{title}</strong>
      </nav>
      <div className="topbar-actions">
        <NotificationBell />
        <span className="topbar-divider" aria-hidden="true" />
        <AccountMenu user={user} onLogout={onLogout} variant="topbar" />
      </div>
    </header>
  );
}
