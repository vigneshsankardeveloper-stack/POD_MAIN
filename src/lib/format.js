// Display helpers for admin pages. The API speaks integer paise and basis points.
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat(undefined, { day: "2-digit", month: "short", year: "numeric" });

export const rupees = (paise) => (paise === null || paise === undefined || paise === "" ? "—" : money.format(Number(paise) / 100));
export const percent = (bp) => (bp === null || bp === undefined ? "—" : `${Number(bp) / 100}%`);
export const when = (value) => (value ? dateTime.format(new Date(value)) : "—");
export const day = (value) => (value ? dateOnly.format(new Date(value)) : "—");
export const words = (value) => (value ? String(value).replace(/[_+]/g, " ") : "—");
export const toPaise = (rupeeText) => (String(rupeeText ?? "").trim() === "" ? null : Math.round(Number(rupeeText) * 100));

// Value/label options from a list of codes.
export const optionsOf = (codes) => codes.map((code) => ({ value: code, label: words(code) }));
// DataTable filter on a plain field.
export const filterOn = (key, label, codes, getValue) => ({ key, label, options: optionsOf(codes), getValue: getValue || ((row) => String(row[key] ?? "")) });

const GOOD = ["published", "paid", "delivered", "completed", "in_stock", "active", "processed", "qc_pass", "done", "approved", "closed", "exchanged", "captured"];
// Status chip with the existing on/off styles.
export function StatusChip({ value }) {
  if (!value) return "—";
  return <span className={`status ${GOOD.includes(String(value).split("+")[0]) ? "on" : "off"}`}>{words(value)}</span>;
}
