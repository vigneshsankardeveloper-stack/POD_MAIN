"use client";

import type { DrawerConfig, Row } from "@/lib/types";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import ListPage, { activeColumn } from "@/components/ListPage";
import Icon from "@/components/Icon";
import { api } from "@/lib/api";
import { filterOn, optionsOf, rupees, percent, words } from "@/lib/format";

// Base products (doc 04): product types (GST, HSN) and their styles (price, MRP, cost). Colours, SKUs,
// print spec and print areas are on each style's page.
const typeDrawer: DrawerConfig = {
  noun: "Product Type",
  icon: "shirt",
  titleKey: "name",
  subtitle: (t: any) => `${words(t.category)} · HSN ${t.hsn || "—"}`,
  newRecord: { category: "clothing", sort: 0 },
  fields: [
    { key: "name", label: "Name", icon: "shirt", required: true, maxLength: 80 },
    { key: "slug", label: "Slug", icon: "idCard", required: true, maxLength: 80, validate: (v: any) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) ? "" : "Lowercase words joined by dashes") },
    { key: "category", label: "Category", icon: "list", type: "select", options: optionsOf(["clothing", "accessories", "prints"]) },
    { key: "hsn", label: "HSN code", icon: "idCard", maxLength: 10 },
    { key: "gstRateBp", label: "GST rate (%)", icon: "chart", type: "percent", required: true },
    { key: "sort", label: "Sort order", icon: "list", type: "number" },
  ],
};

const styleDrawer = (types: any): DrawerConfig => ({
  noun: "Style",
  icon: "box",
  titleKey: "name",
  subtitle: (s: any) => s.productType?.name || "Style",
  fields: [
    { key: "productTypeId", label: "Product type", icon: "shirt", type: "select", required: true, options: [{ value: "", label: "— Choose —" }, ...types.map((t: any) => ({ value: t.productTypeId, label: t.name }))] },
    { key: "name", label: "Name", icon: "box", required: true, maxLength: 80 },
    { key: "slug", label: "Slug", icon: "idCard", required: true, maxLength: 80, validate: (v: any) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) ? "" : "Lowercase words joined by dashes") },
    { key: "defaultPrice", label: "Price (₹)", icon: "tag", type: "money", required: true },
    { key: "defaultMrp", label: "MRP (₹)", icon: "tag", type: "money", required: true },
    { key: "productionCost", label: "Production cost (₹)", icon: "chart", type: "money" },
    { key: "weightG", label: "Weight (g)", icon: "box", type: "number" },
    { key: "sizeChart", label: "Size chart (JSON)", icon: "list", type: "json" },
  ],
});

export default function ProductsPage() {
  const router = useRouter();
  const [view, setView] = useState("styles");
  const [types, setTypes] = useState<Row[]>([]);
  useEffect(() => {
    api("/admin/product-types?limit=200").then((r) => setTypes(r.data)).catch(() => {});
  }, [view]);

  const toggle = () => (
    <button type="button" className="btn btn-outline btn-pill btn-icon" onClick={() => setView(view === "styles" ? "types" : "styles")}>
      <Icon name={view === "styles" ? "shirt" : "box"} size={17} strokeWidth={1.8} />
      {view === "styles" ? "Product Types" : "Styles"}
    </button>
  );

  if (view === "types") {
    return (
      <ListPage
        key="types"
        title="Product Types"
        description="T-shirts, hoodies, mugs, posters: each with its GST rate and HSN code."
        tableTitle="Product Types"
        filterTitle="Type Filter"
        path="/admin/product-types"
        idKey="productTypeId"
        searchKeys={["name", "slug", "hsn"]}
        searchPlaceholder="Search by name, slug or HSN..."
        initialSort={{ key: "sort", direction: "asc" }}
        filters={[filterOn("category", "Category", ["clothing", "accessories", "prints"])]}
        headerActions={toggle}
        drawer={typeDrawer}
        columns={[
          { key: "name", label: "Name" },
          { key: "category", label: "Category", render: (row) => words(row.category) },
          { key: "hsn", label: "HSN", render: (row) => <span className="mono">{row.hsn || "—"}</span> },
          { key: "gstRateBp", label: "GST", render: (row) => percent(row.gstRateBp) },
          { key: "sort", label: "Sort" },
          activeColumn,
        ]}
      />
    );
  }

  return (
    <ListPage
      key="styles"
      title="Base Products"
      description="Blank styles with their prices. Open a style for photos, colours, sizes, print spec and print areas."
      tableTitle="Styles"
      filterTitle="Style Filter"
      path="/admin/styles"
      idKey="productStyleId"
      searchKeys={["name", "slug", (row) => row.productType?.name]}
      searchPlaceholder="Search by style or product type..."
      filters={[{ key: "type", label: "Product type", options: types.map((t) => ({ value: String(t.productTypeId), label: t.name })), getValue: (row) => String(row.productTypeId) }]}
      headerActions={toggle}
      drawer={{ ...styleDrawer(types), onCreated: (style) => style?.productStyleId && router.push(`/catalog/products/${style.productStyleId}`) }}
      rowActions={(row) => (
        <button type="button" className="icon-action" onClick={() => router.push(`/catalog/products/${row.productStyleId}`)} aria-label={`Set up ${row.name}`} title="Photos, colours, sizes, print spec">
          <Icon name="list" size={16} strokeWidth={1.7} />
        </button>
      )}
      columns={[
        { key: "name", label: "Style" },
        { key: "productType", label: "Product type", sortValue: (row) => row.productType?.name, render: (row) => row.productType?.name || "—" },
        { key: "defaultPrice", label: "Price", align: "right", render: (row) => rupees(row.defaultPrice) },
        { key: "defaultMrp", label: "MRP", align: "right", render: (row) => rupees(row.defaultMrp) },
        { key: "colours", label: "Colours", sortValue: (row) => row.colours?.length, render: (row) => row.colours?.length || 0 },
        { key: "skus", label: "SKUs", sortValue: (row) => row.skus?.length, render: (row) => row.skus?.length || 0 },
        activeColumn,
      ]}
    />
  );
}
