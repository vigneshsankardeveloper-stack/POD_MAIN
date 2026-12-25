"use client";
// Records each store page a visitor opens.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { track } from "@/lib/track";

export default function PageTracker() {
  const pathname = usePathname();
  const recorded = useRef("");
  useEffect(() => {
    if (recorded.current === pathname) return;
    recorded.current = pathname;
    track({ action: "page_view", path: pathname });
  }, [pathname]);
  return null;
}
