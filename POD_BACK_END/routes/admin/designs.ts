// Admin → Catalog → Designs and the design studio (doc 02 D2/D3; doc 03 F-21, F-51..F-54, F-62..F-64; doc 04 §4.2, §4.3).
import type { NextFunction, Response } from "express";
import type { PodModels } from "../../models/pod";
import type { Sequelize, Transaction } from "sequelize";
import type { Req } from "../../types";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { handle, need, writeAudit, plain, getSettings } from "../../services/platform";
import { assertTransition } from "../../services/stateMachines";
import { resolvePrice, gstSplit } from "../../services/money";
import { imageInfo } from "../../utils/imageInfo";
import Anthropic from "@anthropic-ai/sdk";
import { suggestDesignDetails } from "../../services/aiSuggest";
import { templateInputs, renderCached } from "../../services/mockupRender";
import { ROOT } from "../../utils/paths";

const router = express.Router();
const ROUTE = "/catalog/designs";
// Originals are private: stored outside the public /files folder and served only to signed-in staff.
const PRIVATE_DIR = path.join(ROOT, "private", "designs");
const read = requireMenu(ROUTE, "read");
const write = requireMenu(ROUTE, "write");
router.use(authenticateToken());

// Content staff can edit designs but not set prices or publish unless the owner allows it (doc 05 §5.8).
const PUBLISHERS = new Set(["SUPER_ADMIN", "ADMIN", "STORE_OWNER", "OWNER"]);
const canPublish = async (req: Req) => {
  if (PUBLISHERS.has(req.user.roleCode)) return true;
  const settings = await getSettings(req.sequelize);
  return req.user.roleCode === "CONTENT" && settings.get("designs.contentCanPublish") === true;
};
const requirePublishRight = async (req: Req, res: Response, next: NextFunction) => {
  try {
    if (await canPublish(req)) return next();
    return res.status(403).json({ status: 403, message: "Only the owner can set prices or publish designs" });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
};

const slugify = (s: any) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);

const loadDesign = async (m: PodModels, id: number | string, transaction?: Transaction) => {
  const design = await m.Design.findOne({ where: { designId: id, isRemoved: false, status: { [Op.ne]: "custom" } }, transaction });
  need(design, "Design not found", 404);
  return design;
};

// Full studio view: assets, tags, collections, listings with resolved prices, margin hints and placements.
const studioView = async (req: Req, id: number) => {
  const m = pod(req.sequelize);
  const settings = await getSettings(req.sequelize);
  const design = await m.Design.findOne({
    where: { designId: id, isRemoved: false, status: { [Op.ne]: "custom" } },
    include: [
      { model: m.DesignAsset, as: "assets" },
      { model: m.Tag, as: "tags", through: { attributes: [] } },
      { model: m.Collection, as: "collections", through: { attributes: [] } },
      { model: m.DesignEvent, as: "events" },
      { model: m.Listing, as: "listings", where: { isRemoved: false }, required: false, include: [{ model: m.ListingPrice, as: "prices" }, { model: m.ListingColour, as: "colours" }, { model: m.Placement, as: "placements", where: { isCurrent: true }, required: false }, { model: m.ProductType, as: "productType" }] },
    ],
    order: [[{ model: m.DesignEvent, as: "events" }, "designEventId", "DESC"]],
  });
  need(design, "Design not found", 404);
  const data = plain(design);
  for (const listing of data.listings) {
    const styles = await m.ProductStyle.findAll({ where: { productTypeId: listing.productTypeId, isRemoved: false }, include: [{ model: m.PrintArea, as: "printAreas", where: { isRemoved: false }, required: false }], order: [["productStyleId", "ASC"]] });
    listing.styles = styles.map((style) => {
      const override = listing.prices.find((p: any) => p.productStyleId === style.productStyleId);
      const { price, mrp } = resolvePrice({ override, style, sku: {} });
      const tax = gstSplit(price, listing.productType.gstRateBp, true); // tax total is the same intra- or inter-state
      const margin = price - (tax.cgst + tax.sgst + tax.igst) - Number(style.productionCost) - Number(settings.get("pricing.avgShippingCost")) - Math.round((price * Number(settings.get("pricing.gatewayFeeBp"))) / 10000);
      return { productStyleId: style.productStyleId, name: style.name, price, mrp, overridden: Boolean(override), productionCost: Number(style.productionCost), marginHint: margin, views: style.printAreas.map((a: any) => ({ view: a.view, defaultBox: a.defaultBox })) };
    });
  }
  return data;
};

router.get("/", read, handle(async (req) => {
  const m = pod(req.sequelize);
  // Shoppers' own designs belong to their orders, not to the catalogue.
  const where: Record<string | symbol, any> = { isRemoved: false, status: req.query.status && req.query.status !== "custom" ? req.query.status : { [Op.ne]: "custom" } };
  if (req.query.search) where[Op.or] = [{ title: { [Op.like]: `%${req.query.search}%` } }, { slug: { [Op.like]: `%${req.query.search}%` } }];
  const include = [
    { model: m.Tag, as: "tags", through: { attributes: [] }, attributes: ["tagId", "name"], ...(req.query.tagId ? { where: { tagId: req.query.tagId } } : {}) },
    { model: m.Collection, as: "collections", through: { attributes: [] }, attributes: ["collectionId", "title"], ...(req.query.collectionId ? { where: { collectionId: req.query.collectionId } } : {}) },
    { model: m.Listing, as: "listings", where: { isRemoved: false }, required: false, attributes: ["listingId", "enabled", "productTypeId"] },
  ];
  const rows = await m.Design.findAll({ where, include, order: [["designId", "DESC"]], limit: Math.min(Number(req.query.limit) || 200, 500) });
  return { data: rows.map((d) => ({ ...plain(d), listingCount: d.listings.length, enabledListings: d.listings.filter((l: any) => l.enabled).length })) };
}));

router.post("/", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const title = String(req.body.title || "").trim();
  need(title && title.length <= 60, "Title is required (up to 60 characters)");
  const slug = slugify(req.body.slug || title);
  need(slug, "Could not make a slug from the title");
  need(!(await m.Design.findOne({ where: { slug } })), "Another design already uses this slug");
  const design = await req.sequelize.transaction(async (transaction) => {
    const d = await m.Design.create({ title, slug, story: req.body.story || null, status: "draft" }, { transaction });
    await m.DesignEvent.create({ designId: d.designId, fromStatus: null, toStatus: "draft", userId: req.user.userId }, { transaction });
    await writeAudit(req, "create", "Design", d.designId, null, plain(d), transaction);
    return d;
  });
  return { status: 201, message: "Draft created", data: design };
}));

router.get("/:id", read, handle(async (req) => ({ data: await studioView(req, req.params.id) })));

// Step 4 details: title, slug, story, SEO, tags (names or ids), collections.
router.put("/:id", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const b = req.body;
  await req.sequelize.transaction(async (transaction) => {
    const design = await loadDesign(m, req.params.id, transaction);
    const before = plain(design);
    const patch: Record<string, any> = {};
    if ("title" in b) { const t = String(b.title || "").trim(); need(t && t.length <= 60, "Title is required (up to 60 characters)"); patch.title = t; }
    if ("slug" in b) {
      const slug = slugify(b.slug);
      need(slug, "Slug is required");
      need(!(design.everPublished && slug !== design.slug), "The slug of a published design cannot change (it would break shared links)");
      need(!(await m.Design.findOne({ where: { slug, designId: { [Op.ne]: design.designId } }, transaction })), "Another design already uses this slug");
      patch.slug = slug;
    }
    if ("story" in b) { need(String(b.story || "").length <= 1000, "Story can be up to 1000 characters"); patch.story = b.story || null; }
    if ("seoTitle" in b) patch.seoTitle = b.seoTitle || null;
    if ("seoDescription" in b) patch.seoDescription = b.seoDescription || null;
    await design.update(patch, { transaction });
    if ("tags" in b) {
      const names = (Array.isArray(b.tags) ? b.tags : String(b.tags || "").split(",")).map((t: any) => String(t).trim()).filter(Boolean);
      need(names.length <= 25, "Up to 25 tags");
      const ids = [];
      for (const name of [...new Set(names.map((n: any) => n.toLowerCase()))]) {
        const slug = slugify(name);
        let [tag] = await m.Tag.findOrCreate({ where: { slug }, defaults: { slug, name }, transaction });
        if (tag.synonymOfTagId) tag = await m.Tag.findByPk(tag.synonymOfTagId, { transaction });
        ids.push(tag.tagId);
      }
      await m.DesignTag.destroy({ where: { designId: design.designId }, transaction });
      await m.DesignTag.bulkCreate([...new Set(ids)].map((tagId) => ({ designId: design.designId, tagId })), { transaction });
    }
    if ("collectionIds" in b) {
      const ids = (b.collectionIds || []).map(Number).filter(Boolean);
      await m.CollectionItem.destroy({ where: { designId: design.designId }, transaction });
      await m.CollectionItem.bulkCreate(ids.map((collectionId: any) => ({ collectionId, designId: design.designId })), { transaction });
    }
    await writeAudit(req, "update", "Design", design.designId, before, { ...plain(design), tags: b.tags, collectionIds: b.collectionIds }, transaction);
  });
  return { message: "Design saved", data: await studioView(req, req.params.id) };
}));

// Step 1 upload: raw image body (Content-Type application/octet-stream), ≤ 50 MB; < 800 px blocked, < 1600 px warned (F-51).
router.post("/:id/asset", write, express.raw({ type: () => true, limit: "50mb" }), handle(async (req) => {
  const m = pod(req.sequelize);
  const design = await loadDesign(m, req.params.id);
  const buf = req.body;
  need(Buffer.isBuffer(buf) && buf.length, "Send the image file as the request body");
  const info = imageInfo(buf);
  need(info, "Upload a PNG, JPG or WebP image");
  const shortSide = Math.min(info.width, info.height);
  need(shortSide >= 800, `Image is ${info.width}×${info.height}px; at least 800px on the short side is required`);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[info.mime];
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  const storageKey = `designs/${design.designId}/${sha256}.${ext}`;
  fs.mkdirSync(path.join(PRIVATE_DIR, String(design.designId)), { recursive: true });
  fs.writeFileSync(path.join(PRIVATE_DIR, String(design.designId), `${sha256}.${ext}`), buf);
  const asset = await req.sequelize.transaction(async (transaction) => {
    const a = await m.DesignAsset.create({ designId: design.designId, kind: "original", storageKey, mime: info.mime, widthPx: info.width, heightPx: info.height, hasAlpha: info.hasAlpha, bytes: buf.length, sha256 }, { transaction });
    await design.update({ originalDesignAssetId: a.designAssetId }, { transaction });
    await writeAudit(req, "upload", "Design", design.designId, null, { designAssetId: a.designAssetId, ...info, bytes: buf.length }, transaction);
    return a;
  });
  const warnings = [];
  if (shortSide < 1600) warnings.push("Under 1600px: this may print blurry on large products");
  if (!info.hasAlpha) warnings.push("No transparency: the background will print on garments");
  return { status: 201, message: "Artwork uploaded", data: asset, warnings };
}));

// Original file for the studio preview (signed-in staff with design access only).
router.get("/:id/asset", read, handle(async (req, res) => {
  const m = pod(req.sequelize);
  const design = await loadDesign(m, req.params.id);
  need(design.originalDesignAssetId, "No artwork uploaded yet", 404);
  const asset = await m.DesignAsset.findByPk(design.originalDesignAssetId);
  const file = path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1));
  need(fs.existsSync(file), "Artwork file is missing", 404);
  res.setHeader("Content-Type", asset.mime);
  res.setHeader("Cache-Control", "private, max-age=300");
  // Wait for the file to finish sending, or handle() would answer with JSON first.
  await new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

// Step 3 AI suggestions: SEO title, SEO description, tags and story from the artwork + title. Nothing is saved;
// the studio fills its form with the result for the user to review and save.
router.post("/:id/suggest-details", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const design = await m.Design.findOne({
    where: { designId: req.params.id, isRemoved: false, status: { [Op.ne]: "custom" } },
    include: [
      { model: m.Tag, as: "tags", attributes: ["name"], through: { attributes: [] } },
      { model: m.Listing, as: "listings", where: { isRemoved: false, enabled: true }, required: false, include: [{ model: m.ProductType, as: "productType", attributes: ["name"] }] },
    ],
  });
  need(design, "Design not found", 404);
  const asset = design.originalDesignAssetId ? await m.DesignAsset.findByPk(design.originalDesignAssetId) : null;
  const artworkPath = asset ? path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1)) : null;
  try {
    const data = await suggestDesignDetails({
      design: {
        title: req.body.title || design.title,
        story: req.body.story ?? design.story,
        tags: design.tags.map((t: any) => t.name),
        products: design.listings.map((l: any) => l.productType?.name).filter(Boolean),
      },
      artworkPath,
      artworkMime: asset?.mime,
    });
    return { message: "Suggestions ready", data };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      throw Object.assign(new Error("AI suggestions are not set up on the server: sign in with `ant auth login` or set ANTHROPIC_API_KEY, then restart the backend."), { status: 503 });
    }
    if (error instanceof Anthropic.RateLimitError) throw Object.assign(new Error("The AI is busy right now. Try again in a minute."), { status: 429 });
    if (error instanceof Anthropic.APIConnectionError) throw Object.assign(new Error("Could not reach the AI service. Check the server's internet connection."), { status: 503 });
    if (error instanceof Anthropic.APIError) throw Object.assign(new Error(`The AI service returned an error (${error.status}). Try again.`), { status: 502 });
    if (error instanceof SyntaxError) throw Object.assign(new Error("The AI reply could not be read. Try again."), { status: 502 });
    throw error;
  }
}));

// Step 2 products & colours: upsert listings; new listings get auto-placement from each print area's default box (F-52).
router.put("/:id/listings", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const list = Array.isArray(req.body.listings) ? req.body.listings : null;
  need(list, "listings must be a list");
  await req.sequelize.transaction(async (transaction) => {
    const design = await loadDesign(m, req.params.id, transaction);
    for (const item of list) {
      const type = await m.ProductType.findOne({ where: { productTypeId: item.productTypeId, isRemoved: false }, transaction });
      need(type, `Product type ${item.productTypeId} not found`);
      const styles = await m.ProductStyle.findAll({ where: { productTypeId: type.productTypeId, isRemoved: false, isActive: true }, include: [{ model: m.PrintArea, as: "printAreas", where: { isRemoved: false }, required: false }, { model: m.StyleColour, as: "colours", where: { isRemoved: false }, required: false }], transaction });
      need(styles.length, `${type.name} has no active styles yet`);
      // Sub types: the styles this listing is sold in (null = all).
      const styleIds = Array.isArray(item.productStyleIds) ? [...new Set(item.productStyleIds.map(Number))].filter((id) => styles.some((s) => s.productStyleId === id)) : null;
      need(!(item.enabled !== false && styleIds && styleIds.length === 0), `Pick at least one ${type.name} type`);
      const offered = styleIds?.length ? styles.filter((s) => styleIds.includes(s.productStyleId)) : styles;
      const defaultStyle = offered.find((s) => s.productStyleId === Number(item.defaultProductStyleId)) || offered[0];
      const colourIds = (item.styleColourIds || []).map(Number).filter((id: any) => styles.some((s) => s.colours.some((c: any) => c.styleColourId === id)));
      let listing = await m.Listing.findOne({ where: { designId: design.designId, productTypeId: type.productTypeId }, transaction });
      const values = { enabled: item.enabled !== false, defaultProductStyleId: defaultStyle.productStyleId, defaultStyleColourId: Number(item.defaultStyleColourId) || colourIds[0] || defaultStyle.colours[0]?.styleColourId || null, isRemoved: item.remove === true, ...(styleIds ? { productStyleIds: styleIds.length ? styleIds : null } : {}) };
      if (listing) await listing.update(values, { transaction });
      else listing = await m.Listing.create({ designId: design.designId, productTypeId: type.productTypeId, ...values }, { transaction });
      if (item.styleColourIds) {
        await m.ListingColour.destroy({ where: { listingId: listing.listingId }, transaction });
        await m.ListingColour.bulkCreate(colourIds.map((styleColourId: any) => ({ listingId: listing.listingId, styleColourId })), { transaction });
      }
      for (const style of styles) {
        for (const area of style.printAreas) {
          const has = await m.Placement.findOne({ where: { listingId: listing.listingId, productStyleId: style.productStyleId, view: area.view, isCurrent: true }, transaction });
          if (has || area.view !== "front" && area.view !== "wrap") continue; // auto-place the main view; back is opt-in
          await m.Placement.create({ listingId: listing.listingId, productStyleId: style.productStyleId, view: area.view, version: 1, x: 0.5, y: 0.5, scale: 1, rotation: 0, isCurrent: true, createdBy: req.user.userId }, { transaction });
        }
      }
    }
    await writeAudit(req, "set_listings", "Design", design.designId, null, { listings: list }, transaction);
  });
  return { message: "Products saved", data: await studioView(req, req.params.id) };
}));

// Step 3 placement: x, y = centre of the art inside the print area (0–1), scale = art width / print-area width.
// A changed placement becomes a new version; orders keep the version they were made with (doc 04 §4.3).
const savePlacements = async (req: Req, m: PodModels, listing: any, placements: any, transaction: Transaction) => {
  let changed = 0;
  for (const p of placements) {
    need(["front", "back", "wrap"].includes(p.view), "View must be front, back or wrap");
    const values: Record<string, number> = { x: Number(p.x), y: Number(p.y), scale: Number(p.scale), rotation: Number(p.rotation || 0) };
    need(values.x >= -0.5 && values.x <= 1.5 && values.y >= -0.5 && values.y <= 1.5 && values.scale > 0.01 && values.scale <= 3, "Placement values are out of range");
    need(await m.ProductStyle.findOne({ where: { productStyleId: p.productStyleId, productTypeId: listing.productTypeId }, transaction }), "Style does not belong to this product");
    const where: Record<string | symbol, any> = { listingId: listing.listingId, productStyleId: p.productStyleId, view: p.view };
    if (p.remove) { await m.Placement.update({ isCurrent: false }, { where, transaction }); changed += 1; continue; }
    const current = await m.Placement.findOne({ where: { ...where, isCurrent: true }, transaction });
    const same = current && ["x", "y", "scale", "rotation"].every((k) => Math.abs(Number(current[k]) - values[k]) < 1e-5);
    if (same) continue;
    const last = await m.Placement.max<number, any>("version", { where, transaction });
    await m.Placement.update({ isCurrent: false }, { where, transaction });
    await m.Placement.create({ ...where, ...values, version: (last || 0) + 1, isCurrent: true, createdBy: req.user.userId }, { transaction });
    changed += 1;
  }
  return changed;
};

router.put("/listings/:listingId/placements", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const placements = Array.isArray(req.body.placements) ? req.body.placements : null;
  need(placements, "placements must be a list");
  const listing = await m.Listing.findOne({ where: { listingId: req.params.listingId, isRemoved: false } });
  need(listing, "Listing not found", 404);
  const changed = await req.sequelize.transaction(async (transaction) => {
    const n = await savePlacements(req, m, listing, placements, transaction);
    await writeAudit(req, "set_placements", "Listing", listing.listingId, null, { placements }, transaction);
    return n;
  });
  return { message: changed ? `${changed} placement(s) saved` : "No changes", data: await studioView(req, listing.designId) };
}));

// Copy one listing's front placement to other listings of the same design ("copy to similar products").
router.post("/listings/:listingId/placements/copy", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const source = await m.Listing.findOne({ where: { listingId: req.params.listingId, isRemoved: false } });
  need(source, "Listing not found", 404);
  const from = await m.Placement.findOne({ where: { listingId: source.listingId, productStyleId: source.defaultProductStyleId, isCurrent: true, view: req.body.view || "front" } });
  need(from, "The source listing has no placement for that view");
  const targets = await m.Listing.findAll({ where: { listingId: (req.body.toListingIds || []).map(Number), designId: source.designId, isRemoved: false } });
  await req.sequelize.transaction(async (transaction) => {
    for (const target of targets) {
      const styles = await m.ProductStyle.findAll({ where: { productTypeId: target.productTypeId, isRemoved: false }, include: [{ model: m.PrintArea, as: "printAreas", where: { view: from.view, isRemoved: false } }], transaction });
      await savePlacements(req, m, target, styles.map((s) => ({ productStyleId: s.productStyleId, view: from.view, x: from.x, y: from.y, scale: from.scale, rotation: from.rotation })), transaction);
    }
    await writeAudit(req, "copy_placement", "Listing", source.listingId, null, { to: targets.map((t) => t.listingId) }, transaction);
  });
  return { message: `Placement copied to ${targets.length} product(s)`, data: await studioView(req, source.designId) };
}));

// Step 4 pricing: per listing per style; null price removes the override (style default applies). F-62 validation.
router.put("/listings/:listingId/prices", write, requirePublishRight, handle(async (req) => {
  const m = pod(req.sequelize);
  const settings = await getSettings(req.sequelize);
  const listing = await m.Listing.findOne({ where: { listingId: req.params.listingId, isRemoved: false } });
  need(listing, "Listing not found", 404);
  const prices = Array.isArray(req.body.prices) ? req.body.prices : null;
  need(prices, "prices must be a list");
  await req.sequelize.transaction(async (transaction) => {
    for (const p of prices) {
      const style = await m.ProductStyle.findOne({ where: { productStyleId: p.productStyleId, productTypeId: listing.productTypeId }, transaction });
      need(style, "Style does not belong to this product");
      const where: Record<string | symbol, any> = { listingId: listing.listingId, productStyleId: style.productStyleId };
      if (p.price == null || p.price === "") { await m.ListingPrice.destroy({ where, transaction }); continue; }
      const price = Number(p.price);
      const mrp = Number(p.mrp ?? p.price);
      need(Number.isInteger(price) && Number.isInteger(mrp) && price > 0, "Prices must be whole paise above zero");
      need(price <= mrp, `${style.name}: price cannot be more than MRP`);
      need(price >= Number(style.productionCost) + Number(settings.get("pricing.marginFloor")), `${style.name}: price is below production cost + floor`);
      const existing = await m.ListingPrice.findOne({ where, transaction });
      if (existing) await existing.update({ price, mrp }, { transaction });
      else await m.ListingPrice.create({ ...where, price, mrp }, { transaction });
    }
    await writeAudit(req, "set_prices", "Listing", listing.listingId, null, { prices }, transaction);
  });
  return { message: "Prices saved", data: await studioView(req, listing.designId) };
}));

// Publish rule (doc 10 §10.5): artwork, 3–25 tags, ≥ 1 enabled listing with a current placement for every
// view of its default style that has a print area.
const publishProblems = async (m: PodModels, design: any, transaction?: Transaction) => {
  const problems = [];
  if (!design.originalDesignAssetId) problems.push("Upload the artwork");
  const tagCount = await m.DesignTag.count({ where: { designId: design.designId }, transaction });
  if (tagCount < 3 || tagCount > 25) problems.push("Add 3 to 25 tags");
  const listings = await m.Listing.findAll({ where: { designId: design.designId, enabled: true, isRemoved: false }, transaction });
  let ready = 0;
  for (const l of listings) {
    const areas = await m.PrintArea.findAll({ where: { productStyleId: l.defaultProductStyleId, isRemoved: false }, transaction });
    const placed = await m.Placement.findAll({ where: { listingId: l.listingId, productStyleId: l.defaultProductStyleId, isCurrent: true }, transaction });
    if (placed.length && placed.every((p: any) => areas.some((a: any) => a.view === p.view))) ready += 1;
  }
  if (!ready) problems.push("Enable at least one product with its art placed");
  return problems;
};

// Render warm-up: queue the default colour × all views at every size (F-21). The render worker is pending (needs base photos, Q24).
const queueWarmup = async (m: PodModels, design: any, transaction: Transaction) => {
  const listings = await m.Listing.findAll({ where: { designId: design.designId, enabled: true, isRemoved: false }, include: [{ model: m.Placement, as: "placements", where: { isCurrent: true }, required: false }], transaction });
  let queued = 0;
  for (const l of listings) {
    for (const p of l.placements.filter((x: any) => x.productStyleId === l.defaultProductStyleId)) {
      for (const sizePx of [400, 800, 1600]) {
        for (const format of ["webp", "avif"]) {
          const inputHash = crypto.createHash("sha256").update([design.originalDesignAssetId, p.placementId, l.defaultStyleColourId, p.view, sizePx, format].join("|")).digest("hex");
          const [, made] = await m.Render.findOrCreate({ where: { inputHash }, defaults: { listingId: l.listingId, productStyleId: p.productStyleId, styleColourId: l.defaultStyleColourId || 0, view: p.view, sizePx, format, status: "queued", isDefaultColour: true }, transaction });
          if (made) queued += 1;
        }
      }
    }
  }
  return queued;
};

// req: null for the scheduled job, which has no signed-in user and writes no admin audit entry.
const transitionDesign = async (req: Req | null, m: PodModels, design: any, to: string, transaction: Transaction) => {
  assertTransition("design", design.status, to);
  const before = plain(design);
  const now = new Date();
  await design.update({ status: to, ...(to === "published" ? { publishedAt: now, everPublished: true, publishAt: null } : { unpublishedAt: now }) }, { transaction });
  await m.DesignEvent.create({ designId: design.designId, fromStatus: before.status, toStatus: to, userId: req?.user?.userId || null }, { transaction });
  if (req?.user) await writeAudit(req, to === "published" ? "publish" : "unpublish", "Design", design.designId, { status: before.status }, { status: to }, transaction);
};

router.post("/:id/publish", write, requirePublishRight, handle(async (req) => {
  const m = pod(req.sequelize);
  const queued = await req.sequelize.transaction(async (transaction) => {
    const design = await loadDesign(m, req.params.id, transaction);
    const problems = await publishProblems(m, design, transaction);
    need(!problems.length, `Cannot publish yet: ${problems.join("; ")}`);
    await transitionDesign(req, m, design, "published", transaction);
    return queueWarmup(m, design, transaction);
  });
  return { message: `Published. ${queued} mockup render(s) queued.`, data: await studioView(req, req.params.id) };
}));

router.post("/:id/unpublish", write, requirePublishRight, handle(async (req) => {
  const m = pod(req.sequelize);
  await req.sequelize.transaction(async (transaction) => transitionDesign(req, m, await loadDesign(m, req.params.id, transaction), "unpublished", transaction));
  return { message: "Unpublished. It is hidden from the store; existing orders are not affected.", data: await studioView(req, req.params.id) };
}));

router.post("/:id/schedule", write, requirePublishRight, handle(async (req) => {
  const m = pod(req.sequelize);
  const design = await loadDesign(m, req.params.id);
  need(design.status !== "published", "This design is already published");
  const at = req.body.publishAt ? new Date(req.body.publishAt) : null;
  if (at) {
    need(!Number.isNaN(+at) && +at > Date.now(), "Pick a future date and time");
    const problems = await publishProblems(m, design);
    need(!problems.length, `Cannot schedule yet: ${problems.join("; ")}`);
  }
  await design.update({ publishAt: at });
  await writeAudit(req, at ? "schedule_publish" : "cancel_schedule", "Design", design.designId, null, { publishAt: at });
  return { message: at ? `Will publish at ${at.toISOString()}` : "Schedule cleared", data: await studioView(req, design.designId) };
}));

// Duplicate: copies details, tags, collections, listings, prices, colours and current placements as a new draft (F-64).
router.post("/:id/duplicate", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const copy = await req.sequelize.transaction(async (transaction) => {
    const src = await m.Design.findOne({ where: { designId: req.params.id, isRemoved: false, status: { [Op.ne]: "custom" } }, include: [{ model: m.Listing, as: "listings", where: { isRemoved: false }, required: false, include: [{ model: m.ListingPrice, as: "prices" }, { model: m.ListingColour, as: "colours" }, { model: m.Placement, as: "placements", where: { isCurrent: true }, required: false }] }], transaction });
    need(src, "Design not found", 404);
    let slug = `${src.slug}-copy`;
    for (let n = 2; await m.Design.findOne({ where: { slug }, transaction }); n += 1) slug = `${src.slug}-copy-${n}`;
    const d = await m.Design.create({ title: `${src.title}`.slice(0, 53) + " (copy)", slug, story: src.story, status: "draft", originalDesignAssetId: src.originalDesignAssetId, seoTitle: src.seoTitle, seoDescription: src.seoDescription }, { transaction });
    await m.DesignEvent.create({ designId: d.designId, toStatus: "draft", userId: req.user.userId }, { transaction });
    const tags = await m.DesignTag.findAll({ where: { designId: src.designId }, raw: true, transaction });
    await m.DesignTag.bulkCreate(tags.map((t) => ({ designId: d.designId, tagId: t.tagId })), { transaction });
    const cols = await m.CollectionItem.findAll({ where: { designId: src.designId }, raw: true, transaction });
    await m.CollectionItem.bulkCreate(cols.map((c) => ({ collectionId: c.collectionId, designId: d.designId, sort: c.sort })), { transaction });
    for (const l of src.listings) {
      const nl = await m.Listing.create({ designId: d.designId, productTypeId: l.productTypeId, enabled: l.enabled, defaultProductStyleId: l.defaultProductStyleId, defaultStyleColourId: l.defaultStyleColourId, productStyleIds: l.productStyleIds }, { transaction });
      await m.ListingPrice.bulkCreate(l.prices.map((p: any) => ({ listingId: nl.listingId, productStyleId: p.productStyleId, price: p.price, mrp: p.mrp })), { transaction });
      await m.ListingColour.bulkCreate(l.colours.map((c: any) => ({ listingId: nl.listingId, styleColourId: c.styleColourId })), { transaction });
      await m.Placement.bulkCreate(l.placements.map((p: any) => ({ listingId: nl.listingId, productStyleId: p.productStyleId, view: p.view, version: 1, x: p.x, y: p.y, scale: p.scale, rotation: p.rotation, isCurrent: true, createdBy: req.user.userId })), { transaction });
    }
    await writeAudit(req, "duplicate", "Design", d.designId, null, { from: src.designId }, transaction);
    return d;
  });
  return { status: 201, message: "Design duplicated as a draft", data: copy };
}));

// Bulk: publish | unpublish | price_pct (value = percent, e.g. 10 or -10) | add_collection (value = collection id). F-64.
router.post("/bulk", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const ids = (req.body.ids || []).map(Number).filter(Boolean);
  need(ids.length, "Choose at least one design");
  const { action, value } = req.body;
  if (["publish", "unpublish", "price_pct"].includes(action)) need(await canPublish(req), "Only the owner can set prices or publish designs", 403);
  const results: { done: number; skipped: { designId: number; reason: string }[] } = { done: 0, skipped: [] };
  for (const id of ids) {
    try {
      await req.sequelize.transaction(async (transaction) => {
        const design = await loadDesign(m, id, transaction);
        if (action === "publish") {
          const problems = await publishProblems(m, design, transaction);
          need(!problems.length, problems.join("; "));
          await transitionDesign(req, m, design, "published", transaction);
          await queueWarmup(m, design, transaction);
        } else if (action === "unpublish") {
          await transitionDesign(req, m, design, "unpublished", transaction);
        } else if (action === "price_pct") {
          const pct = Number(value);
          need(Number.isFinite(pct) && pct > -90 && pct < 500, "Percent must be between -90 and 500");
          const listings = await m.Listing.findAll({ where: { designId: id, isRemoved: false }, transaction });
          for (const l of listings) {
            const styles = await m.ProductStyle.findAll({ where: { productTypeId: l.productTypeId, isRemoved: false }, transaction });
            for (const s of styles) {
              const current = await m.ListingPrice.findOne({ where: { listingId: l.listingId, productStyleId: s.productStyleId }, transaction });
              const base = current ? Number(current.price) : Number(s.defaultPrice);
              const mrp = current ? Number(current.mrp) : Number(s.defaultMrp);
              const price = Math.min(mrp, Math.round((base * (100 + pct)) / 100 / 100) * 100); // round to whole rupees, cap at MRP
              need(price >= Number(s.productionCost), `${design.title}: new price is below production cost`);
              if (current) await current.update({ price }, { transaction });
              else await m.ListingPrice.create({ listingId: l.listingId, productStyleId: s.productStyleId, price, mrp }, { transaction });
            }
          }
          await writeAudit(req, "bulk_price", "Design", id, null, { pct }, transaction);
        } else if (action === "add_collection") {
          need(await m.Collection.findByPk(value, { transaction }), "Collection not found");
          await m.CollectionItem.findOrCreate({ where: { collectionId: value, designId: id }, transaction });
          await writeAudit(req, "add_collection", "Design", id, null, { collectionId: value }, transaction);
        } else {
          throw Object.assign(new Error("Unknown bulk action"), { status: 400 });
        }
      });
      results.done += 1;
    } catch (error) {
      results.skipped.push({ designId: id, reason: error.message });
    }
  }
  return { message: `${results.done} design(s) updated${results.skipped.length ? `, ${results.skipped.length} skipped` : ""}`, data: results };
}));

// Server realistic preview (F-21/F-22): renders the design onto the current mockup template for the
// style × colour × view (listing defaults when not given). POST returns the image URL; GET serves the JPEG.
const findTemplate = async (m: PodModels, req: Req, q: any) => {
  const listing = await m.Listing.findOne({ where: { listingId: q.listingId, designId: req.params.id } });
  need(listing, "Listing not found", 404);
  return m.MockupTemplate.findOne({ where: { productStyleId: q.productStyleId || listing.defaultProductStyleId, styleColourId: q.styleColourId || listing.defaultStyleColourId || 0, view: q.view || "front", isCurrent: true } });
};
router.post("/:id/preview-render", read, handle(async (req) => {
  const m = pod(req.sequelize);
  const template = await findTemplate(m, req, req.body);
  need(template, "Realistic preview needs a mockup template for this colour and view", 404);
  const q = new URLSearchParams({ listingId: req.body.listingId, productStyleId: template.productStyleId, styleColourId: template.styleColourId, view: template.view, v: template.mockupTemplateId });
  return { message: "Preview ready", data: { template, url: `/api/admin/designs/${req.params.id}/preview-render?${q}` } };
}));
router.get("/:id/preview-render", read, handle(async (req, res) => {
  const m = pod(req.sequelize);
  const row = await findTemplate(m, req, req.query);
  need(row, "No mockup template for this colour and view", 404);
  const design = await loadDesign(m, req.params.id);
  need(design.originalDesignAssetId, "No artwork uploaded yet", 404);
  const asset = await m.DesignAsset.findByPk(design.originalDesignAssetId);
  const artFile = path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1));
  need(fs.existsSync(artFile), "Artwork file is missing", 404);
  const { template, box } = await templateInputs(m, row);
  const file = await renderCached({ template, box, artFile, artId: asset.designAssetId });
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "private, max-age=300");
  await new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

router.delete("/:id", write, handle(async (req) => {
  const m = pod(req.sequelize);
  const design = await loadDesign(m, req.params.id);
  need(design.status === "draft" && !design.everPublished, "Only drafts that were never published can be deleted; unpublish instead", 409);
  await design.update({ isRemoved: true });
  await writeAudit(req, "remove", "Design", design.designId, plain(design), null);
  return { message: "Draft deleted" };
}));

// Scheduled publish job (cronJobs): publishes drafts/unpublished designs whose publishAt has passed.
const runScheduledPublish = async (sequelize: Sequelize) => {
  const m = pod(sequelize);
  const due = await m.Design.findAll({ where: { isRemoved: false, status: { [Op.in]: ["draft", "unpublished"] }, publishAt: { [Op.lte]: new Date() } } });
  let published = 0;
  for (const design of due) {
    try {
      await sequelize.transaction(async (transaction: Transaction) => {
        const problems = await publishProblems(m, design, transaction);
        if (problems.length) { await design.update({ publishAt: null }, { transaction }); return; }
        await transitionDesign(null, m, design, "published", transaction);
        await queueWarmup(m, design, transaction);
        published += 1;
      });
    } catch (error) {
      console.error(`scheduled-publish ${design.designId}:`, error.message);
    }
  }
  return published;
};

export default router;
export { runScheduledPublish };
