"use client";

import { useRouter } from "next/navigation";
import type { DrawerConfig } from "@/lib/types";
import Icon from "@/components/Icon";
import ListPage, { activeColumn } from "@/components/ListPage";
import { day } from "@/lib/format";

const drawer: DrawerConfig = {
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
  const router = useRouter();
  return (
    <ListPage
      title="Announcements"
      description="The strip across the top of the store. Use Send on a row to email or WhatsApp it to customers."
      tableTitle="Announcements"
      filterTitle="Announcement Filter"
      path="/admin/cms/announcements"
      idKey="announcementId"
      searchKeys={["text", "couponCode"]}
      searchPlaceholder="Search by text or coupon..."
      drawer={drawer}
      rowActions={(row) => (
        <button type="button" className="btn btn-outline btn-pill btn-icon btn-sm" title="Email or WhatsApp this to customers, and see the send log" onClick={() => router.push(`/cms/announcements/${row.announcementId}`)}>
          <Icon name="mail" size={15} strokeWidth={1.8} />
          Send
        </button>
      )}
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
