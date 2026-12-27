import test from "node:test";
import assert from "node:assert/strict";
import { inline, parseMarkdown, safeHref } from "./markdown.ts";

test("headings, paragraphs and lists", () => {
  const blocks = parseMarkdown("## Time\r\nThree days.\nMaybe four.\n\n- One\n- Two\n\n1. First");
  assert.deepEqual(blocks.map((b) => [b.kind, b.lines.length]), [["h2", 1], ["p", 2], ["ul", 2], ["ol", 1]]);
  assert.deepEqual(parseMarkdown(null), []);
});
test("bold, italic and links", () => {
  assert.deepEqual(inline("a **b** *c* [d](/e)"), [
    { kind: "text", text: "a " }, { kind: "bold", text: "b" }, { kind: "text", text: " " }, { kind: "italic", text: "c" }, { kind: "text", text: " " }, { kind: "link", text: "d", href: "/e" },
  ]);
});
test("unsafe links stay plain text", () => {
  assert.ok(inline("[bad](javascript:void)").every((part) => part.kind === "text"));
  for (const bad of ["javascript:x", " JavaScript:x", "//evil.example", "/\\evil.example", "data:text/html,x", "", null]) assert.equal(safeHref(bad), null);
  for (const ok of ["/pages/shipping", "https://a.example", "mailto:a@b.example", "tel:+911234567890"]) assert.equal(safeHref(ok), ok);
});
