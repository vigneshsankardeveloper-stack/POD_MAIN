"use client";

import type { Column, DrawerConfig, DrawerMode, Filter, Row, SearchKey, Sort } from "@/lib/types";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import Icon from "@/components/Icon";
import RowMenu from "@/components/RowMenu";
import RecordDrawer from "@/components/RecordDrawer";
import DataTable, { statusColumn } from "@/components/DataTable";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import PageIcon from "@/components/PageIcon";

/*
  Page for a backend list endpoint, using the shared data table.
  With drawer (see RecordDrawer's config), rows get View, Edit and Delete actions and the header an Add button,
  each enabled by the role's flags on this menu (isWritable: add + edit, isDeletable: delete).
  idKey: the rows' primary key (orderId, couponId, ...). Edits PUT to `${path}/<idKey value>`, adds POST to path, deletes DELETE `${path}/<idKey value>`.
  drawer.newRecord: starting values for Add; drawer.onCreated?(record): runs after Add instead of reloading (e.g. open the new record); drawer.deleteLock?(row, user) -> reason the row cannot be removed.
  filters: DataTable filters. rowActions(row, reload): extra buttons before View/Edit/Delete.
  noCreate / noDelete: hide Add / disable Delete (records the backend never adds or removes here).
  headerActions(reload): extra buttons in the page header. reloadKey: change to reload. limit: most rows to load (100). intro: content between the header and the table.
*/
interface ListPageProps {
  title: string;
  description?: ReactNode;
  tableTitle?: string;
  filterTitle?: string;
  path: string;
  idKey: string;
  columns: Column[];
  searchKeys?: SearchKey[];
  searchPlaceholder?: string;
  initialSort?: Sort | null;
  drawer?: DrawerConfig;
  rowsTransform?: (rows: any[]) => any[];
  filters?: Filter[];
  rowActions?: (row: any, reload: () => Promise<void>) => ReactNode;
  noCreate?: boolean;
  noDelete?: boolean;
  headerActions?: (reload: () => Promise<void>) => ReactNode;
  reloadKey?: string | number;
  limit?: number;
  intro?: ReactNode;
}
export default function ListPage({ title, description, tableTitle, filterTitle, path, idKey, columns, searchKeys, searchPlaceholder, initialSort, drawer, rowsTransform, filters, rowActions, noCreate, noDelete, headerActions, reloadKey, limit = 100, intro }: ListPageProps) {
  const pathname = usePathname();
  const { menuFor, refresh, user } = useSession();
  const canEdit = Boolean(menuFor(pathname)?.isWritable);
  const canDelete = Boolean(menuFor(pathname)?.isDeletable);
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<{ record: Row; mode: DrawerMode } | null>(null); // { record, mode: "view" | "edit" | "create" }
  const [removing, setRemoving] = useState<number | string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    return api(`${path}?limit=${limit}`)
      .then((result) => setRows(rowsTransform ? rowsTransform(result.data) : result.data))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [path, reloadKey, limit]);

  useEffect(() => {
    load();
  }, [load]);

  const optionsColumn: Column = {
    key: "options",
    label: "Options",
    sortable: false,
    align: "right",
    className: "options-col",
    render: (row) => !drawer ? <RowMenu>{rowActions?.(row, load)}</RowMenu> : (
      <RowMenu label={`Options for ${row[drawer.titleKey]}`}>
        {rowActions?.(row, load)}
        <button type="button" className="icon-action view" onClick={() => setOpen({ record: row, mode: "view" })} aria-label={`View ${row[drawer.titleKey]}`} title="View">
          <Icon name="eye" size={16} strokeWidth={1.8} />
        </button>
        <button type="button" className="icon-action" onClick={() => setOpen({ record: row, mode: "edit" })} disabled={!canEdit} aria-label={`Edit ${row[drawer.titleKey]}`} title={canEdit ? "Edit" : "You cannot edit this"}>
          <Icon name="edit" size={16} strokeWidth={1.7} />
        </button>
        {(() => {
          const lock = drawer.deleteLock?.(row, user) || "";
          if (noDelete) return null;
          const allowed = canDelete && !lock;
          return (
            <button type="button" className="icon-action danger" onClick={() => remove(row)} disabled={!allowed || removing === row[idKey]} aria-label={`Remove ${row[drawer.titleKey]}`} title={lock || (canDelete ? "Remove" : "You cannot remove this")}>
              <Icon name="trash" size={16} strokeWidth={1.7} />
            </button>
          );
        })()}
      </RowMenu>
    ),
  };

  const remove = async (row: Row) => {
    if (!drawer) return;
    const name = row[drawer.titleKey];
    const sure = await toast.confirm({ title: `Remove ${name}?`, message: `This ${drawer.noun.toLowerCase()} will no longer appear anywhere.`, confirmLabel: "Remove", tone: "danger" });
    if (!sure) return;
    setRemoving(row[idKey]);
    try {
      await api(`${path}/${row[idKey]}`, { method: "DELETE" });
      toast.success(`${drawer.noun} removed`, `${name} was removed.`);
      await load();
      refresh?.();
    } catch (err) {
      toast.error(`Could not remove ${drawer.noun.toLowerCase()}`, err.message);
    } finally {
      setRemoving(null);
    }
  };

  const save = async (body: Row) => {
    if (!drawer || !open) return;
    if (open.mode === "create") {
      const created = await api(path, { method: "POST", body });
      toast.success(`${drawer.noun} added`, `${body[drawer.titleKey]} was created.`);
      if (drawer.onCreated) return drawer.onCreated(created?.data);
      await load();
      refresh?.();
      return;
    }
    await api(`${path}/${open.record[idKey]}`, { method: "PUT", body });
    toast.success(`${drawer.noun} updated`, `${body[drawer.titleKey] || open.record[drawer.titleKey]} was saved.`);
    await load();
    refresh?.(); // sidebar names/order/icons may have changed
  };

  const addButton = drawer && canEdit && !noCreate && (
          <button type="button" className="btn btn-primary btn-pill btn-icon" onClick={() => setOpen({ record: { isActive: 1, ...drawer.newRecord }, mode: "create" })}>
            <Icon name={drawer.noun === "User" ? "userPlus" : "plus"} size={16} strokeWidth={2} />
            Add {drawer.noun}
          </button>
        );

  return (
    <section>
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>{title}</h1>
          <p className="muted">{description}</p>
        </div>
        {headerActions ? <div className="row-actions">{headerActions(load)}{addButton}</div> : addButton}
      </header>
      {error && <div className="alert alert-error">{error}</div>}
      {intro}
      <DataTable
        rows={rows}
        rowKey={(row) => row[idKey]}
        columns={drawer || rowActions ? [...columns, optionsColumn] : columns}
        filters={filters}
        loading={loading}
        title={tableTitle || title}
        filterTitle={filterTitle}
        searchKeys={searchKeys}
        searchPlaceholder={searchPlaceholder}
        initialSort={initialSort}
      />
      {drawer && open && (
        <RecordDrawer
          key={`${open.record[idKey] ?? "new"}-${open.mode}`}
          config={drawer}
          record={open.record}
          rows={rows}
          mode={open.mode}
          canEdit={canEdit}
          onClose={() => setOpen(null)}
          onSave={save}
          onError={(message) => toast.error(`Could not save ${drawer.noun.toLowerCase()}`, message)}
        />
      )}
    </section>
  );
}

export { statusColumn as activeColumn };
