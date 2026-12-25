"use client";

import type { Column, Filter, Row } from "@/lib/types";
import { useState } from "react";
import ListPage from "@/components/ListPage";
import Avatar from "@/components/Avatar";
import Icon from "@/components/Icon";
import { switchToUser } from "@/lib/switchUser";
import { useToast } from "@/components/ToastProvider";
import { useSession } from "@/components/SessionProvider";

// Super Admin only: sign in as another user to see the admin exactly as they do.
// The switch is logged (switchedUserLogs + audit log); a banner on every page offers "Switch back".
export default function SwitchUserPage() {
  const toast = useToast();
  const { user: me } = useSession();
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [roles, setRoles] = useState<{ value: string; label: string }[]>([]);

  const switchTo = async (user: Row) => {
    const sure = await toast.confirm({
      title: `Switch to ${user.name}?`,
      message: `You will see and do everything as ${user.name} (${user.roleName || user.roleCode}). Anything you change is saved as their work. Use “Switch back” at the top of the page to return.`,
      confirmLabel: "Switch user",
    });
    if (!sure) return;
    setBusy(user.userId);
    try {
      await switchToUser(user.userId);
    } catch (err) {
      toast.error("Could not switch user", err.message);
      setBusy(null);
    }
  };

  const roleFilter: Filter = {
    key: "role",
    label: "All roles",
    options: roles,
    getValue: (row) => row.roleCode,
  };

  const columns: Column[] = [
    {
      key: "name",
      label: "User",
      icon: "user",
      render: (u) => (
        <div className="user-cell">
          <Avatar name={u.name} photoKey={u.photoKey} className="avatar avatar-sm" />
          <div className="stacked">
            <span className="user-name">{u.name}</span>
            <small className="muted mono">@{u.userName}</small>
          </div>
        </div>
      ),
    },
    { key: "roleName", label: "Role", render: (u) => <span className="badge">{u.roleName || u.roleCode || "—"}</span> },
    { key: "email", label: "Email", render: (u) => u.email || "—" },
    { key: "phone", label: "Phone", render: (u) => u.phone || "—" },
    {
      key: "switch",
      label: "Switch",
      icon: false,
      sortable: false,
      align: "right",
      render: (u) => (
        <button type="button" className="btn btn-primary btn-pill btn-icon btn-sm switch-user-btn" onClick={() => switchTo(u)} disabled={busy !== null}>
          {busy === u.userId ? <span className="spinner" aria-hidden="true" /> : <Icon name="refresh" size={14} strokeWidth={2} />}
          {busy === u.userId ? "Switching…" : "Switch"}
        </button>
      ),
    },
  ];

  return (
    <ListPage
      title="Switch User"
      description="Sign in as a teammate to see the admin exactly as they do."
      intro={
        <section className="switch-intro" aria-label="How switching works">
          <div className="switch-intro-me">
            <Avatar name={me?.name} photoKey={me?.photoKey} className="avatar switch-intro-avatar" />
            <div className="stacked">
              <small>Signed in as</small>
              <strong>{me?.name || me?.userName}</strong>
              <span className="switch-intro-role"><Icon name="shieldCheck" size={12} strokeWidth={2} />Super Admin</span>
            </div>
          </div>
          <ul className="switch-intro-facts">
            <li>
              <span className="switch-fact-icon tone-green"><Icon name="userGroup" size={16} strokeWidth={1.8} /></span>
              <div><strong>{count === null ? "…" : count}</strong><small>{count === 1 ? "user you can switch into" : "users you can switch into"}</small></div>
            </li>
            <li>
              <span className="switch-fact-icon tone-rose"><Icon name="edit" size={16} strokeWidth={1.8} /></span>
              <div><strong>Saved as them</strong><small>Changes you make count as their work</small></div>
            </li>
            <li>
              <span className="switch-fact-icon tone-sage"><Icon name="shield" size={16} strokeWidth={1.8} /></span>
              <div><strong>Always logged</strong><small>Every switch is in the audit log. Super Admins are not listed</small></div>
            </li>
          </ul>
        </section>
      }
      tableTitle="Users"
      filterTitle="Find a user"
      path="/sudo/users"
      idKey="userId"
      columns={columns}
      searchKeys={["name", "userName", "email", "phone", "roleName"]}
      searchPlaceholder="Search by name, username, email or role…"
      rowsTransform={(rows) => {
        const byCode = new Map(rows.filter((r) => r.roleCode).map((r) => [r.roleCode, r.roleName || r.roleCode]));
        setRoles([...byCode].map(([value, label]) => ({ value, label })));
        setCount(rows.length);
        return rows;
      }}
      filters={[roleFilter]}
      noCreate
    />
  );
}
