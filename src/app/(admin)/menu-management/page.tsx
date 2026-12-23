"use client";

import type { DrawerConfig, Row } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import Icon from "@/components/Icon";
import { readable } from "@/lib/format";

// Icon names the sidebar can draw (see components/Icon.tsx).
const ICON_OPTIONS = [
  { value: "home", label: readable("home") },
  { value: "users", label: readable("users") },
  { value: "userGroup", label: readable("userGroup") },
  { value: "user", label: readable("user") },
  { value: "userPlus", label: readable("userPlus") },
  { value: "shield", label: readable("shield") },
  { value: "shieldCheck", label: readable("shieldCheck") },
  { value: "building", label: readable("building") },
  { value: "menu", label: readable("menu") },
  { value: "list", label: readable("list") },
  { value: "lock", label: readable("lock") },
  { value: "bell", label: readable("bell") },
  { value: "mail", label: readable("mail") },
  { value: "info", label: readable("info") },
  { value: "filter", label: readable("filter") },
  { value: "search", label: readable("search") },
  { value: "idCard", label: readable("idCard") },
  { value: "power", label: readable("power") },
  { value: "check", label: readable("check") },
  { value: "edit", label: readable("edit") },
  { value: "eye", label: readable("eye") },
  { value: "box", label: readable("box") },
  { value: "truck", label: readable("truck") },
  { value: "tag", label: readable("tag") },
  { value: "shirt", label: readable("shirt") },
  { value: "cart", label: readable("cart") },
  { value: "chart", label: readable("chart") },
  { value: "heart", label: readable("heart") },
];

// Top-level menus (other than this one) can be parents; only two levels.
const parentOptions = (rows: any, record: any) => [
  { value: "", label: "None (top-level menu)" },
  ...rows.filter((m: any) => !m.parentMenuId && m.menuId !== record.menuId).map((m: any) => ({ value: m.menuId, label: m.menuName })),
];

// View / edit / add drawer. The route is set once when the menu is added (pages and the login guard are tied to it).
// A submenu has a parent; the sidebar shows it nested under that parent. New menus open to Super Admin.
const menuDrawer: DrawerConfig = {
  noun: "Menu",
  icon: "menu",
  titleKey: "menuName",
  subtitle: (menu: Row) => menu.route,
  fields: [
    { key: "menuName", label: "Menu Name", icon: "list", required: true, maxLength: 100 },
    {
      key: "route",
      label: "Route",
      icon: "info",
      readOnly: true,
      required: true,
      hint: "e.g. /inventory or /inventory/stock",
      validate: (value: any) => (/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(value) ? "" : "Lowercase path like /inventory/stock"),
    },
    { key: "parentMenuId", label: "Parent Menu", icon: "menu", type: "select", options: parentOptions, hint: "Pick one to make this a submenu" },
    { key: "icon", label: "Icon", icon: "eye", type: "select", options: ICON_OPTIONS },
    {
      key: "sortOrder",
      label: "Order",
      icon: "filter",
      type: "number",
      required: true,
      hint: "Position in the sidebar (1 = top)",
      validate: (value: any) => (Number.isInteger(Number(value)) && Number(value) >= 0 ? "" : "Enter a whole number, 0 or more"),
    },
  ],
  newRecord: { icon: "list", sortOrder: 1, parentMenuId: "" },
  deleteLock: (menu: Row) => (menu.route === "/menu-management" ? "Menu Management cannot be removed" : ""),
  statusLock: (menu: Row) => (menu.route === "/menu-management" ? "Menu Management stays active so it can always be reached." : ""),
};

export default function MenuManagementPage() {
  // parentName is added by ListPage's rowsTransform below.
  return (
    <ListPage
      title="Menu Management"
      description="Add menus and submenus for the sidebar. New menus open to Super Admin; give other roles access in Role Management."
      tableTitle="Menus"
      filterTitle="Menu Filter"
      path="/menus"
      idKey="menuId"
      searchKeys={["menuName", "route"]}
      searchPlaceholder="Search by menu name or route..."
      initialSort={{ key: "sortOrder", direction: "asc" }}
      drawer={menuDrawer}
      rowsTransform={(rows) => rows.map((m) => ({ ...m, parentMenuId: m.parentMenuId ?? "", parentName: rows.find((p) => p.menuId === m.parentMenuId)?.menuName || "" }))}
      columns={[
        { key: "sortOrder", label: "Order" },
        { key: "menuName", label: "Menu" },
        { key: "parentMenuId", label: "Parent", render: (row) => row.parentName || "—" },
        { key: "route", label: "Route", render: (row) => <span className="mono">{row.route}</span> },
        {
          key: "icon",
          label: "Icon",
          render: (row) => (row.icon ? <span className="icon-cell"><Icon name={row.icon} size={16} />{row.icon}</span> : "—"),
        },
        activeColumn,
      ]}
    />
  );
}
