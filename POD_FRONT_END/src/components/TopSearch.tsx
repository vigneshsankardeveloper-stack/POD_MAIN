"use client";

import type { Row } from "@/lib/types";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { rupees } from "@/lib/format";
import Icon from "@/components/Icon";
import MenuIcon from "@/components/MenuIcon";
import { useSession } from "@/components/SessionProvider";

// Top-bar search: admin pages by name, and orders by number or phone (for staff who can open Orders).
export default function TopSearch() {
  const router = useRouter();
  const { menus } = useSession();
  const ref = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<Row[]>([]);
  const [picked, setPicked] = useState(0);
  const query = text.trim();
  const canOrders = menus.some((m) => m.route === "/orders");

  useEffect(() => {
    setPicked(0);
    setOrders([]);
    if (!canOrders || query.length < 2) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      api<Row[]>(`/admin/orders?limit=5&search=${encodeURIComponent(query)}`).then((r) => current && setOrders(r.data || [])).catch(() => {});
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query, canOrders]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const parents = new Set(menus.map((m) => m.parentMenuId).filter(Boolean));
  const pages = query ? menus.filter((m) => m.route && !parents.has(m.menuId) && m.menuName.toLowerCase().includes(query.toLowerCase())).slice(0, 6) : [];
  const results = [
    ...pages.map((m) => ({ key: `m${m.menuId}`, href: m.route as string, icon: <MenuIcon route={m.route} icon={m.icon} size={24} />, title: m.menuName, note: "Page" })),
    ...orders.map((o) => ({ key: `o${o.orderId}`, href: `/orders/${o.orderId}`, icon: <MenuIcon route="/orders" size={24} />, title: String(o.number), note: rupees(o.grandTotal) })),
  ];
  const go = (href: string) => { setOpen(false); setText(""); router.push(href); };

  return (
    <div className="top-search" ref={ref}>
      <Icon name="search" size={19} strokeWidth={1.7} />
      <input
        type="search" role="combobox" aria-label="Search pages and orders" aria-expanded={open && Boolean(query)} aria-controls="top-search-list" aria-autocomplete="list"
        aria-activedescendant={open && results[picked] ? `ts-${results[picked].key}` : undefined}
        placeholder={canOrders ? "Search pages, orders…" : "Search pages…"} value={text} autoComplete="off"
        onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          else if (e.key === "ArrowDown" && results.length) { e.preventDefault(); setPicked((picked + 1) % results.length); }
          else if (e.key === "ArrowUp" && results.length) { e.preventDefault(); setPicked((picked - 1 + results.length) % results.length); }
          else if (e.key === "Enter" && results[picked]) go(results[picked].href);
        }}
      />
      {open && query && (
        <ul id="top-search-list" role="listbox" className="dropdown top-search-list">
          {results.map((r, i) => (
            <li key={r.key} id={`ts-${r.key}`} role="option" aria-selected={i === picked} onPointerEnter={() => setPicked(i)} onClick={() => go(r.href)}>
              {r.icon}<span>{r.title}</span><small>{r.note}</small>
            </li>
          ))}
          {!results.length && <li className="none">Nothing found for “{query}”.</li>}
        </ul>
      )}
    </div>
  );
}
