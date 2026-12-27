"use client";

import type { SessionUser } from "@/lib/types";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Avatar from "@/components/Avatar";
import Icon from "@/components/Icon";

/*
  Account menu: a trigger (sidebar row with avatar + name + role, or just the avatar in the top bar)
  opening a profile card: lotus-petal banner, avatar, name, detail tiles, Log out bar.
  variant "sidebar" opens upward; "topbar" opens downward from the right.
*/
// One petal shape (base at 100,104, tip at the top), reused for the banner's scattered petals.
const PETAL = "M100 104C80 84 78 46 100 14c22 32 20 70 0 90z";
// [x, y, rotation, scale] for each banner petal.
const BANNER_PETALS = [
  [30, 30, -30, 0.32], [78, 70, 20, 0.22], [130, 22, 60, 0.26], [175, 64, -15, 0.34],
  [222, 26, 35, 0.2], [262, 70, -50, 0.3], [300, 24, 10, 0.24], [110, 86, 80, 0.18],
];

export default function AccountMenu({ user, onLogout, variant = "topbar" }: { user: SessionUser; onLogout: () => void; variant?: "sidebar" | "topbar" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<CSSProperties | null>(null); // sidebar card: fixed position beside the sidebar
  const role = user.roleCode?.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: any) => !ref.current?.contains(event.target) && !panelRef.current?.contains(event.target) && setOpen(false);
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // The sidebar hides overflow, so its card is portalled to <body> and placed beside the sidebar.
  useLayoutEffect(() => {
    if (!open || variant !== "sidebar") return undefined;
    const place = () => {
      const row = ref.current?.getBoundingClientRect();
      const sidebar = ref.current?.closest(".sidebar")?.getBoundingClientRect();
      // Opens sideways: just right of the sidebar, bottom lined up with the profile row.
      if (row && sidebar) {
        // Beside the sidebar; on narrow screens (no room beside it) above the profile row, inside the screen.
        const width = 300;
        const beside = sidebar.right + 10 + width <= window.innerWidth - 8;
        setAnchor(beside
          ? { left: sidebar.right + 10, bottom: Math.max(10, window.innerHeight - row.bottom) }
          : { left: 10, bottom: window.innerHeight - row.top + 8 });
      }
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, variant]);

  // Four detail tiles, each with its own petal tone.
  const tiles = [
    { icon: "shieldCheck", label: "Role", value: role || "—", tone: "rose" },
    { icon: "mail", label: "Email", value: user.email || "Not set", tone: "sage" },
    { icon: "phone", label: "Phone", value: user.phone || "Not set", tone: "blush" },
    { icon: "power", label: "Status", value: "Active", tone: "green" },
  ];

  const card = (
        <div ref={panelRef} className={`account-panel profile-card${variant === "sidebar" ? " floating" : ""}`} style={variant === "sidebar" ? anchor || { visibility: "hidden" } : undefined} role="menu" aria-label="Account">
          {/* Banner: lotus gradient with scattered petals */}
          <div className="card-banner" aria-hidden="true">
            <svg viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice">
              {BANNER_PETALS.map(([x, y, r, s], i) => (
                <path key={i} d={PETAL} transform={`translate(${x} ${y}) rotate(${r}) scale(${s}) translate(-100 -60)`} fill="#fff" opacity={0.18 + (i % 3) * 0.08} />
              ))}
            </svg>
          </div>
          <Avatar name={user.name} photoKey={user.photoKey} className="avatar card-avatar" />

          <div className="card-identity">
            <strong>
              {user.name}
              <span className="verified" title="Verified account"><Icon name="check" size={11} strokeWidth={3} /></span>
            </strong>
            <span>@{user.userName}</span>
          </div>

          <div className="card-tiles">
            {tiles.map((t) => (
              <div key={t.label} className="card-tile">
                <span className={`tile-icon tone-${t.tone}`}><Icon name={t.icon} size={16} strokeWidth={1.8} /></span>
                <div className="tile-text">
                  <small>{t.label}</small>
                  <strong title={t.value}>{t.value}</strong>
                </div>
              </div>
            ))}
          </div>

          <button type="button" role="menuitem" className="card-action" onClick={onLogout}>
            <span className="card-action-icon"><Icon name="logout" size={18} strokeWidth={1.8} /></span>
            <span>Log out</span>
          </button>
        </div>
  );

  return (
    <div className={`account-menu account-${variant}`} ref={ref}>
      {variant === "sidebar" ? (
        <button type="button" className="account-row" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
          <Avatar name={user.name} photoKey={user.photoKey} className="avatar account-avatar" />
          <span className="account-text">
            <strong>{user.name}</strong>
            <span>{role}</span>
          </span>
          <Icon name="chevronDown" size={15} strokeWidth={2} className="account-caret" />
        </button>
      ) : (
        <button type="button" className="profile-btn" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account menu for ${user.name}`}>
          <Avatar name={user.name} photoKey={user.photoKey} className="avatar avatar-green" />
          <Icon name="chevronDown" size={15} strokeWidth={2} />
        </button>
      )}

      {open && (variant === "sidebar" ? createPortal(card, document.body) : card)}
    </div>
  );
}
