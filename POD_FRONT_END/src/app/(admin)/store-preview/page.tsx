"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import Loader from "@/components/Loader";
import PageIcon from "@/components/PageIcon";

// See the customer storefront inside the admin panel, as a desktop, tablet or phone, to test changes as a customer would.
// The store runs on port 3001 of the same machine (or NEXT_PUBLIC_STORE_URL when set), so it also works over the local network.
const DEVICES = [
  { key: "desktop", label: "Desktop", icon: "monitor", width: "100%", height: "100%" },
  { key: "tablet", label: "Tablet", icon: "tablet", width: "820px", height: "1080px" },
  { key: "mobile", label: "Mobile", icon: "mobile", width: "390px", height: "780px" },
] as const;
type DeviceKey = (typeof DEVICES)[number]["key"];

const QUICK = [
  { label: "Home", path: "/" },
  { label: "Wishlist", path: "/wishlist" },
  { label: "Cart", path: "/cart" },
];

const storeBase = () => {
  const fromEnv = process.env.NEXT_PUBLIC_STORE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return `${window.location.protocol}//${window.location.hostname}:3001`;
};

const cleanPath = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return "/";
  try {
    const url = new URL(trimmed); // a full store link pasted in: keep only its path
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }
};

export default function StorePreviewPage() {
  const [base, setBase] = useState("");
  const [device, setDevice] = useState<DeviceKey | null>(null); // read from localStorage after load, to avoid a hydration mismatch
  const [path, setPath] = useState("/");
  const [address, setAddress] = useState("/");
  const [frameKey, setFrameKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    setBase(storeBase());
    const saved = localStorage.getItem("storePreview.device") as DeviceKey | null;
    setDevice(DEVICES.some((d) => d.key === saved) ? saved : "desktop");
  }, []);
  useEffect(() => { if (device) localStorage.setItem("storePreview.device", device); }, [device]);

  const go = (next: string) => {
    const clean = cleanPath(next);
    setPath(clean);
    setAddress(clean);
    setLoading(true);
    setFrameKey((k) => k + 1);
  };

  // Keep the address box in step when clicking around inside the store (same origin on this machine only).
  const onLoad = () => {
    setLoading(false);
    try {
      const loc = frame.current?.contentWindow?.location;
      if (loc && loc.href !== "about:blank") setAddress(`${loc.pathname}${loc.search}${loc.hash}`);
    } catch { /* the store is on another origin: the browser hides where it went */ }
  };

  const current = DEVICES.find((d) => d.key === device) || DEVICES[0];
  const src = base ? `${base}${path}` : "";

  return (
    <div className="store-preview">
      <header className="page-header">
        <div>
          <PageIcon />
          <h1>Store Preview</h1>
          <p className="muted">Browse the live store as a customer would, on desktop, tablet or phone.</p>
        </div>
      </header>

      <div className="card sp-toolbar">
        <div className="sp-devices" role="group" aria-label="Screen size">
          {DEVICES.map((d) => (
            <button key={d.key} type="button" className={`sp-device${device === d.key ? " active" : ""}`} onClick={() => setDevice(d.key)} aria-pressed={device === d.key} title={d.label}>
              <Icon name={d.icon} size={17} strokeWidth={1.7} />
              <span>{d.label}</span>
            </button>
          ))}
        </div>

        <form className="sp-address" onSubmit={(e) => { e.preventDefault(); go(address); }}>
          <span className="sp-base" title={base}>{base.replace(/^https?:\/\//, "")}</span>
          <input value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Store page" spellCheck={false} />
          <button type="submit" className="btn btn-small">Go</button>
        </form>

        <div className="sp-actions">
          {QUICK.map((q) => (
            <button key={q.path} type="button" className="sp-chip" onClick={() => go(q.path)}>{q.label}</button>
          ))}
          <button type="button" className="sp-icon-btn" onClick={() => go(address)} title="Reload" aria-label="Reload">
            <Icon name="refresh" size={17} strokeWidth={1.8} />
          </button>
          <a className="sp-icon-btn" href={src || undefined} target="_blank" rel="noreferrer" title="Open in a new tab" aria-label="Open in a new tab">
            <Icon name="external" size={17} strokeWidth={1.8} />
          </a>
        </div>
      </div>

      <div className={`sp-stage sp-${device || "desktop"}`}>
        <div className="sp-frame-wrap" style={{ width: current.width, height: current.height }}>
          {loading && <div className="sp-loading"><Loader /></div>}
          {src && (
            <iframe
              key={frameKey}
              ref={frame}
              src={src}
              title="Store preview"
              onLoad={onLoad}
            />
          )}
        </div>
      </div>
      <p className="muted sp-note">If the store does not appear, make sure it is running (<code>npm run dev</code> in POD_STORE_FRONT, port 3001).</p>
    </div>
  );
}
