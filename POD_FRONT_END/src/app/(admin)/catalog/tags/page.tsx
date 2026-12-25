"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";

// Tags (doc 02 D2): a synonym points at the tag it merges into, so search treats both as one.
const drawer: DrawerConfig = {
  noun: "Tag",
  icon: "tag",
  titleKey: "name",
  subtitle: (t) => t.slug,
  fields: [
    { key: "name", label: "Name", icon: "tag", required: true, maxLength: 60 },
    { key: "slug", label: "Slug", icon: "idCard", maxLength: 80, hint: "Left blank, it is made from the name" },
    { key: "synonymOfTagId", label: "Synonym of", icon: "list", type: "select", options: (rows, record) => [{ value: "", label: "— Not a synonym —" }, ...rows.filter((t) => t.tagId !== record.tagId && !t.synonymOfTagId).map((t) => ({ value: t.tagId, label: t.name }))] },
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
      idKey="tagId"
      searchKeys={["name", "slug"]}
      searchPlaceholder="Search by tag name or slug..."
      initialSort={{ key: "name", direction: "asc" }}
      drawer={drawer}
      rowsTransform={(rows) => rows.map((t) => ({ ...t, synonymName: rows.find((x) => x.tagId === t.synonymOfTagId)?.name || "" }))}
      columns={[
        { key: "name", label: "Name" },
        { key: "slug", label: "Slug", render: (row) => <span className="mono">{row.slug}</span> },
        { key: "synonymName", label: "Synonym of", render: (row) => row.synonymName || "—" },
        activeColumn,
      ]}
    />
  );
}
