"use client";

import ListPage, { activeColumn } from "@/components/ListPage";
import Icon from "@/components/Icon";

// Icon names the sidebar can draw (see components/Icon.jsx).
const ICON_OPTIONS = [
  { value: "home", label: "home" },
  { value: "users", label: "users" },
  { value: "userGroup", label: "userGroup" },
  { value: "user", label: "user" },
  { value: "userPlus", label: "userPlus" },
  { value: "shield", label: "shield" },
  { value: "shieldCheck", label: "shieldCheck" },
  { value: "building", label: "building" },
  { value: "menu", label: "menu" },
  { value: "list", label: "list" },
  { value: "lock", label: "lock" },
  { value: "bell", label: "bell" },
  { value: "mail", label: "mail" },
  { value: "info", label: "info" },
  { value: "filter", label: "filter" },
  { value: "search", label: "search" },
  { value: "idCard", label: "idCard" },
  { value: "power", label: "power" },
  { value: "check", label: "check" },
  { value: "edit", label: "edit" },
  { value: "eye", label: "eye" },
  { value: "box", label: "box" },
  { value: "truck", label: "truck" },
  { value: "tag", label: "tag" },
  { value: "shirt", label: "shirt" },
  { value: "cart", label: "cart" },
  { value: "chart", label: "chart" },
];

// Top-level menus (other than this one) can be parents; only two levels.
const parentOptions = (rows, record) => [
  { value: "", label: "None (top-level menu)" },
  ...rows.filter((m) => !m.parentId && m.id !== record.id).map((m) => ({ value: m.id, label: m.menuName })),
];

// View / edit / add drawer. The route is set once when the menu is added (pages and the login guard are tied to it).
// A submenu has a parent; the sidebar shows it nested under that parent. New menus open to Super Admin.
const menuDrawer = {
  noun: "Menu",
  icon: "menu",
  titleKey: "menuName",
  subtitle: (menu) => menu.route,
  fields: [
    { key: "menuName", label: "Menu Name", icon: "list", required: true, maxLength: 100 },
    {
      key: "route",
      label: "Route",
      icon: "info",
      readOnly: true,
      required: true,
      hint: "e.g. /inventory or /inventory/stock",
      validate: (value) => (/^\/[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(value) ? "" : "Lowercase path like /inventory/stock"),
    },
    { key: "parentId", label: "Parent Menu", icon: "menu", type: "select", options: parentOptions, hint: "Pick one to make this a submenu" },
    { key: "icon", label: "Icon", icon: "eye", type: "select", options: ICON_OPTIONS },
    {
      key: "sortOrder",
      label: "Order",
      icon: "filter",
      type: "number",
      required: true,
      hint: "Position in the sidebar (1 = top)",
      validate: (value) => (Number.isInteger(Number(value)) && Number(value) >= 0 ? "" : "Enter a whole number, 0 or more"),
    },
  ],
  newRecord: { icon: "list", sortOrder: 1, parentId: "" },
  deleteLock: (menu) => (menu.route === "/menu-management" ? "Menu Management cannot be removed" : ""),
  statusLock: (menu) => (menu.route === "/menu-management" ? "Menu Management stays active so it can always be reached." : ""),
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
      searchKeys={["menuName", "route"]}
      searchPlaceholder="Search by menu name or route..."
      initialSort={{ key: "sortOrder", direction: "asc" }}
      drawer={menuDrawer}
      rowsTransform={(rows) => rows.map((m) => ({ ...m, parentId: m.parentId ?? "", parentName: rows.find((p) => p.id === m.parentId)?.menuName || "" }))}
      columns={[
        { key: "sortOrder", label: "Order" },
        { key: "menuName", label: "Menu" },
        { key: "parentId", label: "Parent", render: (row) => row.parentName || "—" },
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
