"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import { StatusChip } from "@/lib/format";

const drawer: DrawerConfig = {
  noun: "Page",
  icon: "list",
  titleKey: "title",
  subtitle: (p) => `/${p.slug}`,
  newRecord: { published: false },
  fields: [
    { key: "title", label: "Title", icon: "list", required: true, maxLength: 120 },
    { key: "slug", label: "Slug", icon: "idCard", required: true, maxLength: 120, validate: (v) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) ? "" : "Lowercase words joined by dashes") },
    { key: "body", label: "Body (Markdown)", icon: "edit", type: "textarea", rows: 16, hint: "Leave an empty line between paragraphs. ## makes a heading, - a list, [text](/link) a link" },
    { key: "seoTitle", label: "SEO title", icon: "search", maxLength: 70 },
    { key: "seoDescription", label: "SEO description", icon: "search", maxLength: 160 },
    { key: "published", label: "Published", icon: "check", type: "boolean" },
  ],
};

export default function PagesPage() {
  return (
    <ListPage
      title="Pages"
      description="About, shipping, returns policy and other text pages."
      tableTitle="Pages"
      filterTitle="Page Filter"
      path="/admin/cms/pages"
      idKey="pageId"
      searchKeys={["title", "slug"]}
      searchPlaceholder="Search by title or slug..."
      drawer={drawer}
      columns={[
        { key: "title", label: "Title" },
        { key: "slug", label: "Slug", render: (row) => <span className="mono">/{row.slug}</span> },
        { key: "published", label: "State", render: (row) => <StatusChip value={row.published ? "published" : "draft"} /> },
        activeColumn,
      ]}
    />
  );
}
