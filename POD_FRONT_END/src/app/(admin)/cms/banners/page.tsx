"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";
import { filterOn, optionsOf, day, words } from "@/lib/format";

const drawer: DrawerConfig = {
  noun: "Banner",
  icon: "box",
  titleKey: "title",
  subtitle: (b) => words(b.placement),
  newRecord: { placement: "home_hero", sort: 0 },
  fields: [
    { key: "title", label: "Title", icon: "box", required: true, maxLength: 120 },
    { key: "placement", label: "Placement", icon: "list", type: "select", options: optionsOf(["home_hero", "category"]) },
    { key: "desktopImageKey", label: "Desktop image", icon: "box", type: "upload", uploadPath: () => "/admin/media?for=banners", viewPath: (key) => `/store/${key}`, hint: "Wide image, about 1920 × 640" },
    { key: "mobileImageKey", label: "Mobile image", icon: "box", type: "upload", uploadPath: () => "/admin/media?for=banners", viewPath: (key) => `/store/${key}`, hint: "Optional. Tall image, about 800 × 1000; empty = desktop image" },
    { key: "linkUrl", label: "Link", icon: "at", maxLength: 255 },
    { key: "startsAt", label: "Starts", icon: "check", type: "datetime" },
    { key: "endsAt", label: "Ends", icon: "x", type: "datetime" },
    { key: "sort", label: "Sort order", icon: "list", type: "number" },
  ],
};

export default function BannersPage() {
  return (
    <ListPage
      title="Banners"
      description="Hero and category banners, shown between their start and end dates."
      tableTitle="Banners"
      filterTitle="Banner Filter"
      path="/admin/cms/banners"
      idKey="bannerId"
      searchKeys={["title"]}
      searchPlaceholder="Search by title..."
      initialSort={{ key: "sort", direction: "asc" }}
      filters={[filterOn("placement", "Placement", ["home_hero", "category"])]}
      drawer={drawer}
      columns={[
        { key: "title", label: "Title" },
        { key: "placement", label: "Placement", render: (row) => words(row.placement) },
        { key: "startsAt", label: "Starts", render: (row) => day(row.startsAt) },
        { key: "endsAt", label: "Ends", render: (row) => day(row.endsAt) },
        { key: "sort", label: "Sort" },
        activeColumn,
      ]}
    />
  );
}
