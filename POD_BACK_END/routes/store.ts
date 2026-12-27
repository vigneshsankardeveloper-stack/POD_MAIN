// Public storefront API (no login). Read-only, and only what a shopper may see:
// enabled listings of published designs. Never returns costs, partners or staff fields.
import type { PodModels } from "../models/pod";
import fs from "fs";
import path from "path";
import express from "express";
import { Op } from "sequelize";
import { pod } from "../models/pod";
import { handle, need } from "../services/platform";
import { resolvePrice } from "../services/money";
import { sendProductImage } from "../utils/productImages";
import { templateInputs, renderCached } from "../services/mockupRender";
import { sendMedia, mediaUrl } from "../utils/mediaFiles";
import { ROOT } from "../utils/paths";
import { ownArtUrl, printSize } from "../services/artwork";
import { runningNow } from "./store-content";

const router = express.Router();
const PRIVATE_DIR = path.join(ROOT, "private", "designs");

const live = { isRemoved: false, isActive: true };
const publishedDesign = (m: PodModels, status: string | string[] = "published") => ({
  model: m.Design,
  as: "design",
  required: true,
  where: { ...live, status } as Record<string | symbol, any>,
  attributes: ["designId", "slug", "status", "title", "story", "originalDesignAssetId", "seoTitle", "seoDescription"],
  include: [{ model: m.Tag, as: "tags", where: live, required: false, attributes: ["slug", "name"], through: { attributes: [] } }],
});
const tagsOf = (design: any) => (design.tags || []).map((t: any) => ({ slug: t.slug, name: t.name }));
// Own designs have no public address: theirs holds the secret key, so it is only sent to the shopper and to staff.
export const artworkUrl = (design: any) => (design.status === "custom" ? ownArtUrl(design.slug) : design.originalDesignAssetId ? `/api/store/designs/${design.designId}/artwork?v=${design.originalDesignAssetId}` : null);

// Only the sub types (styles) the listing is sold in; null/empty = all.
const offeredStyles = (listing: any, styles: any) => {
  const ids = Array.isArray(listing.productStyleIds) ? listing.productStyleIds.map(Number) : typeof listing.productStyleIds === "string" ? JSON.parse(listing.productStyleIds || "null") : null;
  return ids?.length ? styles.filter((s: any) => ids.includes(s.productStyleId)) : styles;
};

// Blank photo + print box of the listing's default style (default colour's photo first), for the design-on-product preview.
const parseBox = (b: any) => (typeof b === "string" ? JSON.parse(b) : b) || null;
export const mockupOf = (listing: any, styles: any) => {
  const style = styles.find((s: any) => s.productStyleId === listing.defaultProductStyleId) || styles[0];
  if (!style) return { baseImage: null, printBox: null };
  const colour = (style.colours || []).find((c: any) => c.styleColourId === listing.defaultStyleColourId && c.imageKey) || (style.colours || []).find((c: any) => c.imageKey);
  const key = colour?.imageKey || style.imageKey;
  const area = (style.printAreas || []).find((a: any) => a.view === "front") || (style.printAreas || []).find((a: any) => a.view === "wrap");
  const v = key ? encodeURIComponent(key.split("/").pop().slice(0, 12)) : "";
  return {
    baseImage: key ? `/api/store/styles/${style.productStyleId}/image?${colour?.imageKey ? `colour=${colour.styleColourId}&` : ""}v=${v}` : null,
    printBox: area ? parseBox(area.defaultBox) : null,
  };
};

// Current mockup templates of these styles, keyed "productStyleId:styleColourId" (front view first, else wrap).
const templatesFor = async (m: PodModels, productStyleIds: number[]) => {
  if (!productStyleIds.length) return new Map();
  const rows = await m.MockupTemplate.findAll({ where: { productStyleId: productStyleIds, view: ["front", "wrap"], isCurrent: true }, attributes: ["mockupTemplateId", "productStyleId", "styleColourId", "view"] });
  const map = new Map();
  for (const t of rows) { const k = `${t.productStyleId}:${t.styleColourId}`; if (!map.has(k) || t.view === "front") map.set(k, t); }
  return map;
};
// Realistic render URL for a listing in a style × colour, or null without a template.
const mockupUrl = (listing: any, templates: any, styleId: number, colourId: number, photoKey?: string | null) => {
  const t = templates.get(`${styleId}:${colourId}`);
  return t && listing.design?.status === "published" && listing.design.originalDesignAssetId ? `/api/store/products/${listing.listingId}/mockup?style=${styleId}&colour=${colourId}&v=${t.mockupTemplateId}-${listing.design.originalDesignAssetId}-${encodeURIComponent(String(photoKey || "").split("/").pop()!.slice(0, 8))}` : null;
};

// Pictures of ordered items in the colour that was bought, keyed by order item id (admin lists).
export const orderItemPictures = async (m: PodModels, orderItemIds: number[]) => {
  const items = await m.OrderItem.findAll({
    where: { orderItemId: orderItemIds }, attributes: ["orderItemId", "listingId"],
    include: [
      { model: m.Listing, as: "listing", where: { ...live, enabled: true }, required: false, attributes: ["listingId"], include: [publishedDesign(m, ["published", "custom"])] },
      { model: m.Sku, as: "sku", attributes: ["skuId", "productStyleId", "styleColourId"], include: [
        { model: m.ProductStyle, as: "style", attributes: ["productStyleId", "imageKey"], include: [{ model: m.PrintArea, as: "printAreas", where: live, required: false, attributes: ["view", "defaultBox"] }] },
        { model: m.StyleColour, as: "colour", attributes: ["styleColourId", "imageKey"] },
      ] },
    ],
  });
  const templates = await templatesFor(m, [...new Set(items.map((i: any) => i.sku?.productStyleId).filter(Boolean))] as number[]);
  return new Map<number, any>(items.filter((i: any) => i.listing && i.sku?.style).map((i: any) => [i.orderItemId, {
    ...mockupOf({}, [{ ...i.sku.style.get({ plain: true }), colours: i.sku.colour ? [i.sku.colour] : [] }]),
    image: artworkUrl(i.listing.design),
    mockupImage: mockupUrl(i.listing, templates, i.sku.productStyleId, i.sku.styleColourId, i.sku.colour?.imageKey || i.sku.style.imageKey),
  }]));
};

// Lowest price across the listing's styles (with its own override where set).
const fromPrice = (listing: any, styles: any) => {
  let best = null;
  for (const style of styles) {
    const override = listing.prices?.find((p: any) => p.productStyleId === style.productStyleId);
    const p = resolvePrice({ override, style });
    if (!best || p.price < best.price) best = p;
  }
  return best;
};

// The shop's product cards (also used by the admin dashboard's best sellers).
export const productCards = async (m: PodModels, query: Record<string, any>) => {
  const typeWhere: Record<string | symbol, any> = { ...live };
  if (query.category) typeWhere.category = String(query.category);
  const designInclude = publishedDesign(m);
  if (query.q) {
    // Words in the title, or a tag
    const like = { [Op.like]: `%${String(query.q).slice(0, 60)}%` };
    const tags = await m.Tag.findAll({ where: { ...live, name: like }, attributes: ["tagId"], raw: true });
    const tagged = await m.DesignTag.findAll({ where: { ...live, tagId: tags.map((t: any) => t.tagId) }, attributes: ["designId"], raw: true });
    designInclude.where[Op.or] = [{ title: like }, { designId: tagged.map((t: any) => t.designId) }];
  }

  const ids = query.ids === undefined ? null : String(query.ids).split(",").map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 200);

  const listings = await m.Listing.findAll({
    where: { ...live, enabled: true, ...(ids ? { listingId: ids } : {}) },
    include: [
      designInclude,
      {
        model: m.ProductType, as: "productType", required: true, where: typeWhere, attributes: ["productTypeId", "name", "slug", "category"],
        include: [{
          model: m.ProductStyle, as: "styles", where: live, required: false, attributes: ["productStyleId", "defaultPrice", "defaultMrp", "imageKey"],
          include: [
            { model: m.PrintArea, as: "printAreas", where: live, required: false, attributes: ["view", "defaultBox"] },
            { model: m.StyleColour, as: "colours", where: live, required: false, attributes: ["styleColourId", "name", "hex", "imageKey"] },
            { model: m.Sku, as: "skus", where: live, required: false, attributes: ["styleColourId", "size", "sizeSurcharge", "stockStatus"] },
          ],
        }],
      },
      { model: m.ListingPrice, as: "prices" },
      { model: m.ListingColour, as: "colours", attributes: ["styleColourId"] },
    ],
    order: [["popularityScore", "DESC"], ["listingId", "DESC"]],
    limit: 200,
  });

  const templates = await templatesFor(m, [...new Set(listings.flatMap((l) => (l.productType.styles || []).map((st: any) => st.productStyleId)))]);
  return listings.map((l) => {
    const offered = offeredStyles(l, l.productType.styles || []);
    const style = offered.find((st: any) => st.productStyleId === l.defaultProductStyleId) || offered[0];
    const colourId = l.defaultStyleColourId || (style?.colours || [])[0]?.styleColourId;
    // What can be bought now, for the shop's colour and size filters
    const allowed = new Set((l.colours || []).map((c: any) => c.styleColourId));
    const buyable = offered.flatMap((st: any) => (st.skus || []).filter((s: any) => s.stockStatus !== "out" && (!allowed.size || allowed.has(s.styleColourId))));
    const colourIds = new Set(buyable.map((s: any) => s.styleColourId));
    const colours = [...new Map(offered.flatMap((st: any) => st.colours || []).filter((c: any) => colourIds.has(c.styleColourId)).map((c: any) => [c.name, { name: c.name, hex: c.hex }])).values()];
    // Sizes and prices of the style in the picture, so the card itself can add it to the cart; other styles are on the product page.
    const override = l.prices?.find((p: any) => p.productStyleId === style?.productStyleId);
    const shown = buyable.filter((s: any) => (style?.skus || []).includes(s));
    const picks = (style?.colours || []).filter((c: any) => shown.some((s: any) => s.styleColourId === c.styleColourId)).map((c: any) => ({
      styleColourId: c.styleColourId, name: c.name, hex: c.hex, isDefault: c.styleColourId === colourId,
      baseImage: mockupOf({ defaultProductStyleId: style.productStyleId, defaultStyleColourId: c.styleColourId }, [style]).baseImage,
      mockupImage: mockupUrl(l, templates, style.productStyleId, c.styleColourId, c.imageKey || style.imageKey),
      sizes: shown.filter((s: any) => s.styleColourId === c.styleColourId).map((s: any) => ({ size: s.size, ...resolvePrice({ override, style, sku: s }) })),
    }));
    return {
      listingId: l.listingId,
      title: l.design.title,
      story: l.design.story || null,
      picks,
      design: l.design.slug,
      tags: tagsOf(l.design),
      colours,
      sizes: [...new Set(buyable.map((s: any) => s.size))],
      inStock: buyable.length > 0,
      productType: { name: l.productType.name, slug: l.productType.slug, category: l.productType.category },
      image: artworkUrl(l.design),
      ...mockupOf(l, offered),
      mockupImage: style ? mockupUrl(l, templates, style.productStyleId, colourId, style.colours?.find((c: any) => c.styleColourId === colourId)?.imageKey || style.imageKey) : null,
      ...fromPrice(l, offered),
    };
  });
};

// GET /store/products?category=clothing&q=lotus or ?ids=1,2 (the wishlist page)
router.get("/products", handle(async (req) => ({ data: await productCards(pod(req.sequelize), req.query) })));

// The styles, colours and sizes a listing sells, with prices. Also used for a blank product (a listing without a design).
export const buyableStyles = async (m: PodModels, listing: any) => {
  const allowedColours = new Set((listing.colours || []).map((c: any) => c.styleColourId));
  const styles = await m.ProductStyle.findAll({
    where: { ...live, productTypeId: listing.productTypeId },
    attributes: ["productStyleId", "name", "slug", "defaultPrice", "defaultMrp", "sizeChart", "imageKey"],
    include: [
      { model: m.StyleColour, as: "colours", where: live, required: false, attributes: ["styleColourId", "name", "hex", "sort", "imageKey"] },
      { model: m.PrintArea, as: "printAreas", where: live, required: false, attributes: ["view", "defaultBox"] },
      { model: m.Sku, as: "skus", where: live, required: false, attributes: ["skuId", "styleColourId", "size", "sizeSurcharge", "stockStatus", "restockEta"] },
      { model: m.PrintSpec, as: "printSpecs", where: { isCurrent: true }, required: false },
    ],
    order: [["productStyleId", "ASC"]],
  });

  const templates = await templatesFor(m, styles.map((st) => st.productStyleId));
  return offeredStyles(listing, styles)
    .map((style: any) => {
      const override = listing.prices?.find((p: any) => p.productStyleId === style.productStyleId);
      const styleImage = style.imageKey ? `/api/store/styles/${style.productStyleId}/image?v=${encodeURIComponent(style.imageKey.split("/").pop().slice(0, 12))}` : null;
      const area = (style.printAreas || []).find((a: any) => a.view === "front") || (style.printAreas || []).find((a: any) => a.view === "wrap");
      const colours = (style.colours || [])
        .filter((c: any) => allowedColours.size === 0 || allowedColours.has(c.styleColourId))
        .sort((a: any, b: any) => (a.sort || 0) - (b.sort || 0))
        .map((c: any) => ({ styleColourId: c.styleColourId, name: c.name, hex: c.hex, image: c.imageKey ? `/api/store/styles/${style.productStyleId}/image?colour=${c.styleColourId}&v=${encodeURIComponent(c.imageKey.split("/").pop().slice(0, 12))}` : styleImage, mockup: mockupUrl(listing, templates, style.productStyleId, c.styleColourId, c.imageKey || style.imageKey) }));
      const colourIds = new Set(colours.map((c: any) => c.styleColourId));
      const skus = (style.skus || [])
        .filter((s: any) => colourIds.has(s.styleColourId))
        .map((s: any) => ({ skuId: s.skuId, styleColourId: s.styleColourId, size: s.size, stockStatus: s.stockStatus, restockEta: s.restockEta, printMm: printSize(style.printSpecs?.[0], s.size), ...resolvePrice({ override, style, sku: s }) }));
      const box = area && (typeof area.defaultBox === "string" ? JSON.parse(area.defaultBox) : area.defaultBox);
      return { productStyleId: style.productStyleId, name: style.name, sizeChart: style.sizeChart, image: styleImage, printBox: box || null, wrap: area?.view === "wrap", colours, skus, ...resolvePrice({ override, style }) };
    })
    .filter((s: any) => s.skus.length > 0);
};

// GET /store/products/:id: everything the product page needs to pick style, colour and size.
router.get("/products/:id", handle(async (req) => {
  const m = pod(req.sequelize);
  const listing = await m.Listing.findOne({
    where: { ...live, enabled: true, listingId: req.params.id },
    include: [
      publishedDesign(m),
      { model: m.ProductType, as: "productType", required: true, where: live, attributes: ["productTypeId", "name", "slug", "category"] },
      { model: m.ListingPrice, as: "prices" },
      { model: m.ListingColour, as: "colours" },
    ],
  });
  need(listing, "Product not found", 404);

  const outStyles = await buyableStyles(m, listing);

  return {
    data: {
      listingId: listing.listingId,
      title: listing.design.title,
      story: listing.design.story,
      design: listing.design.slug,
      tags: tagsOf(listing.design),
      seoTitle: listing.design.seoTitle,
      seoDescription: listing.design.seoDescription,
      productType: { name: listing.productType.name, slug: listing.productType.slug, category: listing.productType.category },
      image: artworkUrl(listing.design),
      defaultProductStyleId: listing.defaultProductStyleId,
      defaultStyleColourId: listing.defaultStyleColourId,
      styles: outStyles,
    },
  };
}));

// GET /store/products/:id/mockup?style=ID&colour=ID: the design rendered on the product photo (cached).
router.get("/products/:id/mockup", handle(async (req, res) => {
  const m = pod(req.sequelize);
  const listing = await m.Listing.findOne({ where: { ...live, enabled: true, listingId: req.params.id }, include: [publishedDesign(m)] });
  need(listing && listing.design.originalDesignAssetId, "Mockup not found", 404);
  const row = await m.MockupTemplate.findOne({ where: { productStyleId: req.query.style, styleColourId: req.query.colour, view: ["front", "wrap"], isCurrent: true }, order: [["view", "ASC"]] });
  need(row, "Mockup not found", 404);
  const style = await m.ProductStyle.findOne({ where: { ...live, productStyleId: row.productStyleId, productTypeId: listing.productTypeId } });
  need(style, "Mockup not found", 404);
  const asset = await m.DesignAsset.findByPk(listing.design.originalDesignAssetId);
  const artFile = path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1));
  need(artFile.startsWith(PRIVATE_DIR) && fs.existsSync(artFile), "Mockup not found", 404);
  const { template, box } = await templateInputs(m, row);
  const file = await renderCached({ template, box, artFile, artId: asset.designAssetId });
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=3600");
  await new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

// GET /store/banners?placement=home_hero: active banners inside their start/end dates, in sort order.
router.get("/banners", handle(async (req) => {
  const rows = await pod(req.sequelize).Banner.findAll({
    where: {
      ...live,
      placement: req.query.placement === "category" ? "category" : "home_hero",
      ...runningNow(),
    },
    order: [["sort", "ASC"], ["bannerId", "DESC"]],
    limit: 10,
  });
  return {
    data: rows
      .map((b) => ({ bannerId: b.bannerId, title: b.title, link: b.linkUrl || null, desktop: mediaUrl(b.desktopImageKey), mobile: mediaUrl(b.mobileImageKey) || mediaUrl(b.desktopImageKey) }))
      .filter((b) => b.desktop || b.mobile),
  };
}));

// GET /store/media/:file: banner and collection images.
router.get("/media/:file", handle(async (req, res) => sendMedia(res, req.params.file)));

// GET /store/styles/:id/image?colour=ID: blank product photo (colour photo, else the style's main photo).
router.get("/styles/:id/image", handle(async (req, res) => {
  const m = pod(req.sequelize);
  const style = await m.ProductStyle.findOne({ where: { ...live, productStyleId: req.params.id }, attributes: ["productStyleId", "imageKey"] });
  need(style, "Image not found", 404);
  let key = style.imageKey;
  if (req.query.colour) {
    const colour = await m.StyleColour.findOne({ where: { ...live, styleColourId: req.query.colour, productStyleId: style.productStyleId }, attributes: ["imageKey"] });
    key = colour?.imageKey || key;
  }
  need(key, "Image not found", 404);
  await sendProductImage(res, key, "public, max-age=3600");
}));

// GET /store/designs/:slug: one published design, for its own page (its products: /store/products, by design).
router.get("/designs/:slug", handle(async (req) => {
  const m = pod(req.sequelize);
  const { attributes, include, where } = publishedDesign(m);
  const design = await m.Design.findOne({ where: { ...where, slug: String(req.params.slug) }, attributes, include });
  need(design, "Design not found", 404);
  return { data: { slug: design.slug, title: design.title, story: design.story || null, seoTitle: design.seoTitle, seoDescription: design.seoDescription, image: artworkUrl(design), tags: tagsOf(design) } };
}));

// GET /store/designs/:id/artwork: artwork of published designs only.
router.get("/designs/:id/artwork", handle(async (req, res) => {
  const m = pod(req.sequelize);
  const design = await m.Design.findOne({ where: { ...live, designId: req.params.id, status: "published" } });
  need(design && design.originalDesignAssetId, "Artwork not found", 404);
  const asset = await m.DesignAsset.findByPk(design.originalDesignAssetId);
  need(asset, "Artwork not found", 404);
  const file = path.join(PRIVATE_DIR, ...asset.storageKey.split("/").slice(1));
  need(file.startsWith(PRIVATE_DIR) && fs.existsSync(file), "Artwork not found", 404);
  res.setHeader("Content-Type", asset.mime);
  res.setHeader("Cache-Control", "public, max-age=3600");
  // Wait for the file to finish sending, or handle() would answer with JSON first.
  await new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));

export default router;
