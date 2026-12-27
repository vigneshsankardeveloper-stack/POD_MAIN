import type { Filter, Option } from "@/lib/types";

// Display helpers for admin pages. The API speaks integer paise and basis points.
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric" });

export const rupees = (paise?: number | string | null): string => (paise === null || paise === undefined || paise === "" ? "—" : money.format(Number(paise) / 100));
export const percent = (bp?: number | string | null): string => (bp === null || bp === undefined ? "—" : `${Number(bp) / 100}%`);
export const when = (value?: string | number | Date | null): string => (value ? dateTime.format(new Date(value)) : "—");
// A plain date (2026-12-22) is that day everywhere, not midnight UTC.
export const day = (value?: string | number | Date | null): string => (value ? dateOnly.format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T00:00:00` : value)) : "—");
const timeOnly = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
export const time = (value?: string | number | Date | null): string => (value ? timeOnly.format(new Date(value)) : "");
// A code as display text (badges, table cells, subtitles): the same as readable() below.
export const words = (value?: string | null): string => readable(value);
export const toPaise = (rupeeText: string | number | null | undefined): number | null => (String(rupeeText ?? "").trim() === "" ? null : Math.round(Number(rupeeText) * 100));

// A code as people read it, for dropdowns: "pending_payment" -> "Pending payment", "userGroup" -> "User group",
// "cod" -> "COD". Sentence case; the short forms below stay in capitals.
const ACRONYMS = new Set(["cod", "rto", "qc", "gst", "cgst", "sgst", "igst", "hsn", "sku", "skus", "awb", "upi", "otp", "pdf", "csv", "dtg", "uv", "url", "id", "mrp", "cms", "faq", "faqs", "ops", "rip", "xl", "xxl", "2xl", "3xl", "aov"]);
// Codes whose words alone do not say it.
const NAMED: Record<string, string> = { pct: "Percent off", flat: "Flat amount off", free_ship: "Free shipping", bank_upi: "Bank / UPI", qc_pass: "QC passed", qc_fail: "QC failed", partially_cancelled: "partly cancelled" };
export const readable = (value?: string | number | null): string => {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  if (NAMED[text]) return NAMED[text];
  // "confirmed+partially_cancelled" -> "Confirmed, partly cancelled"
  if (text.includes("+")) { const [first, ...rest] = text.split("+"); return [readable(first), ...rest.map((r) => NAMED[r] || readable(r).toLowerCase())].join(", "); }
  const parts = String(value).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_+-]+/).filter(Boolean).map((w) => w.toLowerCase());
  return parts.map((w, i) => (ACRONYMS.has(w) ? w.toUpperCase() : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ");
};

// Value/label options from a list of codes.
export const optionsOf = (codes: string[]): Option[] => codes.map((code) => ({ value: code, label: readable(code) }));
// DataTable filter on a plain field.
export const filterOn = (key: string, label: string, codes: string[], getValue?: Filter["getValue"]): Filter => ({ key, label, options: optionsOf(codes), getValue: getValue || ((row: any) => String(row[key] ?? "")) });

const GOOD = ["published", "paid", "delivered", "completed", "in_stock", "active", "processed", "qc_pass", "done", "approved", "closed", "exchanged", "captured", "sent"];
const WAITING = ["confirmed", "pending", "pending_payment", "in_production", "in_progress", "processing", "packed", "shipped", "requested", "partially_shipped", "scheduled", "draft"];
const BAD = ["cancelled", "failed", "rejected", "rto", "returned", "qc_fail", "out_of_stock"];
// Status chip: green when done, amber while under way, red when it went wrong, plain otherwise.
export function StatusChip({ value }: { value?: string | null }) {
  if (!value) return "—";
  const code = String(value).split("+")[0];
  return <span className={`status ${GOOD.includes(code) ? "on" : WAITING.includes(code) ? "wait" : BAD.includes(code) ? "bad" : "off"}`}>{words(value)}</span>;
}
