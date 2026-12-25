import Icon from "@/components/Icon";

// 3D lotus icons for the left menu, picked by the menu's route (files in public/menu-icons, 128px, transparent).
// A route that is not listed here falls back to the line icon saved on the menu.
// All 60 files are in public/menu-icons: to change one, point its route at another file name.
const MENU_ICONS: Record<string, string> = {
  "/home": "home",
  "/dashboard": "donut",
  "/store-preview": "storefront",
  "/catalog": "tshirt",
  "/catalog/designs": "designs",
  "/catalog/products": "box-add",
  "/catalog/stock": "stock",
  "/catalog/templates": "mockup",
  "/catalog/collections": "layers",
  "/catalog/tags": "tags",
  "/sales": "bag",
  "/orders": "checklist",
  "/fulfilment": "delivery",
  "/returns": "returns",
  "/customers": "customers",
  "/coupons": "coupon",
  "/cms": "cms",
  "/cms/banners": "banners",
  "/cms/announcements": "announce",
  "/cms/navigation": "globe",
  "/cms/home-sections": "layout",
  "/cms/pages": "document",
  "/cms/faqs": "chat",
  "/reports": "donut-chart",
  "/reports/orders": "report",
  "/reports/invoices": "rupee",
  "/reports/sales": "growth",
  "/reports/gst": "verified",
  "/reports/more": "search",
  "/partners": "people",
  "/shipping-companies": "shipment",
  "/catalog/print-partners": "print-partner",
  "/tracking": "target",
  "/wishlist-tracking": "wishlist",
  "/cart-tracking": "cart",
  "/store-config": "store",
  "/shipping-rules": "guide",
  "/audit-log": "security",
  "/audit-log/admin": "user-star",
  "/audit-log/store": "bell",
  "/admin-config": "admin-config",
  "/user-management": "team",
  "/role-management": "roles",
  "/menu-management": "integrations",
  "/settings": "settings",
  "/api-keys": "code",
  "/switch-user": "people",
};

// The menu route a page belongs to: its own route, or the nearest parent with an icon (/orders/42 -> /orders).
export function menuRouteFor(pathname: string): string | undefined {
  let route = pathname.replace(/\/+$/, "") || "/";
  while (route) {
    if (MENU_ICONS[route]) return route;
    const cut = route.lastIndexOf("/");
    if (cut <= 0) return undefined;
    route = route.slice(0, cut);
  }
  return undefined;
}

export default function MenuIcon({ route, icon, size }: { route?: string | null; icon?: string | null; size: number }) {
  const file = route ? MENU_ICONS[route] : undefined;
  if (!file) return <Icon name={icon || "list"} size={Math.round(size * 0.7)} strokeWidth={1.6} />;
  return <img className="menu-icon3d" src={`/menu-icons/${file}.png`} alt="" width={size} height={size} draggable={false} />;
}
