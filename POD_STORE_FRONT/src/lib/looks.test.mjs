import assert from "node:assert/strict";
import { test } from "node:test";
import { offerParts, onePerType } from "./looks.ts";

test("an offer's discount is pulled out; other wording stays as typed", () => {
  assert.deepEqual(offerParts("Opening offer: 10% off orders of ₹300 or more."), { big: "10% off", rest: "on orders of ₹300 or more" });
  assert.deepEqual(offerParts("₹1,000 off this week"), { big: "₹1,000 off", rest: "this week" });
  assert.deepEqual(offerParts("Diwali: 20% off"), { big: "20% off", rest: "Diwali: 20% off" });
  assert.deepEqual(offerParts("New designs every Friday"), { big: "", rest: "New designs every Friday" });
});

test("one product per type, known types first", () => {
  const p = (slug, id) => ({ productType: { slug }, id });
  assert.deepEqual(onePerType([p("tote", 1), p("frame", 2), p("mug", 3), p("t-shirt", 5)]).map((x) => x.productType.slug), ["t-shirt", "mug", "frame", "tote"]);
});
