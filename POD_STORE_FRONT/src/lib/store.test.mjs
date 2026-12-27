import test from "node:test";
import assert from "node:assert/strict";
import { alongside, arrange, bySize, percentOff, printDpi } from "./store.ts";

const p = (listingId, category, slug, price) => ({ listingId, price, productType: { category, slug }, colours: [], sizes: [], tags: [], design: "a" });
const list = [p(1, "clothing", "tee", 200), p(2, "accessories", "mug", 100), p(3, "accessories", "frame", undefined), p(4, "accessories", "mug", 300)];
const ids = (options) => arrange(list, options).map((x) => x.listingId);

test("filters by category and type, keeping the order the API sent", () => {
  assert.deepEqual(ids({}), [1, 2, 3, 4]);
  assert.deepEqual(ids({ category: "accessories" }), [2, 3, 4]);
  assert.deepEqual(ids({ category: "accessories", type: "mug" }), [2, 4]);
});
test("sorts; a product without a price is last both ways", () => {
  assert.deepEqual(ids({ sort: "new" }), [4, 3, 2, 1]);
  assert.deepEqual(ids({ sort: "low" }), [2, 1, 4, 3]);
  assert.deepEqual(ids({ sort: "high" }), [4, 1, 2, 3]);
});
test("sizes run small to large", () => {
  assert.deepEqual(["L", "M", "S", "XS", "2XL"].sort(bySize), ["XS", "S", "M", "L", "2XL"]);
  assert.deepEqual(["10 * 20", "8 * 10"].sort(bySize), ["10 * 20", "8 * 10"]);
});
test("percent off never rounds up, and needs an MRP to show", () => {
  assert.equal(percentOff({ price: 20000, mrp: 25000, showMrp: true }), 20);
  assert.equal(percentOff({ price: 10010, mrp: 20000, showMrp: true }), 49);
  assert.equal(percentOff({ price: 20000, mrp: 20000, showMrp: false }), 0);
});
test("filters by colour, size, theme and price; no price never passes a price limit", () => {
  const black = { ...p(5, "clothing", "tee", 50000), colours: [{ name: "Black" }], sizes: ["M"], tags: [{ slug: "lotus" }] };
  const all = [black, p(6, "clothing", "tee", 20000), p(7, "clothing", "tee", undefined)];
  const got = (options) => arrange(all, options).map((x) => x.listingId);
  assert.deepEqual(got({ colour: "Black", size: "M", tag: "lotus" }), [5]);
  assert.deepEqual(got({ colour: "Black", size: "L" }), []);
  assert.deepEqual(got({ max: "200" }), [6]);
  assert.deepEqual(got({ max: "abc" }), [5, 6, 7]);
});
test("beside a product: its own design first, then designs sharing the most tags", () => {
  const make = (listingId, design, ...tags) => ({ ...p(listingId, "x", "x", 1), design, tags: tags.map((slug) => ({ slug })) });
  const one = make(1, "a", "red", "blue");
  const { sameDesign, similar } = alongside([one, make(2, "b"), make(3, "c", "red", "blue"), make(4, "a"), make(5, "d", "red")], one);
  assert.deepEqual(sameDesign.map((x) => x.listingId), [4]);
  assert.deepEqual(similar.map((x) => x.listingId), [3, 5, 2]);
});

test("a picture's sharpness follows the side that fills the print area", () => {
  assert.equal(printDpi({ w: 254, h: 254 }, { width: 1000, height: 500 }), 100);
  assert.equal(printDpi({ w: 200, h: 85 }, { width: 900, height: 1200 }), 359);
});
