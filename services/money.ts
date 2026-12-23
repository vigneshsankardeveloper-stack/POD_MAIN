// Pricing, coupon, discount allocation and GST math (doc 05 §5.4). Pure functions, integer paise only.

// price = (listing override ?? style default) + size surcharge; same for MRP.
type Paise = number | string; // BIGINT columns can arrive as strings

export interface CartUnit {
  unitPrice: number;
  productTypeId?: number;
  category?: string;
  designId?: number;
  collectionIds?: number[];
}
export interface CouponScope { type?: string; ids?: (number | string)[] }
export interface Coupon {
  type: string; // pct | flat | free_ship
  value?: Paise;
  isActive?: boolean | number;
  startsAt?: Date | string | null;
  endsAt?: Date | string | null;
  globalLimit?: number | null;
  perUserLimit?: number | null;
  firstOrderOnly?: boolean;
  minCart?: Paise | null;
  maxDiscount?: Paise | null;
  scope?: CouponScope | null;
}
export interface CouponContext { now?: Date; customerOrderCount?: number; customerRedemptions?: number; globalRedemptions?: number }
export interface CouponResult { ok: boolean; error?: string; discount: number; eligible: number[]; freeShipping: boolean }

const resolvePrice = ({ override, style, sku }: {
  override?: { price: Paise; mrp: Paise } | null;
  style: { defaultPrice: Paise; defaultMrp: Paise };
  sku?: { sizeSurcharge?: Paise | null } | null;
}) => {
  const surcharge = Number(sku?.sizeSurcharge || 0);
  const price = Number(override ? override.price : style.defaultPrice) + surcharge;
  const mrp = Number(override ? override.mrp : style.defaultMrp) + surcharge;
  return { price, mrp, showMrp: mrp > price };
};

// Does a coupon's scope cover this unit? unit: { productTypeId, category, designId, collectionIds }
const inScope = (scope: CouponScope | null | undefined, unit: CartUnit): boolean => {
  if (!scope || !scope.type || scope.type === "all") return true;
  const ids = (scope.ids || []).map(String);
  switch (scope.type) {
    case "category": return ids.includes(String(unit.category));
    case "product_type": return ids.includes(String(unit.productTypeId));
    case "design": return ids.includes(String(unit.designId));
    case "collection": return (unit.collectionIds || []).some((id) => ids.includes(String(id)));
    default: return false;
  }
};

// Checks a coupon against the cart and returns the discount (paise) or an error message.
// ctx: { now, customerOrderCount, customerRedemptions, globalRedemptions }
const evaluateCoupon = (coupon: Coupon | null | undefined, units: CartUnit[], ctx: CouponContext = {}): CouponResult => {
  const now = ctx.now || new Date();
  const fail = (error: string): CouponResult => ({ ok: false, error, discount: 0, eligible: [], freeShipping: false });
  if (!coupon || !coupon.isActive) return fail("Coupon is not valid");
  if (coupon.startsAt && new Date(coupon.startsAt) > now) return fail("Coupon is not active yet");
  if (coupon.endsAt && new Date(coupon.endsAt) < now) return fail("Coupon has expired");
  if (coupon.globalLimit != null && (ctx.globalRedemptions || 0) >= coupon.globalLimit) return fail("Coupon usage limit reached");
  if (coupon.perUserLimit != null && (ctx.customerRedemptions || 0) >= coupon.perUserLimit) return fail("You have already used this coupon");
  if (coupon.firstOrderOnly && (ctx.customerOrderCount || 0) > 0) return fail("Coupon is for first orders only");
  const subtotal = units.reduce((sum, u) => sum + u.unitPrice, 0);
  if (subtotal < Number(coupon.minCart || 0)) return fail(`Add items worth ₹${(Number(coupon.minCart) / 100).toFixed(0)} to use this coupon`);
  const eligible = units.map((u, i) => (inScope(coupon.scope, u) ? i : -1)).filter((i) => i >= 0);
  if (!eligible.length) return fail("Coupon does not apply to these items");
  if (coupon.type === "free_ship") return { ok: true, discount: 0, eligible, freeShipping: true };
  const eligibleSubtotal = eligible.reduce((sum, i) => sum + units[i].unitPrice, 0);
  let discount = coupon.type === "pct" ? Math.floor((eligibleSubtotal * Number(coupon.value)) / 10000) : Number(coupon.value);
  if (coupon.maxDiscount != null) discount = Math.min(discount, Number(coupon.maxDiscount));
  discount = Math.max(0, Math.min(discount, eligibleSubtotal));
  return { ok: true, discount, eligible, freeShipping: false };
};

// Splits `discount` across eligible units, cheapest first; the last unit absorbs the remainder.
// Returns an array of allocations aligned with `units`.
const allocateDiscount = (units: CartUnit[], eligible: number[], discount: number): number[] => {
  const allocations = units.map(() => 0);
  if (!discount || !eligible.length) return allocations;
  const order = [...eligible].sort((a, b) => units[a].unitPrice - units[b].unitPrice || a - b);
  const eligibleSubtotal = order.reduce((sum, i) => sum + units[i].unitPrice, 0);
  let remaining = discount;
  order.forEach((i, position) => {
    const share = position === order.length - 1 ? remaining : Math.floor((discount * units[i].unitPrice) / eligibleSubtotal);
    allocations[i] = share;
    remaining -= share;
  });
  const sum = allocations.reduce((a, b) => a + b, 0);
  if (sum !== discount || allocations.some((a, i) => a > units[i].unitPrice || a < 0)) {
    throw new Error("Discount allocation failed its checks");
  }
  return allocations;
};

// GST-inclusive amount -> taxable value + CGST/SGST (intra-state) or IGST (inter-state).
const gstSplit = (amount: number, rateBp: number, intraState: boolean) => {
  const taxableValue = Math.round((amount * 10000) / (10000 + rateBp));
  const tax = amount - taxableValue;
  if (intraState) {
    const cgst = Math.floor(tax / 2);
    return { taxableValue, cgst, sgst: tax - cgst, igst: 0 };
  }
  return { taxableValue, cgst: 0, sgst: 0, igst: tax };
};

// Shipping rules (Store Config > Shipping Rules): each covers order values from minOrder (included) to below
// maxOrder (null: no upper limit) and sets the fee (0: free). Active rules never overlap, so at most one matches.
interface ShippingRuleLike { minOrder: number | string; maxOrder: number | string | null; fee: number | string }
const shippingRuleFor = <T extends ShippingRuleLike>(rules: T[], orderValue: number): T | undefined =>
  rules.find((r) => orderValue >= Number(r.minOrder) && (r.maxOrder === null || r.maxOrder === undefined || orderValue < Number(r.maxOrder)));

// Order totals (doc 05 §5.4). The order value for shipping is the subtotal after discounts. A free-shipping coupon
// wins; else the matching rule's fee; an order that no rule covers pays the default fee (shippingFlat).
const orderTotals = ({ subtotal, discount, freeShipping, method, settings }: {
  subtotal: number;
  discount: number;
  freeShipping?: boolean;
  method: string;
  settings: { shippingRules: ShippingRuleLike[]; shippingFlat: number; codFee: number };
}) => {
  const rule = shippingRuleFor(settings.shippingRules, subtotal - discount);
  const shippingFee = freeShipping ? 0 : rule ? Number(rule.fee) : settings.shippingFlat;
  const codFee = method === "cod" ? settings.codFee : 0;
  return { subtotal, discount, shippingFee, codFee, grandTotal: subtotal - discount + shippingFee + codFee };
};

// Gross margin of a unit (doc 05 §5.4).
const grossMargin = (unit: Record<"netPaid" | "cgst" | "sgst" | "igst" | "productionCostSnapshot", Paise>, shippingCostShare = 0, gatewayFeeShare = 0) =>
  Number(unit.netPaid) - (Number(unit.cgst) + Number(unit.sgst) + Number(unit.igst)) - Number(unit.productionCostSnapshot) - shippingCostShare - gatewayFeeShare;

// Indian financial year (April–March) in IST: "2026-27".
const financialYear = (date = new Date()) => {
  const ist = new Date(date.getTime() + 5.5 * 3600 * 1000);
  const year = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
};

export { resolvePrice, inScope, evaluateCoupon, allocateDiscount, gstSplit, orderTotals, shippingRuleFor, grossMargin, financialYear };
