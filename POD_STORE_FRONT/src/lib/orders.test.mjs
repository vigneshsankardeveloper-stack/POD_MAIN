import assert from "node:assert/strict";
import { test } from "node:test";
import { headline, phoneText, stepOf } from "./orders.ts";

test("the headline names what is coming", () => {
  assert.equal(headline(["T-shirt", "Mug"], "shipped"), "Your T-shirt and mug are on the way");
  assert.equal(headline(["Framed print"], "in_production"), "Your framed print is being printed");
  assert.equal(headline(["Mug", "Mug"], "confirmed+partially_cancelled"), "Your 2 mugs are next to be printed");
  assert.equal(headline(["T - Shirt", "T - Shirt"], "packed"), "Your 2 T-Shirts are packed");
  assert.equal(headline(["T-shirt", "Mug", "Framed print"], "packed"), "Your order is packed");
  assert.equal(headline(["Mug", "T-shirt"], "partially_shipped"), "Your order: partly shipped");
});
test("finished orders have no step", () => {
  assert.deepEqual(["confirmed", "in_production", "packed", "out_for_delivery", "shipped+partially_cancelled", "delivered", "cancelled", "rto"].map(stepOf), [0, 1, 2, 3, 3, -1, -1, -1]);
});
test("a phone number is shown in two groups; anything else as it is", () => {
  assert.deepEqual([phoneText("+919876543210"), phoneText("+14155550100")], ["+91 98765 43210", "+14155550100"]);
});
