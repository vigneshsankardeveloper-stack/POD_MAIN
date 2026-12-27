// Words and lists for checkout and orders.
const STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment", confirmed: "Confirmed", in_production: "Being printed", packed: "Packed",
  created: "Getting ready", ready_for_pickup: "Ready for pickup", shipped: "Shipped", partially_shipped: "Partly shipped", out_for_delivery: "Out for delivery",
  delivered: "Delivered", partially_delivered: "Partly delivered", completed: "Delivered", failed_delivery: "Delivery missed, trying again", rto: "Coming back to us", rto_received: "Came back to us", returned: "Came back to us",
  return_requested: "Return requested", return_rejected: "Return not accepted", return_picked: "Return picked up", refunded: "Refunded", exchanged: "Exchanged", cancelled: "Cancelled", partially_cancelled: "Some items cancelled", expired: "Payment not completed",
};
/** Plain words for a status; one the store does not know is shown readable ("in_transit": "In transit"). */
export const statusText = (status: string): string => STATUS[status] || (status.includes("+") ? status.split("+").map((s, i) => (i ? statusText(s).toLowerCase() : statusText(s))).join(", ") : "") || status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export const day = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

// GST state codes, as the back end stores them.
export const STATES: [string, string][] = [["35", "Andaman and Nicobar Islands"], ["37", "Andhra Pradesh"], ["12", "Arunachal Pradesh"], ["18", "Assam"], ["10", "Bihar"], ["04", "Chandigarh"], ["22", "Chhattisgarh"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["07", "Delhi"], ["30", "Goa"], ["24", "Gujarat"], ["06", "Haryana"], ["02", "Himachal Pradesh"], ["01", "Jammu and Kashmir"], ["20", "Jharkhand"], ["29", "Karnataka"], ["32", "Kerala"], ["38", "Ladakh"], ["31", "Lakshadweep"], ["23", "Madhya Pradesh"], ["27", "Maharashtra"], ["14", "Manipur"], ["17", "Meghalaya"], ["15", "Mizoram"], ["13", "Nagaland"], ["21", "Odisha"], ["34", "Puducherry"], ["03", "Punjab"], ["08", "Rajasthan"], ["11", "Sikkim"], ["33", "Tamil Nadu"], ["36", "Telangana"], ["16", "Tripura"], ["09", "Uttar Pradesh"], ["05", "Uttarakhand"], ["19", "West Bengal"]];
export const stateName = (code: string) => STATES.find(([c]) => c === code)?.[1] || "";

/** "+919876543210" as people write it. */
export const phoneText = (phone: string) => phone.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");
/** Like day, without the year when it is this year. */
export const dayShort = (value: string) => day(value).replace(` ${new Date().getFullYear()}`, "");
/** "Wednesday, 30 December" */
export const longDay = (value: string) => new Date(value).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" }).replace(/(\d+) /, "$1\u00a0");

export const STEPS = ["Ordered", "Printed", "Packed", "On its way", "Delivered"];
const AT: Record<string, number> = { pending_payment: 0, confirmed: 0, in_production: 1, packed: 2, partially_shipped: 3, shipped: 3, out_for_delivery: 3 };
/** Where an order is in STEPS, or -1 when there is nothing left to wait for. */
export const stepOf = (status: string) => AT[status.split("+")[0]] ?? -1;

const DOING: Record<string, string> = { pending_payment: "waiting for payment", confirmed: "next to be printed", in_production: "being printed", packed: "packed", shipped: "on the way", out_for_delivery: "out for delivery" };
/** "Your T-shirt and 2 mugs are on the way", from the product type of each item. */
export const headline = (types: string[], status: string) => {
  const names = types.map((t) => t.replace(/ - /g, "-")); // older orders say "T - Shirt"
  const kinds = [...new Set(names)].map((t) => {
    const n = names.filter((x) => x === t).length;
    const name = /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
    return n > 1 ? `${n} ${name}s` : name;
  });
  const doing = DOING[status.split("+")[0]];
  if (!doing) return `Your order: ${statusText(status).toLowerCase()}`;
  return kinds.length && kinds.length < 3 ? `Your ${kinds.join(" and ")} ${types.length > 1 ? "are" : "is"} ${doing}` : `Your order is ${doing}`;
};
