// Public storefront API (no login). Read-only, and only what a shopper may see:
// enabled listings of published designs. Never returns costs, partners or staff fields.
const fs = require("fs");
const path = require("path");
const express = require("express");
const { Op } = require("sequelize");
const { pod } = require("../models/pod");
const { handle, need } = require("../services/platform");
const { resolvePrice } = require("../services/money");
const { sendProductImage } = require("../utils/productImages");
const { templateInputs, renderCached } = require("../services/mockupRender");
const { sendMedia, mediaUrl } = require("../utils/mediaFiles");

const router = express.Router();
const PRIVATE_DIR = path.join(__dirname, "..", "private", "designs");

const live = { isRemoved: false, isActive: true };
const publishedDesign = (m) => ({
  model: m.Design,
  as: "design",
  required: true,
  where: { ...live, status: "published" },
  attributes: ["id", "slug", "title", "story", "originalAssetId", "seoTitle", "seoDescription"],
});
const artworkUrl = (design) => (design.originalAssetId ? `/api/store/designs/${design.id}/artwork?v=${design.originalAssetId}` : null);

// Only the sub types (styles) the listing is sold in; null/empty = all.
const offeredStyles = (listing, styles) => {
  const ids = Array.isArray(listing.styleIds) ? listing.styleIds.map(Number) : typeof listing.styleIds === "string" ? JSON.parse(listing.styleIds || "null") : null;
  return ids?.length ? styles.filter((s) => ids.includes(s.id)) : styles;
};

// Blank photo + print box of the listing's default style (default colour's photo first), for the design-on-product preview.
const parseBox = (b) => (typeof b === "string" ? JSON.parse(b) : b) || null;
const mockupOf = (listing, styles) => {
  const style = styles.find((s) => s.id === listing.defaultStyleId) || styles[0];
  if (!style) return { baseImage: null, printBox: null };
  const colour = (style.colours || []).find((c) => c.id === listing.defaultColourId && c.imageKey) || (style.colours || []).find((c) => c.imageKey);
  const key = colour?.imageKey || style.imageKey;
  const area = (style.printAreas || []).find((a) => a.view === "front") || (style.printAreas || []).find((a) => a.view === "wrap");
  const v = key ? encodeURIComponent(key.split("/").pop().slice(0, 12)) : "";
  return {
    baseImage: key ? `/api/store/styles/${style.id}/image?${colour?.imageKey ? `colour=${colour.id}&` : ""}v=${v}` : null,
    printBox: area ? parseBox(area.defaultBox) : null,
  };
};

// Current mockup templates of these styles, keyed "styleId:colourId" (front view first, else wrap).
const templatesFor = async (m, styleIds) => {
  if (!styleIds.length) return new Map();
  const rows = await m.MockupTemplate.findAll({ where: { styleId: styleIds, view: ["front", "wrap"], isCurrent: true }, attributes: ["id", "styleId", "colourId", "view"] });
  const map = new Map();
  for (const t of rows) { const k = `${t.styleId}:${t.colourId}`; if (!map.has(k) || t.view === "front") map.set(k, t); }
  return map;
};
// Realistic render URL for a listing in a style × colour, or null without a template.
const mockupUrl = (listing, templates, styleId, colourId) => {
  const t = templates.get(`${styleId}:${colourId}`);
  return t && listing.design.originalAssetId ? `/api/store/products/${listing.id}/mockup?style=${styleId}&colour=${colourId}&v=${t.id}-${listing.design.originalAssetId}` : null;
};

// Lowest price across the listing's styles (with its own override where set).
const fromPrice = (listing, styles) => {
  let best = null;
  for (const style of styles) {
    const override = listing.prices?.find((p) => p.styleId === style.id);
    const p = resolvePrice({ override, style });
    if (!best || p.price < best.price) best = p;
  }
  return best;
};

// GET /store/products?category=clothing&q=lotus
router.get("/products", handle(async (req) => {
  const m = pod(req.sequelize);
  const typeWhere = { ...live };
  if (req.query.category) typeWhere.category = String(req.query.category);
  const designInclude = publishedDesign(m);
  if (req.query.q) designInclude.where.title = { [Op.like]: `%${String(req.query.q).slice(0, 60)}%` };

  const listings = await m.Listing.findAll({
    where: { ...live, enabled: true },
    include: [
      designInclude,
      {
        model: m.ProductType, as: "productType", required: true, where: typeWhere, attributes: ["id", "name", "slug", "category"],
        include: [{
          model: m.ProductStyle, as: "styles", where: live, required: false, attributes: ["id", "defaultPrice", "defaultMrp", "imageKey"],
          include: [
            { model: m.PrintArea, as: "printAreas", where: live, required: false, attributes: ["view", "defaultBox"] },
            { model: m.StyleColour, as: "colours", where: live, required: false, attributes: ["id", "imageKey"] },
          ],
        }],
      },
      { model: m.ListingPrice, as: "prices" },
    ],
    order: [["popularityScore", "DESC"], ["id", "DESC"]],
    limit: 200,
  });

  const templates = await templatesFor(m, [...new Set(listings.flatMap((l) => (l.productType.styles || []).map((st) => st.id)))]);
  return {
    data: listings.map((l) => {
      const offered = offeredStyles(l, l.productType.styles || []);
      const style = offered.find((st) => st.id === l.defaultStyleId) || offered[0];
      const colourId = l.defaultColourId || (style?.colours || [])[0]?.id;
      return {
        id: l.id,
        title: l.design.title,
        productType: { name: l.productType.name, slug: l.productType.slug, category: l.productType.category },
        image: artworkUrl(l.design),
        ...mockupOf(l, offered),
        mockupImage: style ? mockupUrl(l, templates, style.id, colourId) : null,
        ...fromPrice(l, offered),
      };
    }),
  };
}));

// GET /store/products/:id: everything the product page needs to pick style, colour and size.
router.get("/products/:id", handle(async (req) => {
  const m = pod(req.sequelize);
  const listing = await m.Listing.findOne({
    where: { ...live, enabled: true, id: req.params.id },
    include: [
      publishedDesign(m),
      { model: m.ProductType, as: "productType", required: true, where: live, attributes: ["id", "name", "slug", "category"] },
      { model: m.ListingPrice, as: "prices" },
      { model: m.ListingColour, as: "colours" },
    ],
  });
  need(listing, "Product not found", 404);

  const allowedColours = new Set((listing.colours || []).map((c) => c.colourId));
  const styles = await m.ProductStyle.findAll({
    where: { ...live, productTypeId: listing.productTypeId },
    attributes: ["id", "name", "slug", "defaultPrice", "defaultMrp", "sizeChart", "imageKey"],
    include: [
      { model: m.StyleColour, as: "colours", where: live, required: false, attributes: ["id", "name", "hex", "sort", "imageKey"] },
      { model: m.PrintArea, as: "printAreas", where: live, required: false, attributes: ["view", "defaultBox"] },
      { model: m.Sku, as: "skus", where: live, required: false, attributes: ["id", "colourId", "size", "sizeSurcharge", "stockStatus", "restockEta"] },
    ],
    order: [["id", "ASC"]],
  });

  const templates = await templatesFor(m, styles.map((st) => st.id));
  const outStyles = offeredStyles(listing, styles)
    .map((style) => {
      const override = listing.prices?.find((p) => p.styleId === style.id);
      const styleImage = style.imageKey ? `/api/store/styles/${style.id}/image?v=${encodeURIComponent(style.imageKey.split("/").pop().slice(0, 12))}` : null;
      const area = (style.printAreas || []).find((a) => a.view === "front") || (style.printAreas || []).find((a) => a.view === "wrap");
      const colours = (style.colours || [])
        .filter((c) => allowedColours.size === 0 || allowedColours.has(c.id))
        .sort((a, b) => (a.sort || 0) - (b.sort || 0))
        .map((c) => ({ id: c.id, name: c.name, hex: c.hex, image: c.imageKey ? `/api/store/styles/${style.id}/image?colour=${c.id}&v=${encodeURIComponent(c.imageKey.split("/").pop().slice(0, 12))}` : styleImage, mockup: mockupUrl(listing, templates, style.id, c.id) }));
      const colourIds = new Set(colours.map((c) => c.id));
      const skus = (style.skus || [])
        .filter((s) => colourIds.has(s.colourId))
        .map((s) => ({ id: s.id, colourId: s.colourId, size: s.size, stockStatus: s.stockStatus, restockEta: s.restockEta, ...resolvePrice({ override, style, sku: s }) }));
      const box = area && (typeof area.defaultBox === "string" ? JSON.parse(area.defaultBox) : area.defaultBox);
      return { id: style.id, name: style.name, sizeChart: style.sizeChart, image: styleImage, printBox: box || null, colours, skus, ...resolvePrice({ override, style }) };
    })
    .filter((s) => s.skus.length > 0);

  return {
    data: {
      id: listing.id,
      title: listing.design.title,
      story: listing.design.story,
      seoTitle: listing.design.seoTitle,
      seoDescription: listing.design.seoDescription,
      productType: { name: listing.productType.name, slug: listing.productType.slug, category: listing.productType.category },
      image: artworkUrl(listing.design),
      defaultStyleId: listing.defaultStyleId,
      defaultColourId: listing.defaultColourId,
      styles: outStyles,
    },
  };
}));

// GET /store/products/:id/mockup?style=ID&colour=ID: the design rendered on the product photo (cached).
router.get("/products/:id/mockup", handle(async (req, res) => {
  const m = pod(req.sequelize);
  const listing = await m.Listing.findOne({ where: { ...live, enabled: true, id: req.params.id }, include: [publishedDesign(m)] });
  need(listing && listing.design.originalAssetId, "Mockup not found", 404);
  const row = await m.MockupTemplate.findOne({ where: { styleId: req.query.style, colourId: req.query.colour, view: ["front", "wrap"], isCurrent: true }, order: [["view", "ASC"]] });
  need(row, "Mockup not found", 404);
  const style = await m.ProductStyle.findOne({ where: { ...live, id: row.styleId, productTypeId: listing.productTypeId } });
  need(style, "Mockup not found", 404);
  const asset = await m.DesignAsset.findByPk(listing.design.originalAssetId);
  const artFile = path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1));
  need(artFile.startsWith(PRIVATE_DIR) && fs.existsSync(artFile), "Mockup not found", 404);
  const { template, box } = await templateInputs(m, row);
  const file = await renderCached({ template, box, artFile, artId: asset.id });
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=3600");
  await new Promise((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

// GET /store/banners?placement=home_hero: active banners inside their start/end dates, in sort order.
router.get("/banners", handle(async (req) => {
  const now = new Date();
  const rows = await pod(req.sequelize).Banner.findAll({
    where: {
      ...live,
      placement: req.query.placement === "category" ? "category" : "home_hero",
      [Op.and]: [
        { [Op.or]: [{ startsAt: null }, { startsAt: { [Op.lte]: now } }] },
        { [Op.or]: [{ endsAt: null }, { endsAt: { [Op.gt]: now } }] },
      ],
    },
    order: [["sort", "ASC"], ["id", "DESC"]],
    limit: 10,
  });
  return {
    data: rows
      .map((b) => ({ id: b.id, title: b.title, link: b.linkUrl || null, desktop: mediaUrl(b.desktopImageKey), mobile: mediaUrl(b.mobileImageKey) || mediaUrl(b.desktopImageKey) }))
      .filter((b) => b.desktop || b.mobile),
  };
}));

// GET /store/media/:file: banner and collection images.
router.get("/media/:file", handle(async (req, res) => sendMedia(res, req.params.file)));

// GET /store/styles/:id/image?colour=ID: blank product photo (colour photo, else the style's main photo).
router.get("/styles/:id/image", handle(async (req, res) => {
  const m = pod(req.sequelize);
  const style = await m.ProductStyle.findOne({ where: { ...live, id: req.params.id }, attributes: ["id", "imageKey"] });
  need(style, "Image not found", 404);
  let key = style.imageKey;
  if (req.query.colour) {
    const colour = await m.StyleColour.findOne({ where: { ...live, id: req.query.colour, styleId: style.id }, attributes: ["imageKey"] });
    key = colour?.imageKey || key;
  }
  need(key, "Image not found", 404);
  await sendProductImage(res, key, "public, max-age=3600");
}));

// GET /store/designs/:id/artwork: artwork of published designs only.
router.get("/designs/:id/artwork", handle(async (req, res) => {
  const m = pod(req.sequelize);
  const design = await m.Design.findOne({ where: { ...live, id: req.params.id, status: "published" } });
  need(design && design.originalAssetId, "Artwork not found", 404);
  const asset = await m.DesignAsset.findByPk(design.originalAssetId);
  need(asset, "Artwork not found", 404);
  const file = path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1));
  need(file.startsWith(PRIVATE_DIR) && fs.existsSync(file), "Artwork not found", 404);
  res.setHeader("Content-Type", asset.mime);
  res.setHeader("Cache-Control", "public, max-age=3600");
  // Wait for the file to finish sending, or handle() would answer with JSON first.
  await new Promise((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

module.exports = router;
