"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";

type Theme = "light" | "dark";

// Sun/moon switch. The layout's inline script sets <html data-theme> before paint; this keeps it and localStorage in step.
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => { setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light"); }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.classList.add("theme-switching"); // colours fade instead of snapping
    root.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch {}
    setTheme(next);
    setTimeout(() => root.classList.remove("theme-switching"), 400);
  };

  const label = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button type="button" className="topbar-icon-btn theme-toggle" onClick={toggle} aria-label={label} title={label}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={18} strokeWidth={1.8} />
    </button>
  );
}
