// Profile photos of admin users, stored under private/users/ as <sha256>.webp; key "users/<file>".
// Staff photos: only signed-in users can open them (GET /users/photos/:file), unlike the public store media.
import type { Response } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { imageInfo } from "./imageInfo";
import { HttpError, need } from "../services/platform";
import { ROOT } from "./paths";

const DIR = path.join(ROOT, "private", "users");
const SIZE = 512; // shown at 72 px at most
const FILE = /^[a-f0-9]{64}\.webp$/;

const isPhotoKey = (key: unknown): key is string => typeof key === "string" && key.startsWith("users/") && FILE.test(key.slice(6));

// Crops to a square and re-encodes, which also applies the phone's rotation and drops its location data.
const savePhoto = async (buf: unknown): Promise<string> => {
  need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
  need(imageInfo(buf), "Upload a PNG, JPG or WebP image");
  let photo: Buffer;
  try {
    photo = await sharp(buf).rotate().resize(SIZE, SIZE, { fit: "cover" }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw new HttpError(400, "This image could not be read. Try another file");
  }
  const name = `${crypto.createHash("sha256").update(photo).digest("hex")}.webp`;
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, name), photo);
  return `users/${name}`;
};

const sendPhoto = (res: Response, name: string) => {
  need(FILE.test(String(name || "")), "Photo not found", 404);
  const file = path.join(DIR, name);
  need(fs.existsSync(file), "Photo not found", 404);
  res.setHeader("Content-Type", "image/webp");
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  return new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
};

export { isPhotoKey, savePhoto, sendPhoto };
