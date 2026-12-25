import test from "node:test";
import assert from "node:assert/strict";
import { resolvePrice, evaluateCoupon, allocateDiscount, gstSplit, orderTotals, financialYear } from "../services/money";
import { deriveOrderStatus, canTransition } from "../services/stateMachines";

test("price resolution: override wins, surcharge added to both", () => {
  const style = { defaultPrice: 59900, defaultMrp: 79900 };
  assert.deepEqual(resolvePrice({ style, sku: { sizeSurcharge: 10000 } }), { price: 69900, mrp: 89900, showMrp: true });
  assert.deepEqual(resolvePrice({ override: { price: 64900, mrp: 64900 }, style, sku: {} }), { price: 64900, mrp: 64900, showMrp: false });
});

test("discount allocation: exact paise, last (most expensive) unit absorbs remainder", () => {
  const units = [{ unitPrice: 69900 }, { unitPrice: 49900 }, { unitPrice: 49900 }];
  const alloc = allocateDiscount(units, [0, 1, 2], 10001);
  assert.equal(alloc.reduce((a, b) => a + b, 0), 10001);
  assert.ok(alloc.every((a, i) => a >= 0 && a <= units[i].unitPrice));
  assert.equal(alloc[1], Math.floor((10001 * 49900) / 169700));
});

test("discount allocation property: random carts always sum exactly", () => {
  for (let n = 0; n < 2000; n++) {
    const units = Array.from({ length: 1 + (n % 7) }, () => ({ unitPrice: 100 + Math.floor(Math.random() * 300000) }));
    const eligible = units.map((_, i) => i).filter(() => Math.random() > 0.3);
    if (!eligible.length) continue;
    const cap = eligible.reduce((s, i) => s + units[i].unitPrice, 0);
    const discount = Math.floor(Math.random() * cap);
    const alloc = allocateDiscount(units, eligible, discount);
    assert.equal(alloc.reduce((a, b) => a + b, 0), discount);
  }
});

test("GST split: intra-state halves, inter-state IGST, sums back to amount", () => {
  const intra = gstSplit(59900, 1200, true);
  assert.equal(intra.taxableValue + intra.cgst + intra.sgst, 59900);
  assert.equal(intra.taxableValue, Math.round(59900 / 1.12));
  const inter = gstSplit(59901, 500, false);
  assert.equal(inter.taxableValue + inter.igst, 59901);
  assert.equal(inter.cgst + inter.sgst, 0);
});

test("coupon: pct with cap, min cart, scope, first order", () => {
  const units = [{ unitPrice: 100000, productTypeId: 1 }, { unitPrice: 100000, productTypeId: 2 }];
  const pct = { isActive: true, type: "pct", value: 1000, maxDiscount: 15000, minCart: 0, scope: { type: "all" } };
  assert.equal(evaluateCoupon(pct, units).discount, 15000);
  assert.equal(evaluateCoupon({ ...pct, maxDiscount: null, scope: { type: "product_type", ids: [2] } }, units).discount, 10000);
  assert.equal(evaluateCoupon({ ...pct, minCart: 300000 }, units).ok, false);
  assert.equal(evaluateCoupon({ ...pct, firstOrderOnly: true }, units, { customerOrderCount: 1 }).ok, false);
  assert.equal(evaluateCoupon({ ...pct, type: "free_ship" }, units).freeShipping, true);
});

// Today's default as rules: ₹59 below ₹499, free from ₹499.
const RULES = [{ minOrder: 0, maxOrder: 49900, fee: 5900 }, { minOrder: 49900, maxOrder: null, fee: 0 }];

test("order totals: shipping rule and COD fee", () => {
  const settings = { shippingRules: RULES, shippingFlat: 5900, codFee: 4900 };
  assert.deepEqual(orderTotals({ subtotal: 40000, discount: 0, method: "cod", settings }), { subtotal: 40000, discount: 0, shippingFee: 5900, codFee: 4900, grandTotal: 50800 });
  assert.equal(orderTotals({ subtotal: 60000, discount: 5000, method: "online", settings }).shippingFee, 0);
});

test("derived order status", () => {
  assert.equal(deriveOrderStatus(["confirmed", "confirmed"]), "confirmed");
  assert.equal(deriveOrderStatus(["shipped", "in_production"]), "partially_shipped");
  assert.equal(deriveOrderStatus(["cancelled", "in_production", "confirmed"]), "confirmed+partially_cancelled");
});

test("state machine rejects illegal moves", () => {
  assert.ok(canTransition("unit", "confirmed", "in_production"));
  assert.ok(!canTransition("unit", "delivered", "confirmed"));
  assert.ok(canTransition("design", "unpublished", "published"));
  assert.ok(!canTransition("design", "published", "draft"));
});

test("financial year", () => {
  assert.equal(financialYear(new Date("2026-12-16T00:00:00Z")), "2026-27");
  assert.equal(financialYear(new Date("2027-03-31T12:00:00Z")), "2026-27");
  assert.equal(financialYear(new Date("2027-03-31T19:00:00Z")), "2027-28"); // already 1 April in IST
});

test("shipping rules: from is included, below is not, counted after the discount", () => {
  const settings = { shippingRules: RULES, shippingFlat: 5900, codFee: 4900 };
  const fee = (order: any, over = {}) => orderTotals({ discount: 0, method: "online", settings: { ...settings, ...over }, ...order }).shippingFee;
  assert.equal(fee({ subtotal: 49900 }), 0, "exactly the from amount of the free rule ships free");
  assert.equal(fee({ subtotal: 49899 }), 5900, "one paisa below pays");
  assert.equal(fee({ subtotal: 52000, discount: 5000 }), 5900, "a discount can take the order into a lower rule");
  assert.equal(fee({ subtotal: 10000, freeShipping: true }), 0, "a free-shipping coupon beats every rule");
});

test("shipping rules: several slabs, and the default fee when no rule covers the order", () => {
  const shippingRules = [{ minOrder: 0, maxOrder: 50000, fee: 7900 }, { minOrder: 50000, maxOrder: 100000, fee: 4900 }, { minOrder: 150000, maxOrder: null, fee: 0 }];
  const fee = (subtotal: number) => orderTotals({ subtotal, discount: 0, method: "online", settings: { shippingRules, shippingFlat: 9900, codFee: 0 } }).shippingFee;
  assert.equal(fee(30000), 7900);
  assert.equal(fee(50000), 4900, "a slab starts at its from amount");
  assert.equal(fee(99999), 4900);
  assert.equal(fee(120000), 9900, "the gap from ₹1,000 to ₹1,500 pays the default fee");
  assert.equal(fee(9900000), 0, "the open-ended top slab");
  assert.equal(orderTotals({ subtotal: 1000, discount: 0, method: "online", settings: { shippingRules: [], shippingFlat: 5900, codFee: 0 } }).shippingFee, 5900, "no rules: everyone pays the default fee");
});
