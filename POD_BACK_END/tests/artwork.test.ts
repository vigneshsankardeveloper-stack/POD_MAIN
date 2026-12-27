import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { artFile, fitInside, placedAt, printSize, readArtwork, readPlace } from "../services/artwork";

const picture = (width: number, height: number, alpha = 1) => sharp({ create: { width, height, channels: 4, background: { r: 168, g: 58, b: 91, alpha } } });

test("a photo is turned the right way up and loses its hidden data", async () => {
  const photo = await picture(1200, 900).jpeg().withExif({ IFD0: { Copyright: "secret" } }).withMetadata({ orientation: 6 }).toBuffer();
  const art = await readArtwork(photo);
  assert.deepEqual([art.width, art.height, art.mime, art.seeThrough], [900, 1200, "image/jpeg", false]);
  assert.equal((await sharp(art.data).metadata()).exif, undefined);
});
test("a see-through background is noticed, a solid one with an alpha channel is not", async () => {
  assert.equal((await readArtwork(await picture(900, 900, 0.5).png().toBuffer())).seeThrough, true);
  assert.equal((await readArtwork(await picture(900, 900, 1).png().toBuffer())).seeThrough, false);
});
test("small, broken and fake pictures are refused with a reason", async () => {
  await assert.rejects(readArtwork(await picture(799, 2000).png().toBuffer()), /at least 800/);
  await assert.rejects(readArtwork(Buffer.from("<svg onload=alert(1)>".padEnd(64))), /PNG, JPG or WebP/);
  const whole = await picture(1000, 1000).jpeg().toBuffer();
  await assert.rejects(readArtwork(whole.subarray(0, 700)), /could not be read|PNG, JPG or WebP/);
  await assert.rejects(readArtwork({}), /Choose a picture/);
});
test("paper prints at the ordered size, everything else at the print spec, with the art whole", () => {
  const paper = { printMethod: "paper", printWMm: "297.00", printHMm: "420.00" };
  assert.deepEqual(printSize(paper, "A2"), { w: 420, h: 594 });
  assert.equal(printSize(paper, "40 x 40"), null); // not known: staff are told nothing rather than something wrong
  assert.deepEqual(printSize({ printMethod: "dtg", printWMm: "300.00", printHMm: "400.00" }, "M"), { w: 300, h: 400 });
  assert.deepEqual(fitInside({ w: 200, h: 85 }, { widthPx: 900, heightPx: 1200 }), { w: 64, h: 85 });
});
test("artwork outside its folder is never opened", () => {
  assert.equal(artFile("designs/../../app.ts"), null);
  assert.equal(artFile(null), null);
});
test("a placed picture is measured from the print area's edges, and a cut edge is noticed", () => {
  const [shirt, art] = [{ w: 300, h: 400 }, { widthPx: 1000, heightPx: 2000 }];
  assert.deepEqual(placedAt(shirt, art, { x: 0.25, y: 0.5, scale: 0.5 }), { printMm: { w: 150, h: 300 }, leftMm: 0, topMm: 50, cut: false });
  assert.deepEqual(placedAt(shirt, art, { x: 0.5, y: 0.5, scale: 1 }), { printMm: { w: 300, h: 600 }, leftMm: 0, topMm: -100, cut: true });
});
test("only a real position is accepted", () => {
  assert.equal(readPlace(undefined), null);
  assert.deepEqual(readPlace({ x: 0.123456, y: 1, scale: 2, extra: 1 }), { x: 0.1235, y: 1, scale: 2 });
  for (const bad of [{}, { x: -0.1, y: 0, scale: 1 }, { x: 0.5, y: 0.5, scale: 0 }, { x: "0.5", y: 0.5, scale: 1 }, { x: 0.5, y: NaN, scale: 1 }, { x: 0.5, y: 0.5, scale: 1e9 }]) assert.throws(() => readPlace(bad), /not valid/);
});
