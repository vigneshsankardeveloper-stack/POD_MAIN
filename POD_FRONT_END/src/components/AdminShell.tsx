"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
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

const STORAGE_KEY = "pod.sidebarCollapsed";

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { loading, user, menus, logout } = useSession();
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({}); // parent menu id -> expanded (default: open when a submenu is the current page)
  const [collapsed, setCollapsed] = useState(false);
  const [peek, setPeek] = useState(false); // collapsed sidebar opened by hovering it
  const peekTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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
  useEffect(() => setMobileOpen(false), [pathname]);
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
    setCollapsed(window.localStorage.getItem(STORAGE_KEY) === "1");
  }, []);

  // Hover opens the collapsed sidebar over the page (short delay so passing the mouse across doesn't flash it).
  const startPeek = () => {
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setPeek(true), 120);
  };
  const endPeek = () => {
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setPeek(false), 180);
  };
  useEffect(() => () => clearTimeout(peekTimer.current), []);

  const toggle = () => {
    setPeek(false);
    setCollapsed((current) => {
      window.localStorage.setItem(STORAGE_KEY, current ? "0" : "1");
      return !current;
    });
  };

  if (loading || !user) return <div className="page-loading"><Loader size={56} label="Loading SHUNYA…" /></div>;

  // The page's menu, or for detail pages (/catalog/products/9) the menu whose route it sits under.
  const currentMenu = menus.find((menu) => menu.route === pathname)
    || menus.filter((menu) => menu.route && pathname.startsWith(`${menu.route}/`)).sort((a, b) => b.route.length - a.route.length)[0];
  const rail = collapsed && !mobile; // the rail / hover mode is desktop only

  return (
    // rail: the 80px column stays reserved; collapsed: labels hidden (not while peeking)
    <div className={`shell${rail ? " rail" : ""}${rail && !peek ? " collapsed" : ""}${rail && peek ? " peek" : ""}${mobileOpen ? " mobile-open" : ""}`}>
      {mobile && <div className="nav-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}
      <aside
        className="sidebar"
        onMouseEnter={rail ? startPeek : undefined}
        onMouseLeave={rail ? endPeek : undefined}
        onFocus={rail ? () => setPeek(true) : undefined}
        onBlur={rail ? (e) => !e.currentTarget.contains(e.relatedTarget) && setPeek(false) : undefined}
      >
        <div className="sidebar-top">
          <div className="brand">
            <span className="brand-clip"><BrandLogo tone="cream" height={32} /></span>
          </div>
          {mobile && (
            <button type="button" className="nav-close" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <Icon name="x" size={18} strokeWidth={1.8} />
            </button>
          )}
          {(!collapsed || peek) && ( /* hidden on the slim rail; shown while hover-opened, to pin it open */
          <button
            type="button"
            className="collapse-btn"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Keep menu open" : "Collapse menu"}
            title={collapsed ? "Keep menu open" : "Collapse menu"}
          >
            <Icon name="chevron" size={16} />
          </button>
          )}
        </div>

        <nav aria-label="Main menu">
          {menus.filter((menu) => !menu.parentMenuId || !menus.some((p) => p.menuId === menu.parentMenuId)).map((menu) => {
            const children = menus.filter((child) => child.parentMenuId === menu.menuId);
            const link = (item: any, sub: any) => (
              <Link
                key={item.menuId}
                href={item.route}
                className={`nav-link${sub ? " nav-sub" : ""}${item.menuId === currentMenu?.menuId ? " active" : ""}`}
                title={rail ? item.menuName : undefined}
                aria-current={item.menuId === currentMenu?.menuId ? "page" : undefined}
              >
                <MenuIcon route={item.route} icon={item.icon} size={sub ? 24 : 28} />
                <span className="nav-text">{item.menuName}</span>
              </Link>
            );
            if (!children.length) return link(menu, false);
            const childActive = children.some((child) => child.menuId === currentMenu?.menuId);
            const open = openGroups[menu.menuId] ?? childActive;
            return (
              <div key={menu.menuId} className={`nav-group${open ? " open" : ""}`}>
                <button
                  type="button"
                  className={`nav-link nav-parent${childActive ? " has-active" : ""}`}
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [menu.menuId]: !open }))}
                  aria-expanded={open}
                  title={rail ? menu.menuName : undefined}
                >
                  <MenuIcon route={menu.route} icon={menu.icon} size={28} />
                  <span className="nav-text">{menu.menuName}</span>
                  <span className="nav-caret"><Icon name="chevronDown" size={14} strokeWidth={2} /></span>
                </button>
                <div className="nav-children">
                  <div>{children.map((child) => link(child, true))}</div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <AccountMenu user={user} onLogout={logout} variant="sidebar" />
        </div>
      </aside>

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
