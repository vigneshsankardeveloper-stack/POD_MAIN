import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { ROOT } from "../utils/paths";
import { customerPhotos, isPhotoKey } from "../utils/userPhotos";

const file = (key: string) => path.join(ROOT, "private", key);

test("a shopper's photo is a square WebP without location data, and each shopper has their own file", async () => {
  const picture = await sharp({ create: { width: 900, height: 300, channels: 3, background: "#a83a5b" } }).withExif({ IFD0: { Copyright: "secret" } }).jpeg().toBuffer();
  const [a, b] = [await customerPhotos.savePhoto(picture, "test:1"), await customerPhotos.savePhoto(picture, "test:2")];
  try {
    const meta = await sharp(fs.readFileSync(file(a))).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height, meta.exif], ["webp", 512, 512, undefined]);
    assert.notEqual(a, b);
    assert.equal(isPhotoKey(a), false); // never accepted as a staff photo
    customerPhotos.removePhoto(a);
    assert.deepEqual([fs.existsSync(file(a)), fs.existsSync(file(b))], [false, true]);
  } finally { customerPhotos.removePhoto(a); customerPhotos.removePhoto(b); }
});
test("a file that is not an image is refused, and only photo keys can be removed", async () => {
  await assert.rejects(customerPhotos.savePhoto(Buffer.from("<svg onload=alert(1)>".padEnd(64)), "test:1"), /PNG, JPG or WebP/);
  customerPhotos.removePhoto("customers/../../app.ts");
  assert.ok(fs.existsSync(path.join(ROOT, "app.ts")));
});
