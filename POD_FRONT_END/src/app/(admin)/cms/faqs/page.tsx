"use client";

import type { DrawerConfig } from "@/lib/types";
import ListPage, { activeColumn } from "@/components/ListPage";

const drawer: DrawerConfig = {
  noun: "FAQ",
  icon: "info",
  titleKey: "question",
  subtitle: (f) => f.groupName || "FAQ",
  newRecord: { sort: 0 },
  fields: [
    { key: "question", label: "Question", icon: "info", required: true, maxLength: 255 },
    { key: "answer", label: "Answer", icon: "edit", type: "textarea", rows: 6, required: true },
    { key: "groupName", label: "Group", icon: "list", maxLength: 60, hint: "e.g. Shipping, Returns" },
    { key: "sort", label: "Sort order", icon: "list", type: "number" },
  ],
};

export default function FaqsPage() {
  return (
    <ListPage
      title="FAQs"
      description="Questions and answers shown on the help page."
      tableTitle="FAQs"
      filterTitle="FAQ Filter"
      path="/admin/cms/faqs"
      idKey="faqId"
      searchKeys={["question", "groupName"]}
      searchPlaceholder="Search by question or group..."
      initialSort={{ key: "groupName", direction: "asc" }}
      drawer={drawer}
      columns={[
        { key: "question", label: "Question" },
        { key: "groupName", label: "Group", render: (row) => row.groupName || "—" },
        { key: "sort", label: "Sort" },
        activeColumn,
      ]}
    />
  );
}
