"use client";

import type { Row } from "@/lib/types";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Icon from "@/components/Icon";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";

const FLAGS = [
  { key: "isReadable", label: "View" },
  { key: "isWritable", label: "Add & Edit" },
  { key: "isDeletable", label: "Delete" },
];

// Puts each submenu right after its parent; returns rows with a `child` flag for indenting.
const asTree = (list: any) => {
  const parents = list.filter((m: any) => !m.parentMenuId || !list.some((p: any) => p.menuId === m.parentMenuId));
  return parents.flatMap((p: any) => [p, ...list.filter((c: any) => c.parentMenuId === p.menuId).map((c: any) => ({ ...c, child: true }))]);
};

/*
  Which menus a role can open, and whether it can add/edit or delete there (menu_roles_association).
  Add & Edit or Delete turns on View; turning View off clears the other two. A submenu turns on its parent's View.
  Editable when the viewer can edit roles, the role is not SUPER_ADMIN (always everything) and is not their own role.
*/
export default function RolePermissions({ role, canEdit }: { role: Row; canEdit: boolean }) {
  const { user, refresh } = useSession();
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saved, setSaved] = useState<string | null>(null) /* the saved rows as JSON, to spot changes */;
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api(`/roles/${role.roleId}/permissions`)
      .then((result) => {
        if (cancelled) return;
        setRows(result.data);
        setSaved(JSON.stringify(result.data));
        setLocked(Boolean(result.locked));
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => { cancelled = true; };
  }, [role.roleId]);

  const ownRole = user?.roleId === role.roleId || user?.roleCode === role.roleCode;
  const editable = canEdit && !locked && !ownRole;
  const note = locked ? "Super Admin always has every permission." : ownRole ? "You cannot change your own role's permissions." : !canEdit ? "" : "Changes apply the next time these users load a page.";

  const toggle = (menuId: number, key: string) => {
    setRows((prev) => {
      if (!prev) return prev;
      const next: Row[] = prev.map((r) => ({ ...r }));
      const row = next.find((r) => r.menuId === menuId);
      if (!row) return prev;
      const value = !row[key];
      row[key] = value;
      if (key === "isReadable" && !value) { row.isWritable = false; row.isDeletable = false; }
      if (key !== "isReadable" && value) row.isReadable = true;
      if (row.isReadable && row.parentMenuId) {
        const parent = next.find((r) => r.menuId === row.parentMenuId);
        if (parent) parent.isReadable = true;
      }
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await api(`/roles/${role.roleId}/permissions`, { method: "PUT", body: { permissions: rows } });
      setSaved(JSON.stringify(rows));
      toast.success("Permissions saved", `${role.roleName} was updated.`);
      refresh?.();
    } catch (err) {
      toast.error("Could not save permissions", err.message);
    } finally {
      setSaving(false);
    }
  };

  const dirty = rows && JSON.stringify(rows) !== saved;

  return (
    <section className="form-section">
      <h3 className="section-title"><Icon name="lockCheck" size={19} strokeWidth={1.6} /><span>Menu Access</span></h3>
      {error && <div className="alert alert-error">{error}</div>}
      {!rows && !error && <p className="muted">Loading permissions…</p>}
      {rows && (
        <>
          <table className="perm-table">
            <thead>
              <tr><th>Menu</th>{FLAGS.map((f) => <th key={f.key}>{f.label}</th>)}</tr>
            </thead>
            <tbody>
              {asTree(rows).map((r: any) => (
                <tr key={r.menuId} className={r.child ? "child" : ""}>
                  <td><span className="perm-menu"><Icon name={r.icon || "list"} size={15} strokeWidth={1.7} />{r.menuName}</span></td>
                  {FLAGS.map((f) => {
                    const current = Boolean(rows.find((x) => x.menuId === r.menuId)?.[f.key]);
                    return (
                      <td key={f.key}>
                        <input type="checkbox" className="perm-check" checked={current} disabled={!editable || saving} onChange={() => toggle(r.menuId, f.key)} aria-label={`${f.label} ${r.menuName}`} />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="perm-footer">
            <span className="muted">{note}</span>
            {editable && (
              <button type="button" className="btn btn-primary btn-pill btn-sm" onClick={save} disabled={!dirty || saving}>
                {saving ? "Saving…" : "Save Access"}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
