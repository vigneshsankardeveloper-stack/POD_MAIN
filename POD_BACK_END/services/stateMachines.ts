// Allowed transitions for every state machine (doc 04 §4.3, §4.5; doc 05 §5.5).
// Every transition is checked here and writes an *_events row; anything else is rejected.

type Transitions = Record<string, string[]>;

const DESIGN: Transitions = {
  draft: ["published"],
  published: ["unpublished"],
  unpublished: ["published"],
};

// Unit (order_item) lifecycle. Payment states live on the order (orders.paymentStatus).
const UNIT: Transitions = {
  pending_payment: ["confirmed", "expired", "cancelled"],
  confirmed: ["in_production", "cancelled"],
  in_production: ["packed", "cancelled"], // cancel after production: staff only
  packed: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered", "rto"],
  out_for_delivery: ["delivered", "rto"],
  rto: ["rto_received"],
  delivered: ["return_requested", "completed"],
  return_requested: ["return_rejected", "return_picked"],
  return_rejected: ["completed"],
  return_picked: ["refunded", "exchanged", "return_rejected"],
  cancelled: ["refunded"],
  rto_received: ["refunded"],
  expired: [],
  refunded: [],
  exchanged: [],
  completed: [],
};

const PRINT_JOB: Transitions = {
  queued: ["printing"],
  printing: ["qc_pass", "qc_fail"],
  qc_pass: ["packed"],
  qc_fail: [],
  packed: [],
};

const RETURN: Transitions = {
  requested: ["approved", "rejected"],
  approved: ["pickup_scheduled"],
  pickup_scheduled: ["picked"],
  picked: ["closed"],
  rejected: [],
  closed: [],
};

// Forward shipments (shipments.status). "Pending shipment" is an order without a shipment, see services/shipping.ts.
// returned = back with us after a failed delivery.
const SHIPMENT: Transitions = {
  created: ["ready_for_pickup", "shipped", "cancelled"],
  ready_for_pickup: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered", "failed_delivery", "returned"],
  out_for_delivery: ["delivered", "failed_delivery", "returned"],
  failed_delivery: ["out_for_delivery", "delivered", "returned"],
  delivered: [],
  returned: [],
  cancelled: [],
};

const STOCK: Transitions = { in_stock: ["low", "out"], low: ["in_stock", "out"], out: ["in_stock", "low"] };

const MACHINES = { design: DESIGN, unit: UNIT, printJob: PRINT_JOB, return: RETURN, shipment: SHIPMENT, stock: STOCK };
export type Machine = keyof typeof MACHINES;

const canTransition = (machine: Machine, from: string, to: string): boolean => Boolean(MACHINES[machine]?.[from]?.includes(to));

const assertTransition = (machine: Machine, from: string, to: string) => {
  if (!canTransition(machine, from, to)) {
    throw Object.assign(new Error(`Cannot change ${machine === "unit" ? "item" : machine} from ${from} to ${to}`), { status: 409 });
  }
};

// Unit states in lifecycle order, used to find the "most-behind" unit (doc 04 §4.5b).
const UNIT_ORDER = ["pending_payment", "confirmed", "in_production", "packed", "shipped", "out_for_delivery", "delivered",
  "return_requested", "return_picked", "return_rejected", "rto", "rto_received", "refunded", "exchanged", "completed"];
const SHIPPED_OR_LATER = new Set(["shipped", "out_for_delivery", "delivered", "return_requested", "return_picked", "return_rejected", "rto", "rto_received", "exchanged", "completed"]);
const INACTIVE = new Set(["cancelled", "expired", "refunded"]);

// Derived order status (doc 04 §4.5b).
const deriveOrderStatus = (statuses: string[]): string => {
  if (!statuses.length) return "empty";
  const unique = [...new Set(statuses)];
  if (unique.length === 1) return unique[0];
  const active = statuses.filter((s) => !INACTIVE.has(s));
  const notShipped = active.filter((s) => !SHIPPED_OR_LATER.has(s));
  if (active.some((s) => SHIPPED_OR_LATER.has(s)) && notShipped.length) return "partially_shipped";
  const mostBehind = (list: string[]) => list.reduce((a, b) => (UNIT_ORDER.indexOf(a) <= UNIT_ORDER.indexOf(b) ? a : b));
  if (statuses.some((s) => s === "cancelled") && active.length) return `${mostBehind(active)}+partially_cancelled`;
  return mostBehind(active.length ? active : statuses);
};

export { MACHINES, canTransition, assertTransition, deriveOrderStatus, SHIPPED_OR_LATER };
