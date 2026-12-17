"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import UserDrawer from "@/components/UserDrawer";
import UserViewDrawer from "@/components/UserViewDrawer";
import Icon from "@/components/Icon";
import RowMenu from "@/components/RowMenu";
import { useToast } from "@/components/ToastProvider";
import DataTable, { statusColumn } from "@/components/DataTable";
import { useSession } from "@/components/SessionProvider";

export default function UserManagementPage() {
  const { user: currentUser, menuFor } = useSession();
  const menu = menuFor("/user-management");
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // null = closed, {} = new user, user = edit
  const [viewing, setViewing] = useState(null); // user shown read-only

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [usersResult, rolesResult] = await Promise.all([api("/users"), api("/static-data/roles")]);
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

  const handleSaved = async (message) => {
    const wasNew = !editing?.id;
    setEditing(null);
    toast.success(wasNew ? "User added" : "User updated", message);
    await load();
  };

  const removeUser = async (target) => {
    const sure = await toast.confirm({ title: `Remove ${target.name}?`, message: `@${target.userName} will no longer be able to log in.`, confirmLabel: "Remove", tone: "danger" });
    if (!sure) return;
    setError("");
    try {
      await api(`/users/${target.id}`, { method: "DELETE" });
      toast.success("User removed", `${target.name} can no longer log in.`);
      await load();
    } catch (err) {
      toast.error("Could not remove user", err.message);
    }
  };

  const columns = [
    {
      key: "name",
      label: "User",
      render: (u) => (
        <div className="user-cell">
          <span className="avatar avatar-sm" aria-hidden="true">{(u.name || "?").charAt(0).toUpperCase()}</span>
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
      render: (u) => u.email || <span className="muted">—</span>,
    },
    { key: "phone", label: "Phone", render: (u) => u.phone || <span className="muted">—</span> },
    {
      key: "role",
      label: "Role",
      sortValue: (u) => u.roleName,
      render: (u) => (
        <div className="stacked">
          <span><span className="badge">{u.roleName || u.roleCode || "—"}</span></span>
        </div>
      ),
    },
    statusColumn,
    {
      key: "actions",
      label: "Options",
      sortable: false,
      align: "right",
      render: (u) => (
        <RowMenu label={`Options for ${u.name}`}>
          <button type="button" className="icon-action view" onClick={() => setViewing(u)} aria-label={`View ${u.name}`} title="View">
            <Icon name="eye" size={16} strokeWidth={1.8} />
          </button>
          {/* All three always shown so they line up; disabled when not allowed */}
          <button type="button" className="icon-action" onClick={() => setEditing(u)} disabled={!menu.isWritable} aria-label={`Edit ${u.name}`} title={menu.isWritable ? "Edit" : "You cannot edit users"}>
            <Icon name="edit" size={16} strokeWidth={1.7} />
          </button>
          <button
            type="button"
            className="icon-action danger"
            onClick={() => removeUser(u)}
            disabled={!menu.isDeletable || u.id === currentUser.userId}
            aria-label={`Remove ${u.name}`}
            title={u.id === currentUser.userId ? "You cannot remove yourself" : menu.isDeletable ? "Remove" : "You cannot remove users"}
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
      options: roles.map((role) => ({ value: String(role.id), label: role.roleName })),
      getValue: (u) => String(u.roleId),
    },
  ];

  return (
    <section>
      <header className="page-header">
        <div>
          <h1>User Management</h1>
          <p className="muted">Manage users, roles and permissions across the system.</p>
        </div>
        {menu.isWritable && (
          <button className="btn btn-primary btn-pill btn-icon page-action" onClick={() => setEditing({})}>
            <Icon name="userPlus" size={22} strokeWidth={1.7} />
            Add User
          </button>
        )}
      </header>

      {error && <div className="alert alert-error">{error}</div>}

      <DataTable
        rows={users}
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
          onEdit={menu.isWritable ? () => { setEditing(viewing); setViewing(null); } : undefined}
        />
      )}

      {editing && (
        <UserDrawer
          user={editing.id ? editing : null}
          roles={roles}
          isSelf={editing.id === currentUser.userId}
          onClose={() => setEditing(null)}
          onSaved={handleSaved}
          onError={(message) => toast.error(editing.id ? "Could not save user" : "Could not add user", message)}
        />
      )}
    </section>
  );
}
