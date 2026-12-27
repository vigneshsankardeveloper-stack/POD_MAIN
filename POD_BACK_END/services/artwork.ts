// Artwork for printing, and pictures shoppers upload to print ("own designs").
// An own design is a Design with status "custom": it is never listed, and only someone holding its secret slug can see or order it.
// From there it is priced, ordered and printed like any other design.
import crypto from "crypto";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import { Op, type Sequelize } from "sequelize";
import { pod, type PodModels } from "../models/pod";
import { imageInfo } from "../utils/imageInfo";
import { ROOT } from "../utils/paths";
import { HttpError, need } from "./platform";

const PRIVATE_DIR = path.join(ROOT, "private", "designs");
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const MIN_SIDE = 800; // same rule as the admin's design studio (F-51)
const PREVIEW_SIDE = 1200;
const KEEP_DAYS = 30;
const live = { isRemoved: false, isActive: true };
export const OWN_KEY = /^own-[a-f0-9]{32}$/;

/** Path of a stored artwork ("designs/<id>/<file>"), or null when it is missing or outside the folder. */
export const artFile = (storageKey?: string | null) => {
  if (!storageKey) return null;
  const file = path.join(PRIVATE_DIR, ...String(storageKey).split("/").slice(1));
  return file.startsWith(PRIVATE_DIR + path.sep) && fs.existsSync(file) ? file : null;
};

// Paper sizes are printed at their own size; other products print at the style's print spec.
const PAPER: Record<string, [number, number]> = { A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841] };
/** Size of the print area in mm, or null when it is not known. */
export const printSize = (spec: any, size?: string | null) => {
  if (!spec) return null;
  if (spec.printMethod !== "paper") return { w: Number(spec.printWMm), h: Number(spec.printHMm) };
  const paper = PAPER[String(size || "").trim().toUpperCase()];
  return paper ? { w: paper[0], h: paper[1] } : null;
};
/** Size of the artwork in mm, whole and centred inside the print area, as the store shows it. */
export const fitInside = (area: { w: number; h: number }, art: { widthPx: number; heightPx: number }) => {
  const k = Math.min(area.w / art.widthPx, area.h / art.heightPx);
  return { w: Math.round(art.widthPx * k), h: Math.round(art.heightPx * k) };
};

/** Where a shopper put their picture: x, y = its centre inside the print area (0–1), scale = its width / the area's width. */
export interface Place { x: number; y: number; scale: number }
/** Checks a position sent by the browser; null when none was sent (the picture is then whole and centred). */
export const readPlace = (value: any): Place | null => {
  if (value === undefined || value === null) return null;
  const [x, y, scale] = [value.x, value.y, value.scale].map((n) => (typeof n === "number" ? Math.round(n * 10000) / 10000 : NaN));
  need(x >= 0 && x <= 1 && y >= 0 && y <= 1 && scale >= 0.01 && scale <= 10, "The position of the picture is not valid. Please place it again.");
  return { x, y, scale };
};
/** The placed artwork in mm: its size, the distance of its left and top edge from the print area's (negative: outside), and whether an edge is cut. */
export const placedAt = (area: { w: number; h: number }, art: { widthPx: number; heightPx: number }, p: Place) => {
  const w = p.scale * area.w;
  const h = (w * art.heightPx) / art.widthPx;
  const [left, top] = [p.x * area.w - w / 2, p.y * area.h - h / 2];
  const mm = Math.round;
  return { printMm: { w: mm(w), h: mm(h) }, leftMm: mm(left), topMm: mm(top), cut: left < -0.5 || top < -0.5 || left + w > area.w + 0.5 || top + h > area.h + 0.5 };
};

/** What ordered items are printed with: the artwork as it was when ordered (older orders: the design's artwork now), its size, and whether the shopper sent it. */
export const printDetails = async (m: PodModels, orderItemIds: number[]) => {
  const items = orderItemIds.length ? await m.OrderItem.findAll({
    where: { orderItemId: orderItemIds }, attributes: ["orderItemId", "listingId", "printFileKey", "printSpecId", "placementId", "variantSnap"],
    include: [{ model: m.Listing, as: "listing", attributes: ["listingId", "designId"], include: [{ model: m.Design, as: "design", attributes: ["designId", "status", "originalDesignAssetId"] }] }],
  }) : [];
  const designIds = [...new Set(items.map((i: any) => i.listing?.designId).filter(Boolean))];
  const specIds = [...new Set(items.map((i: any) => i.printSpecId).filter(Boolean))];
  const placementIds = [...new Set(items.map((i: any) => i.placementId).filter(Boolean))];
  const [assets, specs, placements] = await Promise.all([
    m.DesignAsset.findAll({ where: { designId: designIds }, raw: true }),
    m.PrintSpec.findAll({ where: { printSpecId: specIds }, raw: true }),
    m.Placement.findAll({ where: { placementId: placementIds }, raw: true }),
  ]);
  return new Map<number, any>(items.map((i: any) => {
    const design = i.listing?.design;
    const asset: any = assets.find((a: any) => a.designId === design?.designId && (i.printFileKey ? a.storageKey === i.printFileKey : a.designAssetId === design.originalDesignAssetId));
    const spec: any = specs.find((s: any) => s.printSpecId === i.printSpecId);
    const variant = typeof i.variantSnap === "string" ? JSON.parse(i.variantSnap) : i.variantSnap;
    const area = printSize(spec, variant?.size);
    // Only shoppers place their own pictures; the shop's designs are always whole and centred.
    const own = design?.status === "custom";
    const placement: any = own && area && asset ? placements.find((p: any) => p.placementId === i.placementId) : null;
    const place = placement ? { x: Number(placement.x), y: Number(placement.y), scale: Number(placement.scale) } : null;
    return [i.orderItemId, {
      storageKey: asset?.storageKey || null, mime: asset?.mime || null, own,
      widthPx: asset?.widthPx || null, heightPx: asset?.heightPx || null, method: spec?.printMethod || null,
      printMm: area && asset ? fitInside(area, asset) : null,
      ...(place && placedAt(area!, asset, place)),
      spot: place ? { ...place, ...area!, wrap: placement.view === "wrap" } : null,
    }];
  }));
};

/** The products a shopper can put an own design on: the styles and colours the shop already sells, by product type. */
export const sellableBlanks = async (m: PodModels) => {
  const listings = await m.Listing.findAll({
    where: { ...live, enabled: true },
    include: [
      { model: m.Design, as: "design", required: true, where: { ...live, status: "published" }, attributes: ["designId"] },
      { model: m.ProductType, as: "productType", required: true, where: live },
      { model: m.ListingColour, as: "colours", attributes: ["styleColourId"] },
    ],
    order: [["popularityScore", "DESC"], ["listingId", "DESC"]],
  });
  const byType = new Map<number, any>();
  for (const l of listings as any[]) {
    const styles = typeof l.productStyleIds === "string" ? JSON.parse(l.productStyleIds) : l.productStyleIds;
    const colours = l.colours.map((c: any) => c.styleColourId);
    const kept = byType.get(l.productTypeId);
    if (!kept) byType.set(l.productTypeId, { productTypeId: l.productTypeId, productType: l.productType, defaultProductStyleId: l.defaultProductStyleId, defaultStyleColourId: l.defaultStyleColourId, styleIds: styles?.length ? styles.map(Number) : null, colourIds: colours.length ? colours : null });
    else {
      // null = everything of the type
      kept.styleIds = kept.styleIds && styles?.length ? [...new Set([...kept.styleIds, ...styles.map(Number)])] : null;
      kept.colourIds = kept.colourIds && colours.length ? [...new Set([...kept.colourIds, ...colours])] : null;
    }
  }
  return [...byType.values()];
};

// Checks the file by decoding it. A photo is turned the right way up and loses its location data; PNG and WebP are kept as sent.
export const readArtwork = async (buf: unknown) => {
  need(Buffer.isBuffer(buf) && buf.length, "Choose a picture to upload");
  const info = imageInfo(buf);
  need(info, "Upload a PNG, JPG or WebP picture");
  try {
    const open = () => sharp(buf as Buffer, { limitInputPixels: 150e6 }).rotate();
    const { data, info: size } = info!.mime === "image/jpeg"
      ? await open().keepIccProfile().jpeg({ quality: 96, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true })
      : { data: buf as Buffer, info: { width: info!.width, height: info!.height } };
    const preview = await open().resize(PREVIEW_SIDE, PREVIEW_SIDE, { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
    // An alpha channel that is fully solid is not a see-through background.
    const seeThrough = info!.hasAlpha && !(await sharp(preview).stats()).isOpaque;
    need(Math.min(size.width, size.height) >= MIN_SIDE, `This picture is ${size.width} × ${size.height} pixels. It needs at least ${MIN_SIDE} on its short side to print well.`);
    return { data, preview, mime: info!.mime, width: size.width, height: size.height, seeThrough };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "This picture could not be read. Try another file.");
  }
};

const previewFile = (storageKey: string) => artFile(storageKey.replace(/\.\w+$/, "-preview.webp"));

/** Saves a shopper's picture as an own design, sold on every product in sellableBlanks. */
export const createOwnDesign = async (sequelize: Sequelize, buf: unknown) => {
  const m = pod(sequelize);
  const art = await readArtwork(buf);
  const blanks = await sellableBlanks(m);
  need(blanks.length, "Nothing can be printed right now. Please try again later.", 503);
  const key = `own-${crypto.randomBytes(16).toString("hex")}`;
  const sha256 = crypto.createHash("sha256").update(art.data).digest("hex");
  let dir = "";
  try {
    return await sequelize.transaction(async (transaction) => {
      const design = await m.Design.create({ slug: key, title: "Own design", status: "custom" }, { transaction });
      const storageKey = `designs/${design.designId}/${sha256}.${EXT[art.mime]}`;
      dir = path.join(PRIVATE_DIR, String(design.designId));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${sha256}.${EXT[art.mime]}`), art.data);
      fs.writeFileSync(path.join(dir, `${sha256}-preview.webp`), art.preview);
      const asset = await m.DesignAsset.create({ designId: design.designId, kind: "original", storageKey, mime: art.mime, widthPx: art.width, heightPx: art.height, hasAlpha: art.seeThrough, bytes: art.data.length, sha256 }, { transaction });
      await design.update({ originalDesignAssetId: asset.designAssetId }, { transaction });
      const listings: Record<string, number> = {};
      for (const b of blanks) {
        const listing = await m.Listing.create({ designId: design.designId, productTypeId: b.productTypeId, enabled: true, defaultProductStyleId: b.defaultProductStyleId, defaultStyleColourId: b.defaultStyleColourId, productStyleIds: b.styleIds }, { transaction });
        if (b.colourIds) await m.ListingColour.bulkCreate(b.colourIds.map((styleColourId: number) => ({ listingId: listing.listingId, styleColourId })), { transaction });
        listings[b.productType.slug] = listing.listingId;
      }
      return { key, image: ownArtUrl(key), width: art.width, height: art.height, seeThrough: art.seeThrough, listings };
    });
  } catch (error) {
    if (dir) fs.rmSync(dir, { recursive: true, force: true }); // the folder of the design that was not saved
    throw error;
  }
};

export const ownArtUrl = (key: string) => `/api/store/own-designs/${key}/artwork`;

/** The small copy of an own design, for whoever holds its key. */
export const ownPreview = async (m: PodModels, key: string) => {
  const design = OWN_KEY.test(key) ? await m.Design.findOne({ where: { ...live, slug: key, status: "custom" } }) : null;
  const asset = design && (await m.DesignAsset.findByPk(design.originalDesignAssetId));
  const file = asset && previewFile(asset.storageKey);
  need(file, "Picture not found", 404);
  return file as string;
};

/** Job: deletes own designs that were never ordered and are in nobody's cart, once they are KEEP_DAYS old. */
export const removeUnusedOwnDesigns = async (sequelize: Sequelize) => {
  const m = pod(sequelize);
  const old = await m.Design.findAll({ where: { status: "custom", isRemoved: false, createdAt: { [Op.lt]: new Date(Date.now() - KEEP_DAYS * 86400000) } }, include: [{ model: m.Listing, as: "listings", attributes: ["listingId"] }], limit: 500 });
  let removed = 0;
  for (const design of old as any[]) {
    const listingId = design.listings.map((l: any) => l.listingId);
    if (await m.OrderItem.count({ where: { listingId } }) || await m.CartItem.count({ where: { listingId } })) continue;
    await sequelize.transaction(async (transaction) => {
      await m.Listing.update({ isRemoved: true, enabled: false }, { where: { designId: design.designId }, transaction });
      await design.update({ isRemoved: true }, { transaction });
    });
    fs.rmSync(path.join(PRIVATE_DIR, String(design.designId)), { recursive: true, force: true });
    removed += 1;
  }
  return removed;
};
