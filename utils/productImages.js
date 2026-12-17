// Blank product photos (style main image, per-colour images), stored under private/products/<styleId>/.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { imageInfo } = require("./imageInfo");
const { need } = require("../services/platform");

const DIR = path.join(__dirname, "..", "private", "products");
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

// Validates and writes the image; returns its key (products/<styleId>/<sha>.<ext>).
const saveProductImage = (styleId, buf) => {
  need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
  const info = imageInfo(buf);
  need(info, "Upload a PNG, JPG or WebP image");
  need(Math.min(info.width, info.height) >= 400, `Image is ${info.width}×${info.height}px; at least 400px on the short side is required`);
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[info.mime];
  const name = `${crypto.createHash("sha256").update(buf).digest("hex")}.${ext}`;
  fs.mkdirSync(path.join(DIR, String(Number(styleId))), { recursive: true });
  fs.writeFileSync(path.join(DIR, String(Number(styleId)), name), buf);
  return { key: `products/${Number(styleId)}/${name}`, info };
};

// Streams a stored image; resolves when sent.
const sendProductImage = (res, key, cache = "private, max-age=300") => {
  const parts = String(key || "").split("/");
  need(parts.length === 3 && parts[0] === "products", "Image not found", 404);
  const file = path.join(DIR, parts[1], parts[2]);
  need(file.startsWith(DIR + path.sep) && fs.existsSync(file), "Image not found", 404);
  res.setHeader("Content-Type", MIME[path.extname(file).slice(1)] || "application/octet-stream");
  res.setHeader("Cache-Control", cache);
  return new Promise((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
};

module.exports = { saveProductImage, sendProductImage };

// Absolute path of a stored product image (products/<styleId>/<file>), or null when it is not a valid, existing key.
const productImagePath = (key) => {
  const parts = String(key || "").split("/");
  if (parts.length !== 3 || parts[0] !== "products") return null;
  const file = path.join(DIR, parts[1], parts[2]);
  return file.startsWith(DIR + path.sep) && fs.existsSync(file) ? file : null;
};
module.exports.productImagePath = productImagePath;
