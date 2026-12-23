"use client";

import type { KeyboardEvent } from "react";

export interface Tab { key: string; label: string }

// Row of tabs above a page's content. Arrow keys move between them.
export default function Tabs({ tabs, value, onChange, label }: { tabs: Tab[]; value: string; onChange: (key: string) => void; label: string }) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const index = (tabs.findIndex((tab) => tab.key === value) + step + tabs.length) % tabs.length;
    onChange(tabs[index].key);
    e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[index]?.focus();
  };
  return (
    <div className="page-tabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button key={tab.key} type="button" role="tab" aria-selected={tab.key === value} tabIndex={tab.key === value ? 0 : -1} className={tab.key === value ? "on" : ""} onClick={() => onChange(tab.key)}>
          {tab.label}
        </button>
      ))}
    </div>
  );
}
