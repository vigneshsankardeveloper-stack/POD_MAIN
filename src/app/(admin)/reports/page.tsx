"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/SessionProvider";

// Reports is a group; its pages are the individual reports. Open the first one this role can see.
export default function ReportsPage() {
  const router = useRouter();
  const { menus } = useSession();
  const group = menus.find((menu) => menu.route === "/reports");
  const first = group && menus.find((menu) => menu.parentMenuId === group.menuId);

  useEffect(() => {
    if (first) router.replace(first.route);
  }, [first, router]);

  return first ? null : <p className="muted">No reports are available to your role.</p>;
}
