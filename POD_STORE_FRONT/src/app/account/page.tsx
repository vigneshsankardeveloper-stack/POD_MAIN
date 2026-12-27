import type { Metadata } from "next";
import Account from "@/components/Account";
import { loadSite } from "@/lib/server";

export const metadata: Metadata = { title: "Your account · Shunya", robots: { index: false } };
export default async function AccountPage() {
  const { pages } = await loadSite();
  return <Account contact={pages.some((p) => p.slug === "contact")} />;
}
