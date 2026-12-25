"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Row, SessionUser } from "@/lib/types";
import { api } from "@/lib/api";
import Avatar from "@/components/Avatar";
import Icon from "@/components/Icon";
import { useToast } from "@/components/ToastProvider";
import { switchToUser } from "@/lib/switchUser";

// Top-bar "Switch user" button: Super Admins only (or while switched, to get back). Opens a searchable list of users.
export default function SwitchUserButton({ user }: { user: SessionUser }) {
  const toast = useToast();
  const isSwitched = Boolean(user.orginalUser);
  const [open, setOpen] = useState(false);
  const [users, setUsers] = useState<Row[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    if (!users) api("/sudo/users").then((r) => setUsers(r.data)).catch((err) => { toast.error("Could not load users", err.message); setUsers([]); });
    searchRef.current?.focus();
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (user.roleCode !== "SUPER_ADMIN" && !isSwitched) return null;

  const go = async (userId: number, label: string, after?: string) => {
    setBusy(userId);
    try {
      await switchToUser(userId, after);
    } catch (err) {
      toast.error(`Could not ${label}`, err.message);
      setBusy(null);
    }
  };

  const q = query.trim().toLowerCase();
  const shown = (users || []).filter((u) => !q || [u.name, u.userName, u.email, u.roleName].some((v) => String(v || "").toLowerCase().includes(q)));

  return (
    <div className="topbar-menu switch-menu" ref={ref}>
      <button type="button" className={`topbar-icon-btn switch-btn${isSwitched ? " switched" : ""}`} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label="Switch user" title="Switch user">
        <Icon name="userGroup" size={19} strokeWidth={1.7} />
        <span className="switch-btn-label">Switch user</span>
      </button>
      {open && (
        <div className="switch-panel" role="menu" aria-label="Switch user">
          <div className="switch-panel-head">
            <strong>Switch user</strong>
            <small className="muted">See and use the admin as someone else.</small>
          </div>
          {isSwitched && (
            <button type="button" className="switch-back-row" onClick={() => go(user.orginalUser, "switch back", "/switch-user")} disabled={busy !== null}>
              <Icon name="logout" size={16} strokeWidth={1.8} />
              <span>Switch back to {user.originalName || "your account"}</span>
            </button>
          )}
          <label className="switch-search">
            <Icon name="search" size={15} strokeWidth={1.8} />
            <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, username or role…" aria-label="Search users" />
          </label>
          <ul className="switch-list">
            {users === null && <li className="switch-empty"><span className="spinner" aria-hidden="true" /> Loading users…</li>}
            {users !== null && !users.length && (
              <li className="switch-empty switch-empty-help">
                No one to switch to yet. Only users with other roles (Store Owner, Operations, Support…) can be switched into, not Super Admins.
                <Link href="/user-management" onClick={() => setOpen(false)}>Add a user</Link>
              </li>
            )}
            {users !== null && users.length > 0 && !shown.length && <li className="switch-empty">No users match “{query.trim()}”.</li>}
            {shown.slice(0, 50).map((u) => (
              <li key={u.userId}>
                <button type="button" role="menuitem" className="switch-user-row" onClick={() => go(u.userId, "switch user")} disabled={busy !== null || u.isCurrent}>
                  <Avatar name={u.name} photoKey={u.photoKey} className="avatar avatar-sm" />
                  <span className="stacked">
                    <span className="user-name">{u.name}</span>
                    <small className="muted">@{u.userName} · {u.roleName || u.roleCode}</small>
                  </span>
                  <span className="switch-row-action">{busy === u.userId ? <span className="spinner" aria-hidden="true" /> : u.isCurrent ? "Current" : "Switch"}</span>
                </button>
              </li>
            ))}
          </ul>
          {!isSwitched && <Link href="/switch-user" className="switch-panel-foot" onClick={() => setOpen(false)}>Open Switch User page</Link>}
        </div>
      )}
    </div>
  );
}
