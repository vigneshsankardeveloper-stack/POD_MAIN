import test from "node:test";
import assert from "node:assert/strict";
import { centred, fillScale, fitScale, isCut, moveTo } from "./place.ts";

const mug = { w: 200, h: 85 };
const tall = { width: 900, height: 1200 };
test("a picture first sits whole in the middle, and can fill the area", () => {
  assert.equal(Math.round(fitScale(mug, tall) * 200), 64); // mm, the height decides
  assert.equal(fillScale(mug, tall), 1);
  assert.equal(isCut(mug, tall, centred(mug, tall)), false);
  assert.equal(isCut(mug, tall, { x: 0.5, y: 0.5, scale: fillScale(mug, tall) }), true);
});
test("moving keeps the middle of the picture on the area and settles in the centre", () => {
  const p = { x: 0.5, y: 0.5, scale: 0.3 };
  assert.deepEqual(moveTo(p, 1.4, -2), { x: 1, y: 0, scale: 0.3 });
  assert.equal(moveTo(p, 0.505, 0.4).x, 0.5);
  assert.equal(isCut(mug, tall, moveTo(p, 0, 0.5)), true);
});
