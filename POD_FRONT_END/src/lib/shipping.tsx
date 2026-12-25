import type { Option } from "@/lib/types";
import { words } from "@/lib/format";

// Shipping statuses as staff read them, in the order a parcel goes through them. The colour says who has to act.
const STATUSES: Record<string, { label: string; tone: "wait" | "move" | "on" | "bad" | "off" }> = {
  pending_shipment: { label: "Pending Shipment", tone: "wait" },
  created: { label: "Shipment Created", tone: "move" },
  ready_for_pickup: { label: "Ready for Pickup", tone: "move" },
  shipped: { label: "Shipped", tone: "move" },
  out_for_delivery: { label: "Out for Delivery", tone: "move" },
  delivered: { label: "Delivered", tone: "on" },
  failed_delivery: { label: "Failed Delivery", tone: "bad" },
  returned: { label: "Returned", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "off" },
};

// Return pickups have a few statuses of their own (picked), shown as they are.
export const shippingLabel = (status?: string | null): string => STATUSES[status || ""]?.label || words(status);
export const SHIPPING_OPTIONS: Option[] = Object.entries(STATUSES).map(([value, { label }]) => ({ value, label }));

export function ShippingChip({ value }: { value?: string | null }) {
  if (!value) return "—";
  return <span className={`status ${STATUSES[value]?.tone || "off"}`}>{shippingLabel(value)}</span>;
}

/** Marking a parcel returned gives money back, so the person confirms it first. */
export const RETURNED_CONFIRM = {
  title: "Mark this parcel as returned?",
  message: "The items are closed and a credit note is issued. A prepaid order is also refunded. This cannot be undone.",
  confirmLabel: "Mark returned",
  tone: "danger" as const,
};
