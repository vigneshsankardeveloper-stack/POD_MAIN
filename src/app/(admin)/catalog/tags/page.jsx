"use client";

import ListPage, { activeColumn } from "@/components/ListPage";

// Tags (doc 02 D2): a synonym points at the tag it merges into, so search treats both as one.
const drawer = {
  noun: "Tag",
  icon: "tag",
  titleKey: "name",
  subtitle: (t) => t.slug,
  fields: [
    { key: "name", label: "Name", icon: "tag", required: true, maxLength: 60 },
    { key: "slug", label: "Slug", icon: "idCard", maxLength: 80, hint: "Left blank, it is made from the name" },
    { key: "synonymOf", label: "Synonym of", icon: "list", type: "select", options: (rows, record) => [{ value: "", label: "— Not a synonym —" }, ...rows.filter((t) => t.id !== record.id && !t.synonymOf).map((t) => ({ value: t.id, label: t.name }))] },
  ],
};

export default function TagsPage() {
  return (
    <ListPage
      title="Tags"
      description="Words that group designs for search and filters. Merge duplicates by marking one as a synonym."
      tableTitle="Tags"
      filterTitle="Tag Filter"
      path="/admin/tags"
      searchKeys={["name", "slug"]}
      searchPlaceholder="Search by tag name or slug..."
      initialSort={{ key: "name", direction: "asc" }}
      drawer={drawer}
      rowsTransform={(rows) => rows.map((t) => ({ ...t, synonymName: rows.find((x) => x.id === t.synonymOf)?.name || "" }))}
      columns={[
        { key: "name", label: "Name" },
        { key: "slug", label: "Slug", render: (row) => <span className="mono">{row.slug}</span> },
        { key: "synonymName", label: "Synonym of", render: (row) => row.synonymName || "—" },
        activeColumn,
      ]}
    />
  );
}
