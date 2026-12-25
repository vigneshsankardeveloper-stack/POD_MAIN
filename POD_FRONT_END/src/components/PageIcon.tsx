"use client";

import { usePathname } from "next/navigation";
import MenuIcon, { menuRouteFor } from "@/components/MenuIcon";
import { useSession } from "@/components/SessionProvider";

// The page's own menu icon (the same 3D lotus icon as the left menu), shown beside the page title.
// Put it first inside the page header's title block, before the <h1>.
export default function PageIcon({ size = 52 }: { size?: number }) {
  const pathname = usePathname();
  const { menuFor } = useSession();
  const route = menuRouteFor(pathname) ?? pathname;
  return (
    <span className="page-icon" aria-hidden="true">
      <MenuIcon route={route} icon={menuFor(route)?.icon || menuFor(pathname)?.icon} size={size} />
    </span>
  );
}
