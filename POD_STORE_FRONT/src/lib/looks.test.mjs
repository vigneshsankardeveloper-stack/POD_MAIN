import assert from "node:assert/strict";
import { test } from "node:test";
import { onePerType } from "./looks.ts";

test("one product per type, known types first", () => {
  const p = (slug, id) => ({ productType: { slug }, id });
  assert.deepEqual(onePerType([p("tote", 1), p("frame", 2), p("mug", 3), p("t-shirt", 5)]).map((x) => x.productType.slug), ["t-shirt", "mug", "frame", "tote"]);
});
