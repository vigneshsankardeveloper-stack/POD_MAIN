"use client";

import ListPage, { activeColumn } from "@/components/ListPage";
import { day } from "@/lib/format";

const drawer = {
  noun: "Announcement",
  icon: "bell",
  titleKey: "text",
  subtitle: (a) => (a.couponCode ? `Coupon ${a.couponCode}` : "Announcement bar"),
  fields: [
    { key: "text", label: "Text", icon: "bell", required: true, maxLength: 200 },
    { key: "couponCode", label: "Coupon code", icon: "tag", maxLength: 40 },
    { key: "startsAt", label: "Starts", icon: "check", type: "datetime" },
    { key: "endsAt", label: "Ends", icon: "x", type: "datetime" },
  ],
};

export default function AnnouncementsPage() {
  return (
    <ListPage
      title="Announcements"
      description="The strip across the top of the store."
      tableTitle="Announcements"
      filterTitle="Announcement Filter"
      path="/admin/cms/announcements"
      searchKeys={["text", "couponCode"]}
      searchPlaceholder="Search by text or coupon..."
      drawer={drawer}
      columns={[
        { key: "text", label: "Text" },
        { key: "couponCode", label: "Coupon", render: (row) => (row.couponCode ? <span className="mono">{row.couponCode}</span> : "—") },
        { key: "startsAt", label: "Starts", render: (row) => day(row.startsAt) },
        { key: "endsAt", label: "Ends", render: (row) => day(row.endsAt) },
        activeColumn,
      ]}
    />
  );
}
