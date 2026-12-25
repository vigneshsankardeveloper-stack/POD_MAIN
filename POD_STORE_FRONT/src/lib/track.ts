// Tells the back end what this browser does in the store (admin: Audit Log, Cart Tracking, Wishlist Tracking).
// The visitor id is random and kept in this browser; nothing here may slow down or break shopping.
const KEY = "pod-visitor-v1";
let current: string | null = null;

// crypto.randomUUID only exists on https and localhost, so build the same v4 id from random bytes.
const newId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const visitorId = () => {
  if (current) return current;
  try {
    current = localStorage.getItem(KEY);
    if (!current) localStorage.setItem(KEY, (current = newId()));
  } catch {
    current ||= newId(); // storage blocked: a new visitor on each load
  }
  return current;
};

// keepalive: still delivered when the page is being closed.
const send = async (method: "POST" | "PUT", path: string, body: object) => {
  try {
    await fetch(`/api/store${path}`, { method, keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ storeVisitorId: visitorId(), ...body }) });
  } catch {}
};

type StoreEvent = { action: "page_view"; path: string } | { action: "search"; q: string } | { action: "filter"; category: string };
export const track = (event: StoreEvent) => void send("POST", "/events", event);

/**
 * Sends a whole list (cart or wishlist) shortly after it changes; the back end works out what changed.
 * One request at a time, so an older list can never arrive after a newer one.
 */
export const listSender = (path: "/cart" | "/wishlist") => {
  let waiting: object | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  const flush = async () => {
    clearTimeout(timer);
    if (busy || !waiting) return;
    busy = true;
    const body = waiting;
    waiting = null;
    await send("PUT", path, body);
    busy = false;
    if (waiting) void flush();
  };
  if (typeof window !== "undefined") window.addEventListener("pagehide", () => void flush());
  return (body: object) => {
    waiting = body;
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
  };
};
