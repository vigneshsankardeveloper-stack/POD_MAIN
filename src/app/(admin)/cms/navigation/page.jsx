"use client";

import ListPage, { activeColumn } from "@/components/ListPage";

const drawer = {
  noun: "Menu Link",
  icon: "menu",
  titleKey: "label",
  subtitle: (n) => n.linkUrl,
  newRecord: { sort: 0 },
  fields: [
    { key: "label", label: "Label", icon: "menu", required: true, maxLength: 60 },
    { key: "linkUrl", label: "Link", icon: "at", required: true, maxLength: 255 },
    { key: "parentId", label: "Parent", icon: "list", type: "select", options: (rows, record) => [{ value: "", label: "— Top level —" }, ...rows.filter((n) => n.id !== record.id && !n.parentId).map((n) => ({ value: n.id, label: n.label }))] },
    { key: "sort", label: "Sort order", icon: "list", type: "number" },
  ],
};

export default function NavigationPage() {
  return (
    <ListPage
      title="Store Navigation"
      description="Links in the store's header menu."
      tableTitle="Menu Links"
      filterTitle="Link Filter"
      path="/admin/cms/navigation"
      searchKeys={["label", "linkUrl"]}
      searchPlaceholder="Search by label or link..."
      initialSort={{ key: "sort", direction: "asc" }}
      drawer={drawer}
      rowsTransform={(rows) => rows.map((n) => ({ ...n, parentLabel: rows.find((p) => p.id === n.parentId)?.label || "" }))}
      columns={[
        { key: "label", label: "Label" },
        { key: "linkUrl", label: "Link", render: (row) => <span className="mono">{row.linkUrl}</span> },
        { key: "parentLabel", label: "Parent", render: (row) => row.parentLabel || "—" },
        { key: "sort", label: "Sort" },
        activeColumn,
      ]}
    />
  );
}
