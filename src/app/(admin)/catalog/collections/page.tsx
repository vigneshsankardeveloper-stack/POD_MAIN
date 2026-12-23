"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import { filterOn, optionsOf, day, words } from "@/lib/format";

// Collections (doc 02 D5): manual = designs picked in the studio; rule = { "tagIds": [..], "productTypeIds": [..] }.
const drawer: DrawerConfig = {
  noun: "Collection",
  icon: "list",
  titleKey: "title",
  subtitle: (c) => `${words(c.type)} collection · /${c.slug}`,
  newRecord: { type: "manual", sort: 0 },
  fields: [
    { key: "title", label: "Title", icon: "list", required: true, maxLength: 120 },
    { key: "slug", label: "Slug", icon: "idCard", required: true, maxLength: 120, validate: (v) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) ? "" : "Lowercase words joined by dashes") },
    { key: "type", label: "Type", icon: "filter", type: "select", options: optionsOf(["manual", "rule"]) },
    { key: "rule", label: "Rule (JSON)", icon: "filter", type: "json", hint: 'Rule collections only, e.g. {"tagIds":[1,2]}' },
    { key: "intro", label: "Intro", icon: "info", maxLength: 500 },
    { key: "bannerKey", label: "Banner image", icon: "box", type: "upload", uploadPath: () => "/admin/media?for=collections", viewPath: (key) => `/store/${key}`, hint: "Wide image at the top of the collection page" },
    { key: "startsAt", label: "Starts", icon: "check", type: "datetime" },
    { key: "endsAt", label: "Ends", icon: "x", type: "datetime" },
    { key: "sort", label: "Sort order", icon: "list", type: "number" },
  ],
};

export default function CollectionsPage() {
  return (
    <ListPage
      title="Collections"
      description="Curated groups of designs for the store's collection pages."
      tableTitle="Collections"
      filterTitle="Collection Filter"
      path="/admin/collections"
      idKey="collectionId"
      searchKeys={["title", "slug"]}
      searchPlaceholder="Search by title or slug..."
      initialSort={{ key: "sort", direction: "asc" }}
      filters={[filterOn("type", "Type", ["manual", "rule"])]}
      drawer={drawer}
      columns={[
        { key: "title", label: "Title" },
        { key: "slug", label: "Slug", render: (row) => <span className="mono">{row.slug}</span> },
        { key: "type", label: "Type", render: (row) => words(row.type) },
        { key: "startsAt", label: "Starts", render: (row) => day(row.startsAt) },
        { key: "endsAt", label: "Ends", render: (row) => day(row.endsAt) },
        { key: "sort", label: "Sort" },
        activeColumn,
      ]}
    />
  );
}
