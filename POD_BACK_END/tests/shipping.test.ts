import { test } from "node:test";
import assert from "node:assert/strict";
import { assignBlockedReason, shippingStatusOf, nextStatusesOf, trackingUrlOf, trackingTemplateError, readDetails, codToCollect } from "../services/shipping";
import { canTransition } from "../services/stateMachines";

const items = (...statuses: string[]) => statuses.map((status, orderItemId) => ({ orderItemId, status, netPaid: 50000 }));

test("an order waits for a shipping company once it is paid, or is COD", () => {
  assert.equal(shippingStatusOf({ paymentStatus: "paid" }, items("confirmed", "packed")), "pending_shipment");
  assert.equal(shippingStatusOf({ paymentStatus: "cod" }, items("confirmed")), "pending_shipment");
  assert.equal(shippingStatusOf({ paymentStatus: "pending" }, items("pending_payment")), null);
  assert.equal(shippingStatusOf({ paymentStatus: "failed" }, items("pending_payment")), null);
  assert.equal(shippingStatusOf({ paymentStatus: "expired" }, items("expired")), null);
});

test("cancelled and refunded orders cannot be assigned; a part-cancelled order can", () => {
  assert.equal(shippingStatusOf({ paymentStatus: "cod" }, items("cancelled")), "cancelled");
  assert.match(assignBlockedReason({ paymentStatus: "paid" }, items("refunded", "refunded")) || "", /cancelled and refunded/);
  assert.equal(assignBlockedReason({ paymentStatus: "paid" }, items("refunded", "confirmed")), null);
});

test("an existing shipment decides the status and blocks a second one", () => {
  const shipment = { status: "out_for_delivery", awb: "AB1234" };
  assert.equal(shippingStatusOf({ paymentStatus: "paid" }, items("out_for_delivery"), shipment), "out_for_delivery");
  assert.match(assignBlockedReason({ paymentStatus: "paid" }, items("confirmed"), shipment) || "", /already has a shipment/);
});

test("exchange replacements do not bring an order back to pending", () => {
  const delivered = [...items("exchanged"), { orderItemId: 9, status: "confirmed", exchangeOfOrderItemId: 0, netPaid: 50000 }];
  assert.equal(shippingStatusOf({ paymentStatus: "paid" }, delivered, { status: "delivered" }), "delivered");
  assert.notEqual(assignBlockedReason({ paymentStatus: "paid" }, delivered), null);
});

test("shipment statuses move forward only; cancelled is never offered", () => {
  assert.deepEqual(nextStatusesOf({ direction: "forward", status: "created" }), ["ready_for_pickup", "shipped"]);
  assert.deepEqual(nextStatusesOf({ direction: "forward", status: "delivered" }), []);
  assert.ok(canTransition("shipment", "failed_delivery", "out_for_delivery"));
  assert.ok(!canTransition("shipment", "shipped", "created"));
  assert.ok(!canTransition("shipment", "shipped", "cancelled"));
});

test("tracking links are web addresses with the AWB filled in", () => {
  assert.equal(trackingUrlOf("https://c.example/t/{awb}?n={awb}", "A1-2"), "https://c.example/t/A1-2?n=A1-2");
  assert.equal(trackingUrlOf(null, "A1"), null);
  assert.equal(trackingTemplateError("https://c.example/t/{awb}"), null);
  assert.equal(trackingTemplateError(""), null);
  for (const bad of ["javascript:alert('{awb}')", "c.example/{awb}", "https://c.example/t", "https://"]) assert.ok(trackingTemplateError(bad), bad);
});

test("shipment details are checked", () => {
  const good = { shippingCompanyId: "3", awb: " AB-1234 ", shippingCharge: 6500, shipmentDate: "2026-12-22", expectedDeliveryDate: "2026-12-22" };
  assert.deepEqual(readDetails(good), { shippingCompanyId: 3, awb: "AB-1234", shippingCharge: 6500, shipmentDate: "2026-12-22", eta: "2026-12-22" });
  assert.equal(readDetails({ ...good, shippingCharge: 0 }).shippingCharge, 0);
  for (const bad of [{ shippingCompanyId: "x" }, { awb: "<b>" }, { shippingCharge: 1.5 }, { shippingCharge: null }, { shipmentDate: "22-12-2026" }, { expectedDeliveryDate: "2026-12-21" }]) assert.throws(() => readDetails({ ...good, ...bad }));
});

test("only COD orders collect money, fees included", () => {
  const order = { shippingFee: 5900, codFee: 4900 };
  assert.equal(codToCollect({ ...order, paymentMethod: "cod" }, items("packed", "packed")), 110800);
  assert.equal(codToCollect({ ...order, paymentMethod: "online" }, items("packed")), 0);
});
