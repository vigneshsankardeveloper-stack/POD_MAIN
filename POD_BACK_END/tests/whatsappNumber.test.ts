import test from "node:test";
import assert from "node:assert/strict";
import { whatsappNumber } from "../services/platform";

test("a WhatsApp number is kept as country code and digits", () => {
  assert.equal(whatsappNumber("98765 43210"), "919876543210");
  assert.equal(whatsappNumber("098765-43210"), "919876543210");
  assert.equal(whatsappNumber("+91 98765 43210"), "919876543210");
  assert.equal(whatsappNumber("+1 (415) 555-0100"), "14155550100");
  assert.equal(whatsappNumber("  "), "");
  for (const bad of ["12345", "call me", "+98765 43210", "9876543210 or 11"]) assert.equal(whatsappNumber(bad), null);
});
