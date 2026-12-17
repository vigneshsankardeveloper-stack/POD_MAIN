// Site media (banner and collection images), stored under private/media/ as <sha256>.<ext>; key "media/<file>".
// Public: the storefront serves them at /api/store/media/<file>.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { imageInfo } = require("./imageInfo");
const { need } = require("../services/platform");

const DIR = path.join(__dirname, "..", "private", "media");
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

const saveMedia = (buf) => {
  need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
  const info = imageInfo(buf);
  need(info, "Upload a PNG, JPG or WebP image");
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[info.mime];
  const name = `${crypto.createHash("sha256").update(buf).digest("hex")}.${ext}`;
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, name), buf);
  return { key: `media/${name}`, info };
};

const sendMedia = (res, name) => {
  need(/^[a-f0-9]{64}\.(png|jpg|webp)$/.test(String(name || "")), "Image not found", 404);
  const file = path.join(DIR, name);
  need(fs.existsSync(file), "Image not found", 404);
  res.setHeader("Content-Type", MIME[path.extname(file).slice(1)]);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  return new Promise((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
};

// Public URL of a media key (null when empty).
const mediaUrl = (key) => (key && String(key).startsWith("media/") ? `/api/store/${key}` : null);

module.exports = { saveMedia, sendMedia, mediaUrl };
