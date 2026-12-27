"use client";

import type { SessionUser } from "@/lib/types";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import Icon from "@/components/Icon";
import AccountMenu from "@/components/AccountMenu";
import ThemeToggle from "@/components/ThemeToggle";
import SwitchUserButton from "@/components/SwitchUserButton";
import TopSearch from "@/components/TopSearch";

// Closes a dropdown on outside click or Escape.
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: MouseEvent) => ref.current && !ref.current.contains(event.target as Node) && setOpen(false);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, open, setOpen]);
}

const timeAgo = (value: string) => {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

interface Notification { notificationId: number; title: string; message?: string | null; isRead: boolean; createdAt: string }

// Bell with unread count; the list comes from GET /notifications.
function NotificationBell() {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notification[]>([]);
  const [failed, setFailed] = useState(false);
  useDismiss(ref, open, setOpen);

  const load = useCallback(() => {
    api<Notification[]>("/notifications")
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

  const markRead = async (item: Notification) => {
    if (item.isRead) return;
    setItems((list) => list.map((n) => (n.notificationId === item.notificationId ? { ...n, isRead: true } : n)));
    try {
      await api(`/notifications/${item.notificationId}/read`, { method: "PUT" });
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
              <li key={item.notificationId}>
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
export default function TopBar({ title, user, onLogout, onMenu }: { title: string; user: SessionUser; onLogout: () => void; onMenu?: () => void }) {
  return (
    <header className="topbar">
      {onMenu && (
        <button type="button" className="topbar-icon-btn menu-btn" onClick={onMenu} aria-label="Open menu">
          <Icon name="menu" size={19} strokeWidth={1.8} />
        </button>
      )}
      <nav className="crumbs" aria-label="Breadcrumb">
        {title !== "Dashboard" && (
          <>
            <Link href="/dashboard">Dashboard</Link>
            <Icon name="chevronRight" size={15} strokeWidth={2} />
          </>
        )}
        <strong aria-current="page">{title}</strong>
      </nav>
      <TopSearch />
      <div className="topbar-actions">
        <SwitchUserButton user={user} />
        <ThemeToggle />
        <NotificationBell />
        <span className="topbar-divider" aria-hidden="true" />
        <AccountMenu user={user} onLogout={onLogout} variant="topbar" />
      </div>
    </header>
  );
}
