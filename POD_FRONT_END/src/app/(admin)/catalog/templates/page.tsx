"use client";

import type { DrawerConfig, Row } from "@/lib/types";
import { useEffect, useState } from "react";
import ListPage from "@/components/ListPage";
import { api } from "@/lib/api";
import { filterOn, optionsOf, when, words } from "@/lib/format";

// Mockup templates (doc 04 §4.4): one per style × colour × view; every save is a new version.
// Layer images are uploaded from the form. Left empty, the base photo is the colour's product photo and the
// placement follows the style's print area, so a template can be just style + colour + view.
export default function TemplatesPage() {
  const [styles, setStyles] = useState<Row[]>([]);
  useEffect(() => {
    api("/admin/options")
      .then(({ data }) => setStyles(data.productTypes.flatMap((t: any) => t.styles.map((s: any) => ({ ...s, typeName: t.name })))))
      .catch(() => {});
  }, []);

  const drawer: DrawerConfig = {
    noun: "Template",
    icon: "shirt",
    titleKey: "label",
    subtitle: (t) => `Version ${t.version}`,
    hideStatus: true,
    newRecord: { view: "front", displacementStrength: 0 },
    // Rendered with a test card so placement and shading can be checked before any design uses it.
    extra: ({ record }) => (
      <section className="form-section">
        <h3 className="section-title section-title-plain"><span>Preview</span></h3>
        <img src={`/api/admin/templates/${record.mockupTemplateId}/preview?v=${record.version}`} alt="Template preview with a test design" style={{ width: "100%", borderRadius: 12 }} />
      </section>
    ),
    fields: [
      { key: "productStyleId", label: "Style", icon: "box", type: "select", required: true, readOnly: true, options: [{ value: "", label: "— Choose —" }, ...styles.map((s) => ({ value: s.productStyleId, label: `${s.typeName} · ${s.name}` }))] },
      { key: "styleColourId", label: "Colour", icon: "tag", type: "select", required: true, readOnly: true, options: [{ value: "", label: "— Choose —" }, ...styles.flatMap((s) => (s.colours || []).map((c: any) => ({ value: c.styleColourId, label: `${s.name} · ${c.name}` })))] },
      { key: "view", label: "View", icon: "eye", type: "select", readOnly: true, options: optionsOf(["front", "back", "wrap"]) },
      { key: "baseImageKey", label: "Base photo", icon: "box", type: "upload", uploadPath: (v) => (v.productStyleId ? `/admin/templates/files?productStyleId=${v.productStyleId}` : null), viewPath: (key) => `/admin/templates/files?key=${encodeURIComponent(key)}`, hint: "Optional. Empty = the colour's product photo" },
      { key: "quad", label: "Print corners (JSON)", icon: "filter", type: "json", hint: "Optional. Empty = follows the print area. For an angled product: 4 [x, y] pixel points, TL, TR, BR, BL" },
      { key: "maskKey", label: "Mask", icon: "box", type: "upload", uploadPath: (v) => (v.productStyleId ? `/admin/templates/files?productStyleId=${v.productStyleId}` : null), viewPath: (key) => `/admin/templates/files?key=${encodeURIComponent(key)}`, hint: "Optional. White = printable, black = not (e.g. hide behind a handle)" },
      { key: "displacementKey", label: "Displacement map", icon: "box", type: "upload", uploadPath: (v) => (v.productStyleId ? `/admin/templates/files?productStyleId=${v.productStyleId}` : null), viewPath: (key) => `/admin/templates/files?key=${encodeURIComponent(key)}`, hint: "Optional. Grey image of folds; mid-grey = no shift" },
      { key: "displacementStrength", label: "Displacement strength", icon: "chart", type: "number", hint: "Pixels the design may shift; 0 = off" },
      { key: "shadingKey", label: "Shading layer", icon: "box", type: "upload", uploadPath: (v) => (v.productStyleId ? `/admin/templates/files?productStyleId=${v.productStyleId}` : null), viewPath: (key) => `/admin/templates/files?key=${encodeURIComponent(key)}`, hint: "Optional. Empty = uses the photo's own light and shadow" },
      { key: "highlightKey", label: "Highlight layer", icon: "box", type: "upload", uploadPath: (v) => (v.productStyleId ? `/admin/templates/files?productStyleId=${v.productStyleId}` : null), viewPath: (key) => `/admin/templates/files?key=${encodeURIComponent(key)}`, hint: "Optional. Bright reflections laid over the print" },
    ],
  };

  return (
    <ListPage
      title="Mockup Templates"
      description="Turns a flat design into a realistic product photo. Pick style, colour and view; everything else is optional. Saving creates a new version."
      tableTitle="Current Templates"
      filterTitle="Template Filter"
      path="/admin/templates"
      idKey="mockupTemplateId"
      searchKeys={["label"]}
      searchPlaceholder="Search by style or colour..."
      filters={[filterOn("view", "View", ["front", "back", "wrap"])]}
      drawer={drawer}
      rowsTransform={(rows) => rows.map((t) => ({ ...t, label: `${t.style?.name || ""} · ${t.colour?.name || ""} · ${t.view}` }))}
      columns={[
        { key: "label", label: "Template" },
        { key: "view", label: "View", render: (row) => words(row.view) },
        { key: "version", label: "Version" },
        { key: "baseImageKey", label: "Base photo", render: (row) => (row.baseImageKey ? "Own photo" : "Colour photo") },
        { key: "createdAt", label: "Saved", render: (row) => when(row.createdAt) },
      ]}
    />
  );
}
