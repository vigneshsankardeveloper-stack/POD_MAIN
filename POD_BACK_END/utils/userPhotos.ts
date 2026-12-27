// Profile photos, stored under private/<folder>/ as <sha256>.webp; key "<folder>/<file>".
// Staff ("users"): any signed-in user can open them (GET /users/photos/:file). Shoppers ("customers"): only the shopper (GET /store/profile/photo/:file).
// Neither is public, unlike the store media.
import type { Response } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { imageInfo } from "./imageInfo";
import { HttpError, need } from "../services/platform";
import { ROOT } from "./paths";

const SIZE = 512; // shown at 150 px at most
const FILE = /^[a-f0-9]{64}\.webp$/;

const photoStore = (folder: string) => {
  const dir = path.join(ROOT, "private", folder);
  const isPhotoKey = (key: unknown): key is string => typeof key === "string" && key.startsWith(`${folder}/`) && FILE.test(key.slice(folder.length + 1));

  // Crops to a square and re-encodes, which also applies the phone's rotation and drops its location data.
  // owner: gives two people with the same picture a file each, so one of them can be removed.
  const savePhoto = async (buf: unknown, owner = ""): Promise<string> => {
    need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
    need(imageInfo(buf), "Upload a PNG, JPG or WebP image");
    let photo: Buffer;
    try {
      photo = await sharp(buf).rotate().resize(SIZE, SIZE, { fit: "cover" }).webp({ quality: 85 }).toBuffer();
    } catch {
      throw new HttpError(400, "This image could not be read. Try another file");
    }
    const name = `${crypto.createHash("sha256").update(owner).update(photo).digest("hex")}.webp`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), photo);
    return `${folder}/${name}`;
  };

  const sendPhoto = (res: Response, name: string) => {
    need(FILE.test(String(name || "")), "Photo not found", 404);
    const file = path.join(dir, name);
    need(fs.existsSync(file), "Photo not found", 404);
    res.setHeader("Content-Type", "image/webp");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    return new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
  };

  const removePhoto = (key: unknown) => { if (isPhotoKey(key)) fs.rmSync(path.join(dir, key.slice(folder.length + 1)), { force: true }); };

  return { isPhotoKey, savePhoto, sendPhoto, removePhoto };
};

const { isPhotoKey, savePhoto, sendPhoto } = photoStore("users");
const customerPhotos = photoStore("customers");

export { isPhotoKey, savePhoto, sendPhoto, customerPhotos };
