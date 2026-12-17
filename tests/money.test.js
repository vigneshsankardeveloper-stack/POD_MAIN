const test = require("node:test");
const assert = require("node:assert/strict");
const { resolvePrice, evaluateCoupon, allocateDiscount, gstSplit, orderTotals, financialYear } = require("../services/money");
const { deriveOrderStatus, canTransition } = require("../services/stateMachines");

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

test("order totals: free shipping threshold and COD fee", () => {
  const settings = { freeShipThreshold: 49900, shippingFlat: 5900, codFee: 4900 };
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
