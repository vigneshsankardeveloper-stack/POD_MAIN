import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { hashCode, readCustomer, signCustomer } from "../services/customerAuth";

process.env.SECRET_KEY = "test-secret"; // read when a key is needed, not on import

test("a shopper's token reads back, and a changed one does not", () => {
  const token = signCustomer(7);
  assert.equal(readCustomer(token), 7);
  assert.equal(readCustomer(`${token}x`), null);
  assert.equal(readCustomer(undefined), null);
});
test("shopper and staff tokens never pass for each other", () => {
  assert.throws(() => jwt.verify(signCustomer(1), "test-secret"));
  assert.equal(readCustomer(jwt.sign({ customerId: 1, userId: 1 }, "test-secret")), null);
});
test("a code only matches its own phone", () => {
  assert.equal(hashCode("+911111111111", "123456"), hashCode("+911111111111", "123456"));
  assert.notEqual(hashCode("+911111111111", "123456"), hashCode("+912222222222", "123456"));
});
