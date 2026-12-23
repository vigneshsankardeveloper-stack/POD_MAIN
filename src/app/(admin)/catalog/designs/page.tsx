"use client";

import type { DrawerConfig } from "@/lib/types";
import { useRouter } from "next/navigation";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import { api } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { filterOn, when, StatusChip } from "@/lib/format";

// Designs (doc 02 D2, doc 04 studio): add a draft here, then open it in the studio for artwork,
// products, placement, details and pricing, and publishing.
const drawer: DrawerConfig = {
  noun: "Design",
  icon: "edit",
  titleKey: "title",
  subtitle: (d) => `/${d.slug}`,
  hideStatus: true,
  fields: [
    { key: "title", label: "Title", icon: "edit", required: true, maxLength: 60 },
    { key: "slug", label: "Slug", icon: "idCard", maxLength: 80, readOnly: true, hint: "Left blank, it is made from the title. Locked once published." },
    { key: "story", label: "Story", type: "textarea", rows: 7, maxLength: 1000, hint: "The story behind the design, shown on the product page. Up to 1000 characters." },
  ],
  deleteLock: (d) => (d.everPublished ? "Published designs are unpublished, not removed" : ""),
};

export default function DesignsPage() {
  const router = useRouter();
  const toast = useToast();
  const duplicate = async (row: any, reload: () => Promise<void>) => {
    try {
      const result = await api(`/admin/designs/${row.designId}/duplicate`, { method: "POST" });
      toast.success("Design duplicated", result.message);
      await reload();
    } catch (err) {
      toast.error("Could not duplicate", err.message);
    }
  };
  return (
    <ListPage
      title="Designs"
      description="Artwork and the products it is sold on. Open a design in the studio to set it up and publish it."
      tableTitle="Designs"
      filterTitle="Design Filter"
      path="/admin/designs"
      idKey="designId"
      searchKeys={["title", "slug", (row) => row.tags?.map((t: any) => t.name).join(" ")]}
      searchPlaceholder="Search by title, slug or tag..."
      filters={[filterOn("status", "Status", ["draft", "published", "unpublished"])]}
      drawer={{ ...drawer, onCreated: (design) => design?.designId && router.push(`/catalog/designs/${design.designId}`) }}
      rowActions={(row, reload) => (
        <>
          <button type="button" className="icon-action" onClick={() => router.push(`/catalog/designs/${row.designId}`)} aria-label={`Open ${row.title} in the studio`} title="Open studio">
            <Icon name="shirt" size={16} strokeWidth={1.7} />
          </button>
          <button type="button" className="icon-action" onClick={() => duplicate(row, reload)} aria-label={`Duplicate ${row.title}`} title="Duplicate">
            <Icon name="list" size={16} strokeWidth={1.7} />
          </button>
        </>
      )}
      columns={[
        { key: "title", label: "Title" },
        { key: "status", label: "Status", render: (row) => <StatusChip value={row.status} /> },
        { key: "enabledListings", label: "Products", render: (row) => `${row.enabledListings} of ${row.listingCount}` },
        { key: "tags", label: "Tags", sortValue: (row) => row.tags?.length, render: (row) => row.tags?.length || 0 },
        { key: "publishAt", label: "Scheduled", render: (row) => when(row.publishAt) },
        { key: "updatedAt", label: "Updated", render: (row) => when(row.updatedAt) },
      ]}
    />
  );
}
