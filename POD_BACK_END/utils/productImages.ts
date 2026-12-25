// Blank product photos (style main image, per-colour images), stored under private/products/<productStyleId>/.
import type { Response } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { imageInfo } from "./imageInfo";
import { need } from "../services/platform";
import { ROOT } from "./paths";

const DIR = path.join(ROOT, "private", "products");
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

// Validates and writes the image; returns its key (products/<productStyleId>/<sha>.<ext>).
const saveProductImage = (productStyleId: number | string, buf: unknown) => {
  need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
  const info = imageInfo(buf);
  need(info, "Upload a PNG, JPG or WebP image");
  need(Math.min(info.width, info.height) >= 400, `Image is ${info.width}×${info.height}px; at least 400px on the short side is required`);
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[info.mime];
  const name = `${crypto.createHash("sha256").update(buf).digest("hex")}.${ext}`;
  fs.mkdirSync(path.join(DIR, String(Number(productStyleId))), { recursive: true });
  fs.writeFileSync(path.join(DIR, String(Number(productStyleId)), name), buf);
  return { key: `products/${Number(productStyleId)}/${name}`, info };
};

// Streams a stored image; resolves when sent.
const sendProductImage = (res: Response, key: string | null | undefined, cache = "private, max-age=300") => {
  const parts = String(key || "").split("/");
  need(parts.length === 3 && parts[0] === "products", "Image not found", 404);
  const file = path.join(DIR, parts[1], parts[2]);
  need(file.startsWith(DIR + path.sep) && fs.existsSync(file), "Image not found", 404);
  res.setHeader("Content-Type", MIME[path.extname(file).slice(1)] || "application/octet-stream");
  res.setHeader("Cache-Control", cache);
  return new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
};

export { saveProductImage, sendProductImage };

// Absolute path of a stored product image (products/<productStyleId>/<file>), or null when it is not a valid, existing key.
const productImagePath = (key: string | null | undefined): string | null => {
  const parts = String(key || "").split("/");
  if (parts.length !== 3 || parts[0] !== "products") return null;
  const file = path.join(DIR, parts[1], parts[2]);
  return file.startsWith(DIR + path.sep) && fs.existsSync(file) ? file : null;
};
export { productImagePath };
