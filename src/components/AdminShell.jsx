"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/SessionProvider";
import LotusMark from "@/components/LotusMark";
import Loader from "@/components/Loader";
import Icon from "@/components/Icon";
import TopBar from "@/components/TopBar";
import AccountMenu from "@/components/AccountMenu";
import LotusBackdrop from "@/components/LotusBackdrop";

const STORAGE_KEY = "pod.sidebarCollapsed";

export default function AdminShell({ children }) {
  const pathname = usePathname();
  const { loading, user, menus, logout } = useSession();
  const [openGroups, setOpenGroups] = useState({}); // parent menu id -> expanded (default: open when a submenu is the current page)
  const [collapsed, setCollapsed] = useState(false);
  const [peek, setPeek] = useState(false); // collapsed sidebar opened by hovering it
  const peekTimer = useRef(null);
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
    const onKey = (e) => e.key === "Escape" && setMobileOpen(false);
    document.body.classList.add("nav-open");
    window.addEventListener("keydown", onKey);
    return () => { document.body.classList.remove("nav-open"); window.removeEventListener("keydown", onKey); };
  }, [mobileOpen]);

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
            <LotusMark size={34} />
            <span className="brand-text">SHUNYA</span>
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
          {menus.filter((menu) => !menu.parentId || !menus.some((p) => p.id === menu.parentId)).map((menu) => {
            const children = menus.filter((child) => child.parentId === menu.id);
            const link = (item, sub) => (
              <Link
                key={item.id}
                href={item.route}
                className={`nav-link${sub ? " nav-sub" : ""}${item.id === currentMenu?.id ? " active" : ""}`}
                title={rail ? item.menuName : undefined}
                aria-current={item.id === currentMenu?.id ? "page" : undefined}
              >
                <Icon name={item.icon} size={sub ? 16 : 18} strokeWidth={1.6} />
                <span className="nav-text">{item.menuName}</span>
              </Link>
            );
            if (!children.length) return link(menu, false);
            const childActive = children.some((child) => child.id === currentMenu?.id);
            const open = openGroups[menu.id] ?? childActive;
            return (
              <div key={menu.id} className={`nav-group${open ? " open" : ""}`}>
                <button
                  type="button"
                  className={`nav-link nav-parent${childActive ? " has-active" : ""}`}
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [menu.id]: !open }))}
                  aria-expanded={open}
                  title={rail ? menu.menuName : undefined}
                >
                  <Icon name={menu.icon} size={18} strokeWidth={1.6} />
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
        <TopBar title={currentMenu?.menuName || "Admin"} user={user} onLogout={logout} onMenu={mobile ? () => setMobileOpen(true) : undefined} />
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
