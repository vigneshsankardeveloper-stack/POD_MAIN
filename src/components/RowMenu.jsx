"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// The "⋮" button in a table's Options column. Opens a menu with the row's actions.
// Children are the usual .icon-action buttons: in the menu each one shows its icon and its title as the label.
export default function RowMenu({ label = "Options", title, children }) {
  const heading = title || (label.startsWith("Options for ") ? label.slice(12) : "");
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  // Position the menu under the button (fixed, so the table's scroll box does not clip it); flip up near the bottom.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = btnRef.current?.getBoundingClientRect();
      const m = menuRef.current?.getBoundingClientRect();
      if (!b || !m) return;
      const below = b.bottom + 6 + m.height <= window.innerHeight - 8;
      setPos({ top: below ? b.bottom + 6 : Math.max(8, b.top - 6 - m.height), left: Math.max(8, b.right - m.width) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    menuRef.current?.querySelector("button:not(:disabled)")?.focus();
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  // Arrow keys move between items.
  const onMenuKey = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...menuRef.current.querySelectorAll("button:not(:disabled)")];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <>
      <button ref={btnRef} type="button" className={`row-menu-btn${open ? " open" : ""}`} aria-label={label} aria-haspopup="menu" aria-expanded={open} title={label} onClick={() => { setPos(null); setOpen((v) => !v); }}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2.2" /><circle cx="12" cy="12" r="2.2" /><circle cx="19" cy="12" r="2.2" /></svg>
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className="row-menu"
          role="menu"
          style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999 }}
          onKeyDown={onMenuKey}
          onClick={(e) => { if (e.target.closest("button:not(:disabled)")) setOpen(false); }}
        >
          {heading && <div className="row-menu-head"><span>Actions</span><strong>{heading}</strong></div>}
          {children}
        </div>,
        document.body
      )}
    </>
  );
}
