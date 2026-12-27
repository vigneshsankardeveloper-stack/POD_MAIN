"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import BrandLogo from "@/components/BrandLogo";
import Loader from "@/components/Loader";
import Icon from "@/components/Icon";
import MenuIcon from "@/components/MenuIcon";
import TopBar from "@/components/TopBar";
import AccountMenu from "@/components/AccountMenu";
import LotusBackdrop from "@/components/LotusBackdrop";
import DeepaSmile from "@/components/DeepaSmile";
import TourButton from "@/components/PageTour";
import SwitchUserBanner from "@/components/SwitchUserBanner";

const STORAGE_KEY = "pod.menuWide";

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { loading, user, menus, logout } = useSession();
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({}); // parent menu id -> expanded (default: open when a submenu is the current page)
  // The menu is a slim column of icons with their names under them; the arrow at its foot widens it to a list.
  const [wide, setWide] = useState(false);
  const [fly, setFly] = useState<{ menuId: number; left: number; top: number } | null>(null); // slim menu: the group whose pages are shown beside it
  const flyRef = useRef<HTMLDivElement>(null);
  const flyButton = useRef<HTMLElement | null>(null);
  const navRef = useRef<HTMLElement>(null);
  // Phones and small tablets: the sidebar is a slide-in panel opened from the top bar's menu button.
  const [mobile, setMobile] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 860px)");
    const update = () => { setMobile(query.matches); if (!query.matches) setMobileOpen(false); };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => { setMobileOpen(false); setFly(null); }, [pathname]);
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    document.body.classList.add("nav-open");
    window.addEventListener("keydown", onKey);
    return () => { document.body.classList.remove("nav-open"); window.removeEventListener("keydown", onKey); };
  }, [mobileOpen]);

  // Audit log: record each admin page opened (once per page change). A failure must not disturb the page.
  const userId = user?.userId;
  const recorded = useRef("");
  useEffect(() => {
    if (!userId || recorded.current === pathname) return;
    recorded.current = pathname;
    api("/admin/activity", { method: "POST", body: { path: pathname } }).catch(() => {});
  }, [userId, pathname]);

  // Remember the choice between visits.
  useEffect(() => {
    setWide(window.localStorage.getItem(STORAGE_KEY) === "1");
  }, []);
  const toggle = () => {
    setFly(null);
    window.localStorage.setItem(STORAGE_KEY, wide ? "0" : "1");
    setWide(!wide);
  };

  // The group panel: focus moves into it; Escape, a click elsewhere or scrolling the menu closes it.
  const flyId = fly?.menuId;
  useEffect(() => {
    if (!flyId) return undefined;
    flyRef.current?.querySelector("a")?.focus({ preventScroll: true });
    const close = () => setFly(null);
    const onPointer = (e: PointerEvent) => { if (!flyRef.current?.contains(e.target as Node) && !flyButton.current?.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); flyButton.current?.focus(); } };
    const nav = navRef.current;
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    nav?.addEventListener("scroll", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      nav?.removeEventListener("scroll", close);
    };
  }, [flyId]);
  const openFly = (button: HTMLElement, menuId: number, count: number) => {
    flyButton.current = button;
    if (flyId === menuId) { setFly(null); return; }
    const box = button.getBoundingClientRect();
    const height = 62 + count * 42; // heading + rows, to keep the panel on screen
    setFly({ menuId, left: box.right + 12, top: Math.max(12, Math.min(box.top, window.innerHeight - height - 12)) });
  };

  // Keep the open page's entry in view in a long menu.
  const slim = !wide && !mobile;
  useEffect(() => {
    navRef.current?.querySelector(".active, .has-active")?.scrollIntoView({ block: "nearest" });
  }, [pathname, slim, loading]);

  if (loading || !user) return <div className="page-loading"><Loader size={56} label="Loading SHUNYA…" /></div>;

  // The page's menu, or for detail pages (/catalog/products/9) the menu whose route it sits under.
  const currentMenu = menus.find((menu) => menu.route === pathname)
    || menus.filter((menu) => menu.route && pathname.startsWith(`${menu.route}/`)).sort((a, b) => b.route.length - a.route.length)[0];
  const childrenOf = (menuId: number) => menus.filter((child) => child.parentMenuId === menuId);
  const flyMenu = fly && menus.find((menu) => menu.menuId === fly.menuId);
  const link = (item: any, sub: boolean) => (
    <Link
      key={item.menuId}
      href={item.route}
      className={`nav-link${sub ? " nav-sub" : ""}${item.menuId === currentMenu?.menuId ? " active" : ""}`}
      aria-current={item.menuId === currentMenu?.menuId ? "page" : undefined}
      onClick={() => setFly(null)}
    >
      <MenuIcon route={item.route} icon={item.icon} size={sub ? 24 : slim ? 32 : 28} />
      <span className="nav-text">{item.menuName}</span>
    </Link>
  );
  const widthButton = (
    <button type="button" className="collapse-btn" onClick={toggle} aria-expanded={wide} aria-label={wide ? "Slim menu" : "Wide menu"} title={wide ? "Slim menu" : "Wide menu"}>
      <Icon name="chevron" size={16} />
    </button>
  );

  return (
    <div className={`shell${slim ? " slim" : ""}${mobileOpen ? " mobile-open" : ""}`}>
      {mobile && <div className="nav-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="brand">
            <span className="brand-clip"><BrandLogo tone="cream" height={slim ? 21 : 32} /></span>
          </div>
          {mobile && (
            <button type="button" className="nav-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <Icon name="x" size={18} strokeWidth={1.8} />
            </button>
          )}
          {wide && !mobile && widthButton}
        </div>

        <nav aria-label="Main menu" ref={navRef}>
          {menus.filter((menu) => !menu.parentMenuId || !menus.some((p) => p.menuId === menu.parentMenuId)).map((menu) => {
            const children = childrenOf(menu.menuId);
            if (!children.length) return link(menu, false);
            const childActive = children.some((child) => child.menuId === currentMenu?.menuId);
            const open = slim ? flyId === menu.menuId : openGroups[menu.menuId] ?? childActive;
            return (
              <div key={menu.menuId} className={`nav-group${open ? " open" : ""}`}>
                <button
                  type="button"
                  className={`nav-link nav-parent${childActive ? " has-active" : ""}`}
                  onClick={(e) => (slim ? openFly(e.currentTarget, menu.menuId, children.length) : setOpenGroups((prev) => ({ ...prev, [menu.menuId]: !open })))}
                  aria-expanded={open}
                >
                  <MenuIcon route={menu.route} icon={menu.icon} size={slim ? 32 : 28} />
                  <span className="nav-text">{menu.menuName}</span>
                  <span className="nav-caret"><Icon name="chevronDown" size={14} strokeWidth={2} /></span>
                </button>
                {!slim && (
                  <div className="nav-children">
                    <div>{children.map((child) => link(child, true))}</div>
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <AccountMenu user={user} onLogout={logout} variant="sidebar" />
          {slim && widthButton}
        </div>
      </aside>
      {slim && fly && flyMenu && createPortal(
        <div className="nav-fly" ref={flyRef} style={{ left: fly.left, top: fly.top }} role="group" aria-label={flyMenu.menuName}>
          <strong>{flyMenu.menuName}</strong>
          {childrenOf(flyMenu.menuId).map((child) => link(child, true))}
        </div>,
        document.body,
      )}

      <LotusBackdrop count={16} />
      <div className="main-area">
        <SwitchUserBanner user={user} />
        <TopBar title={currentMenu?.menuName || "Admin"} user={user} onLogout={logout} onMenu={mobile ? () => setMobileOpen(true) : undefined} />
        <main className="content">{children}</main>
      </div>
      <TourButton />
      <DeepaSmile user={user} />
    </div>
  );
}
