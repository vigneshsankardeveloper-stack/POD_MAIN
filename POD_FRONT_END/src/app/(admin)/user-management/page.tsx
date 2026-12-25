"use client";

import type { Column, Role, User } from "@/lib/types";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Avatar from "@/components/Avatar";
import UserDrawer from "@/components/UserDrawer";
import UserViewDrawer from "@/components/UserViewDrawer";
import Icon from "@/components/Icon";
import RowMenu from "@/components/RowMenu";
import { useToast } from "@/components/ToastProvider";
import DataTable, { statusColumn } from "@/components/DataTable";
import { useCurrentUser, useSession } from "@/components/SessionProvider";
import PageIcon from "@/components/PageIcon";

export default function UserManagementPage() {
  const { menuFor, refresh } = useSession();
  const currentUser = useCurrentUser();
  const menu = menuFor("/user-management");
  const canWrite = Boolean(menu?.isWritable);
  const canDelete = Boolean(menu?.isDeletable);
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Partial<User> | null>(null); // null = closed, {} = new user, user = edit
  const [viewing, setViewing] = useState<User | null>(null); // user shown read-only

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [usersResult, rolesResult] = await Promise.all([api<User[]>("/users"), api<Role[]>("/static-data/roles")]);
      setUsers(usersResult.data);
      setRoles(rolesResult.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaved = async (message: string) => {
    const wasNew = !editing?.userId;
    if (editing?.userId === currentUser.userId) refresh(); // your own name and photo in the top bar
    setEditing(null);
    toast.success(wasNew ? "User added" : "User updated", message);
    await load();
  };

  const removeUser = async (target: User) => {
    const sure = await toast.confirm({ title: `Remove ${target.name}?`, message: `@${target.userName} will no longer be able to log in.`, confirmLabel: "Remove", tone: "danger" });
    if (!sure) return;
    setError("");
    try {
      await api(`/users/${target.userId}`, { method: "DELETE" });
      toast.success("User removed", `${target.name} can no longer log in.`);
      await load();
    } catch (err) {
      toast.error("Could not remove user", err.message);
    }
  };

  const columns: Column[] = [
    {
      key: "name",
      label: "User",
      render: (u: User) => (
        <div className="user-cell">
          <Avatar name={u.name} photoKey={u.photoKey} className="avatar avatar-sm" />
          <div className="stacked">
            <span className="user-name">{u.name}</span>
            <small className="muted mono">@{u.userName}</small>
          </div>
        </div>
      ),
    },
    {
      key: "email",
      label: "Email",
      render: (u: User) => u.email || <span className="muted">—</span>,
    },
    { key: "phone", label: "Phone", render: (u: User) => u.phone || <span className="muted">—</span> },
    {
      key: "role",
      label: "Role",
      sortValue: (u: User) => u.roleName,
      render: (u: User) => (
        <div className="stacked">
          <span><span className="badge">{u.roleName || u.roleCode || "—"}</span></span>
        </div>
      ),
    },
    statusColumn,
    {
      key: "actions",
      label: "Options", className: "options-col",
      sortable: false,
      align: "right",
      render: (u: User) => (
        <RowMenu label={`Options for ${u.name}`}>
          <button type="button" className="icon-action view" onClick={() => setViewing(u)} aria-label={`View ${u.name}`} title="View">
            <Icon name="eye" size={16} strokeWidth={1.8} />
          </button>
          {/* All three always shown so they line up; disabled when not allowed */}
          <button type="button" className="icon-action" onClick={() => setEditing(u)} disabled={!canWrite} aria-label={`Edit ${u.name}`} title={canWrite ? "Edit" : "You cannot edit users"}>
            <Icon name="edit" size={16} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="icon-action danger"
            onClick={() => removeUser(u)}
            disabled={!canDelete || u.userId === currentUser.userId}
            aria-label={`Remove ${u.name}`}
            title={u.userId === currentUser.userId ? "You cannot remove yourself" : canDelete ? "Remove" : "You cannot remove users"}
          >
            <Icon name="trash" size={16} strokeWidth={1.7} />
          </button>
        </RowMenu>
      ),
    },
  ];

  const filters = [
    {
      key: "roleId",
      label: "Role",
      options: roles.map((role) => ({ value: String(role.roleId), label: role.roleName })),
      getValue: (u: User) => String(u.roleId),
    },
  ];

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>User Management</h1>
          <p className="muted">Manage users, roles and permissions across the system.</p>
        </div>
        {canWrite && (
          <button className="btn btn-primary btn-pill btn-icon page-action" onClick={() => setEditing({})}>
            <Icon name="userPlus" size={22} strokeWidth={1.7} />
            Add User
          </button>
        )}
      </header>

      {error && <div className="alert alert-error">{error}</div>}

      <DataTable
        rows={users}
        rowKey={(row) => row.userId}
        columns={columns}
        loading={loading}
        title="Users"
        filterTitle="User Filter"
        searchKeys={["name", "userName", "email", "phone"]}
        searchPlaceholder="Search by name..."
        filters={filters}
        initialSort={{ key: "name", direction: "asc" }}
        emptyText="No users yet."
      />

      {viewing && (
        <UserViewDrawer
          user={viewing}
          onClose={() => setViewing(null)}
          onEdit={canWrite ? () => { setEditing(viewing); setViewing(null); } : undefined}
        />
      )}

      {editing && (
        <UserDrawer
          user={editing.userId ? (editing as User) : null}
          roles={roles}
          isSelf={editing.userId === currentUser.userId}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onError={(message) => toast.error(editing.userId ? "Could not save user" : "Could not add user", message)}
        />
      )}
    </section>
  );
}
