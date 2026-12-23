import type { Column, Row } from "@/lib/types";
import { rupees, when } from "@/lib/format";

// Wording for the audit log and store tracking pages.

const BROWSERS: [RegExp, string][] = [[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/SamsungBrowser/, "Samsung Internet"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X|Macintosh/, "Mac"], [/Linux/, "Linux"]];
const match = (list: [RegExp, string][], text: string) => list.find(([pattern]) => pattern.test(text))?.[1];
/** "Chrome · Mac" from a user agent. */
export const device = (userAgent?: string | null): string => {
  if (!userAgent) return "—";
  return [match(BROWSERS, userAgent), match(SYSTEMS, userAgent)].filter(Boolean).join(" · ") || "Other";
};
export const ipLabel = (ip?: string | null): string => (!ip ? "—" : ip === "::1" || ip === "127.0.0.1" ? "This computer" : ip);
/** Visitors have no name (the store has no login): a short form of their random id. */
export const visitorLabel = (id: string): string => `Visitor ${id.slice(0, 8)}`;

export const whenColumn: Column = { key: "at", label: "When", sortValue: (row) => row.at, render: (row) => when(row.at) };
export const ipColumn: Column = { key: "ip", label: "IP Address", render: (row) => ipLabel(row.ip) };
export const deviceColumn: Column = { key: "userAgent", label: "Device", sortValue: (row) => device(row.userAgent), render: (row) => device(row.userAgent) };
export const visitorColumn: Column = { key: "storeVisitorId", label: "Visitor", render: (row) => visitorLabel(row.storeVisitorId) };

const ADMIN_ACTIONS: Record<string, string> = {
  open: "Opened", create: "Added", update: "Edited", remove: "Removed", login: "Signed in", login_failed: "Failed sign-in", logout: "Signed out",
  password_reset: "Reset password", switch_account: "Switched account", update_permissions: "Changed permissions",
};
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const adminAction = (action: string): string => ADMIN_ACTIONS[action] || sentence(action.replace(/_/g, " "));

const STORE_ACTIONS: Record<string, string> = {
  page_view: "Opened page", search: "Searched", filter: "Chose category", cart_add: "Added to cart", cart_qty: "Changed quantity", cart_remove: "Removed from cart",
  wishlist_add: "Added to wishlist", wishlist_remove: "Removed from wishlist",
};
export const storeAction = (action: string): string => STORE_ACTIONS[action] || sentence(action.replace(/_/g, " "));
/** What a store event was about, besides its product. */
export const storeDetails = (row: Row): string => {
  const d = row.details || {};
  if (row.action === "page_view") return row.path;
  if (row.action === "search") return `“${d.q}”`;
  if (row.action === "filter") return sentence(String(d.category));
  if (row.action === "cart_qty") return `Quantity ${d.from} → ${d.to}`;
  if (d.qty) return `Quantity ${d.qty}`;
  return "—";
};

// ---- What an audit entry changed ----
export interface Change { field: string; from: string | null; to: string | null }

const BOOKKEEPING = ["id", "createdAt", "updatedAt", "createdBy", "updatedBy", "removedAt", "removedBy"];
const MONEY = ["price", "mrp", "defaultPrice", "defaultMrp", "productionCost", "sizeSurcharge", "maxDiscount", "minCart", "shippingCharge"];
const MONEY_SETTINGS = ["shipping.freeThreshold", "shipping.flatFee", "cod.fee", "cod.maxValue", "cod.firstOrderMax", "pricing.marginFloor", "pricing.avgShippingCost"];
const fieldLabel = (key: string) => (/^[a-z][A-Za-z]*$/.test(key) ? sentence(key.replace(/([A-Z])/g, " $1").toLowerCase()) : key);
const isEmpty = (value: unknown) => value === null || value === undefined || value === "";

/** Field by field: both sides for an edit, one side when something was added or removed. */
export const changesOf = (row: Row): Change[] => {
  const side = (value: any): Row => (value && typeof value === "object" && !Array.isArray(value) ? value : isEmpty(value) ? {} : { value });
  const before = side(row.before);
  const after = side(row.after);
  const text = (key: string, value: any): string | null => {
    if (isEmpty(value)) return null;
    if (MONEY.includes(key) || (row.entity === "Setting" && MONEY_SETTINGS.includes(row.entityId))) return rupees(value);
    if (typeof value === "boolean") return value ? "Yes" : "No";
    return typeof value === "object" ? JSON.stringify(value) : String(value);
  };
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    // The record's own key (orderId for an Order; plain "id" in entries written before the key rename) is not a change.
    .filter((key) => !BOOKKEEPING.includes(key) && key !== `${String(row.entity || "").charAt(0).toLowerCase()}${String(row.entity || "").slice(1)}Id`)
    .map((key) => ({ field: fieldLabel(key), from: text(key, before[key]), to: text(key, after[key]) }))
    .filter((change) => change.from !== change.to);
};

/** One line for the table: "Price: ₹599.00 → ₹699.00, +2 more". */
export const changeSummary = (row: Row): string => {
  if (row.action === "open") return row.after?.path || "—";
  const changes = changesOf(row);
  if (!changes.length) return "—";
  const [first] = changes;
  const short = (value: string | null) => (value === null ? "empty" : value.length > 32 ? `${value.slice(0, 32)}…` : value);
  const line = row.before && row.after ? `${first.field}: ${short(first.from)} → ${short(first.to)}` : `${first.field}: ${short(first.to ?? first.from)}`;
  return changes.length > 1 ? `${line}, +${changes.length - 1} more` : line;
};
