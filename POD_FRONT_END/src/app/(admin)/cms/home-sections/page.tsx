"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import { filterOn, optionsOf, words } from "@/lib/format";

const TYPES = ["new_drops", "featured", "collections", "categories", "meet_artist"];
const drawer: DrawerConfig = {
  noun: "Home Section",
  icon: "home",
  titleKey: "title",
  subtitle: (s) => words(s.type),
  newRecord: { type: "new_drops", sort: 0 },
  fields: [
    { key: "title", label: "Title", icon: "home", required: true, maxLength: 120 },
    { key: "type", label: "Type", icon: "list", type: "select", options: optionsOf(TYPES) },
    { key: "config", label: "Settings (JSON)", icon: "filter", type: "json", hint: 'e.g. {"limit":8} or {"collectionIds":[2]}' },
    { key: "sort", label: "Sort order", icon: "list", type: "number" },
  ],
};

export default function HomeSectionsPage() {
  return (
    <ListPage
      title="Home Sections"
      description="The blocks on the store's home page, in order."
      tableTitle="Sections"
      filterTitle="Section Filter"
      path="/admin/cms/home-sections"
      idKey="homeSectionId"
      searchKeys={["title"]}
      searchPlaceholder="Search by title..."
      initialSort={{ key: "sort", direction: "asc" }}
      filters={[filterOn("type", "Type", TYPES)]}
      drawer={drawer}
      columns={[
        { key: "title", label: "Title" },
        { key: "type", label: "Type", render: (row) => words(row.type) },
        { key: "sort", label: "Sort" },
        activeColumn,
      ]}
    />
  );
}
