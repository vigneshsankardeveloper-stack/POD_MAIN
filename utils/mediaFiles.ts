// Site media (banner and collection images), stored under private/media/ as <sha256>.<ext>; key "media/<file>".
// Public: the storefront serves them at /api/store/media/<file>.
import type { Response } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { imageInfo } from "./imageInfo";
import { need } from "../services/platform";
import { ROOT } from "./paths";

const DIR = path.join(ROOT, "private", "media");
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

const saveMedia = (buf: unknown) => {
  need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
  const info = imageInfo(buf);
  need(info, "Upload a PNG, JPG or WebP image");
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[info.mime];
  const name = `${crypto.createHash("sha256").update(buf).digest("hex")}.${ext}`;
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, name), buf);
  return { key: `media/${name}`, info };
};

const sendMedia = (res: Response, name: string) => {
  need(/^[a-f0-9]{64}\.(png|jpg|webp)$/.test(String(name || "")), "Image not found", 404);
  const file = path.join(DIR, name);
  need(fs.existsSync(file), "Image not found", 404);
  res.setHeader("Content-Type", MIME[path.extname(file).slice(1)]);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  return new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
};

// Public URL of a media key (null when empty).
const mediaUrl = (key: string | null | undefined) => (key && String(key).startsWith("media/") ? `/api/store/${key}` : null);

export { saveMedia, sendMedia, mediaUrl };
