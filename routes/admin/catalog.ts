// Admin → Catalog: product types, styles (colours, SKUs, print specs, print areas), stock, mockup templates,
// print partners, tags (doc 02 D4/D5, doc 03 F-01, F-20, F-27, F-48).
import type { PodModels } from "../../models/pod";
import type { Transaction } from "sequelize";
import type { Req } from "../../types";
import express from "express";
import { authenticateToken, requireMenuByMethod, requireMenu } from "../../middlewares/verification";
import { pod } from "../../models/pod";
import { adminCrud, actorOf } from "../../utils/adminCrud";
import { handle, need, writeAudit, plain } from "../../services/platform";
import { setStockStatus } from "../../services/fulfilment";
import { saveProductImage, sendProductImage } from "../../utils/productImages";
import { templateInputs, renderCached, testArt } from "../../services/mockupRender";

const router = express.Router();
const PRODUCTS = "/catalog/products";
const slugOk = (s: any) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(s || ""));
const isMoney = (v: any) => Number.isInteger(Number(v)) && Number(v) >= 0;

router.use("/product-types", adminCrud("ProductType", {
  route: PRODUCTS, label: "Product type", order: [["sort", "ASC"], ["productTypeId", "ASC"]],
  fields: ["slug", "name", "category", "hsn", "gstRateBp", "sort"],
  searchFields: ["name", "slug"],
  validate: async (req, b, record) => {
    if (!record || "slug" in b) if (!slugOk(b.slug ?? record?.slug)) return "Slug must be lowercase words joined by dashes";
    if ("gstRateBp" in b && !(Number(b.gstRateBp) >= 0 && Number(b.gstRateBp) <= 2800)) return "GST rate must be 0–28%";
    if (!record && !b.name) return "Name is required";
    return null;
  },
}));

// Styles with their colours, SKUs, current print spec and print areas.
const styleInclude = (m: PodModels) => [
  { model: m.ProductType, as: "productType", attributes: ["productTypeId", "name", "slug", "category", "gstRateBp", "hsn"] },
  { model: m.StyleColour, as: "colours", where: { isRemoved: false }, required: false },
  { model: m.Sku, as: "skus", where: { isRemoved: false }, required: false },
  { model: m.PrintSpec, as: "printSpecs", where: { isCurrent: true }, required: false },
  { model: m.PrintArea, as: "printAreas", where: { isRemoved: false }, required: false },
];

router.use("/styles", (() => {
  const r = express.Router();
  r.use(authenticateToken(), requireMenuByMethod(PRODUCTS));

  // Colours: POST /styles/:id/colours { name, hex }
  r.post("/:id/colours", handle(async (req) => {
    const m = pod(req.sequelize);
    need(await m.ProductStyle.findOne({ where: { productStyleId: req.params.id, isRemoved: false } }), "Style not found", 404);
    need(req.body.name && /^#[0-9a-fA-F]{6}$/.test(req.body.hex || ""), "Colour needs a name and a hex like #1f2a22");
    const colour = await m.StyleColour.create({ productStyleId: req.params.id, name: req.body.name.trim(), hex: req.body.hex, sort: Number(req.body.sort) || 0 });
    await writeAudit(req, "create", "StyleColour", colour.styleColourId, null, plain(colour));
    return { status: 201, message: "Colour added", data: colour };
  }));
  r.delete("/:id/colours/:colourId", handle(async (req) => {
    const m = pod(req.sequelize);
    const colour = await m.StyleColour.findOne({ where: { styleColourId: req.params.colourId, productStyleId: req.params.id, isRemoved: false } });
    need(colour, "Colour not found", 404);
    await colour.update({ isRemoved: true });
    await m.Sku.update({ isActive: false }, { where: { styleColourId: colour.styleColourId } });
    await writeAudit(req, "remove", "StyleColour", colour.styleColourId, plain(colour), null);
    return { message: "Colour removed" };
  }));

  // SKUs: POST /styles/:id/skus { sizes: ["S","M"], surcharges: { "2XL": 10000 } } creates colour × size SKUs that are missing.
  r.post("/:id/skus", handle(async (req) => {
    const m = pod(req.sequelize);
    const style = await m.ProductStyle.findOne({ where: { productStyleId: req.params.id, isRemoved: false }, include: [{ model: m.ProductType, as: "productType" }, { model: m.StyleColour, as: "colours", where: { isRemoved: false }, required: false }] });
    need(style, "Style not found", 404);
    const sizes = (Array.isArray(req.body.sizes) ? req.body.sizes : String(req.body.sizes || "").split(",")).map((s: any) => String(s).trim()).filter(Boolean);
    need(sizes.length, "List at least one size");
    need(style.colours.length, "Add a colour first");
    const surcharges = req.body.surcharges || {};
    let created = 0;
    for (const colour of style.colours) {
      for (const size of sizes) {
        const skuCode = `${style.productType.slug}-${style.slug}-${colour.name}-${size}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-");
        const [, made] = await m.Sku.findOrCreate({ where: { productStyleId: style.productStyleId, styleColourId: colour.styleColourId, size }, defaults: { skuCode, sizeSurcharge: Number(surcharges[size] || 0) } });
        if (made) created += 1;
      }
    }
    await writeAudit(req, "generate_skus", "ProductStyle", style.productStyleId, null, { sizes, created });
    return { status: 201, message: `${created} SKU${created === 1 ? "" : "s"} created`, data: { created } };
  }));
  r.put("/:id/skus/:skuId", handle(async (req) => {
    const m = pod(req.sequelize);
    const sku = await m.Sku.findOne({ where: { skuId: req.params.skuId, productStyleId: req.params.id, isRemoved: false } });
    need(sku, "SKU not found", 404);
    const before = plain(sku);
    const body: Record<string, any> = {};
    if ("sizeSurcharge" in req.body) { need(isMoney(req.body.sizeSurcharge), "Surcharge must be paise ≥ 0"); body.sizeSurcharge = Number(req.body.sizeSurcharge); }
    if ("isActive" in req.body) body.isActive = Boolean(req.body.isActive);
    await sku.update(body);
    await writeAudit(req, "update", "Sku", sku.skuId, before, plain(sku));
    return { message: "SKU updated", data: sku };
  }));

  // Print spec: every save is a new version; existing order items keep the version they were made with.
  r.post("/:id/print-spec", handle(async (req) => {
    const m = pod(req.sequelize);
    const style = await m.ProductStyle.findOne({ where: { productStyleId: req.params.id, isRemoved: false } });
    need(style, "Style not found", 404);
    const b = req.body;
    need(["dtg", "sublimation", "uv", "paper"].includes(b.printMethod), "Print method must be dtg, sublimation, uv or paper");
    need(Number(b.printWMm) > 0 && Number(b.printHMm) > 0, "Print size must be positive millimetres");
    const spec = await req.sequelize.transaction(async (transaction) => {
      const last = await m.PrintSpec.max<number, any>("version", { where: { productStyleId: style.productStyleId }, transaction });
      await m.PrintSpec.update({ isCurrent: false }, { where: { productStyleId: style.productStyleId }, transaction });
      return m.PrintSpec.create({
        productStyleId: style.productStyleId, version: (last || 0) + 1, printMethod: b.printMethod, printWMm: b.printWMm, printHMm: b.printHMm,
        bleedMm: b.bleedMm || 0, safeZoneMm: b.safeZoneMm || 0, mirror: Boolean(b.mirror), underbaseMode: b.underbaseMode || "rip",
        alphaThreshold: b.alphaThreshold ?? 128, outputFormat: b.outputFormat || (["paper", "uv"].includes(b.printMethod) ? "pdf_x" : "png"),
        iccProfileKey: b.iccProfileKey || null, isCurrent: true, createdBy: req.user.userId,
      }, { transaction });
    });
    await writeAudit(req, "new_version", "PrintSpec", spec.printSpecId, null, plain(spec));
    return { status: 201, message: `Print spec v${spec.version} saved`, data: spec };
  }));
  r.get("/:id/print-spec/history", handle(async (req) => ({ data: await pod(req.sequelize).PrintSpec.findAll({ where: { productStyleId: req.params.id }, order: [["version", "DESC"]] }) })));

  // Blank product photos. Upload: raw image body. Main image: /styles/:id/image; per colour: /styles/:id/colours/:colourId/image.
  const rawImage = express.raw({ type: () => true, limit: "20mb" });
  const findStyle = async (m: PodModels, id: number) => {
    const style = await m.ProductStyle.findOne({ where: { productStyleId: id, isRemoved: false } });
    need(style, "Style not found", 404);
    return style;
  };
  const findColour = async (m: PodModels, req: Req) => {
    const colour = await m.StyleColour.findOne({ where: { styleColourId: req.params.colourId, productStyleId: req.params.id, isRemoved: false } });
    need(colour, "Colour not found", 404);
    return colour;
  };
  r.post("/:id/image", rawImage, handle(async (req) => {
    const m = pod(req.sequelize);
    const style = await findStyle(m, req.params.id);
    const { key, info } = saveProductImage(style.productStyleId, req.body);
    const before = plain(style);
    await style.update({ imageKey: key });
    await writeAudit(req, "upload_image", "ProductStyle", style.productStyleId, before, plain(style));
    return { status: 201, message: "Product image uploaded", data: { imageKey: key, ...info } };
  }));
  r.get("/:id/image", handle(async (req, res) => {
    const style = await findStyle(pod(req.sequelize), req.params.id);
    need(style.imageKey, "No image yet", 404);
    await sendProductImage(res, style.imageKey);
  }));
  r.delete("/:id/image", handle(async (req) => {
    const style = await findStyle(pod(req.sequelize), req.params.id);
    await style.update({ imageKey: null });
    await writeAudit(req, "remove_image", "ProductStyle", style.productStyleId, null, null);
    return { message: "Product image removed" };
  }));
  r.post("/:id/colours/:colourId/image", rawImage, handle(async (req) => {
    const m = pod(req.sequelize);
    const colour = await findColour(m, req);
    const { key, info } = saveProductImage(colour.productStyleId, req.body);
    const before = plain(colour);
    await colour.update({ imageKey: key });
    await writeAudit(req, "upload_image", "StyleColour", colour.styleColourId, before, plain(colour));
    return { status: 201, message: `${colour.name} image uploaded`, data: { imageKey: key, ...info } };
  }));
  r.get("/:id/colours/:colourId/image", handle(async (req, res) => {
    const colour = await findColour(pod(req.sequelize), req);
    need(colour.imageKey, "No image yet", 404);
    await sendProductImage(res, colour.imageKey);
  }));
  r.delete("/:id/colours/:colourId/image", handle(async (req) => {
    const colour = await findColour(pod(req.sequelize), req);
    await colour.update({ imageKey: null });
    await writeAudit(req, "remove_image", "StyleColour", colour.styleColourId, null, null);
    return { message: `${colour.name} image removed` };
  }));

  // Print areas: PUT /styles/:id/print-areas/:view { x, y, w, h } (normalised 0..1)
  r.put("/:id/print-areas/:view", handle(async (req) => {
    const m = pod(req.sequelize);
    need(["front", "back", "wrap"].includes(req.params.view), "View must be front, back or wrap");
    const box = Object.fromEntries(["x", "y", "w", "h"].map((k) => [k, Number(req.body[k])]));
    need(Object.values(box).every((v) => v >= 0 && v <= 1) && box.w > 0 && box.h > 0 && box.x + box.w <= 1 && box.y + box.h <= 1, "Box values must be fractions 0–1 inside the image");
    const [area] = await m.PrintArea.findOrCreate({ where: { productStyleId: req.params.id, view: req.params.view }, defaults: { defaultBox: box } });
    const before = plain(area);
    await area.update({ defaultBox: box, isRemoved: false, isActive: true });
    await writeAudit(req, "update", "PrintArea", area.printAreaId, before, plain(area));
    return { message: "Print area saved", data: area };
  }));

  r.use(adminCrud("ProductStyle", {
    route: PRODUCTS, label: "Style", include: styleInclude, order: [["productTypeId", "ASC"], ["productStyleId", "ASC"]],
    fields: ["productTypeId", "slug", "name", "defaultPrice", "defaultMrp", "productionCost", "weightG", "sizeChart"],
    searchFields: ["name", "slug"], filterFields: ["productTypeId"],
    validate: async (req, b, record) => {
      const v = { ...(record ? plain(record) : {}), ...b };
      if (!v.productTypeId || !(await pod(req.sequelize).ProductType.findOne({ where: { productTypeId: v.productTypeId, isRemoved: false } }))) return "Choose a product type";
      if (!slugOk(v.slug)) return "Slug must be lowercase words joined by dashes";
      if (!v.name) return "Name is required";
      if (![v.defaultPrice, v.defaultMrp, v.productionCost ?? 0].every(isMoney)) return "Prices must be whole paise ≥ 0";
      if (Number(v.defaultPrice) <= 0) return "Default price must be more than zero";
      if (Number(v.defaultPrice) > Number(v.defaultMrp)) return "Default price cannot be more than MRP";
      return null;
    },
  }));
  return r;
})());

// Blank stock (F-48): list + set status for one or many SKUs. Fulfilment partners use this too (doc 05 §5.8).
const STOCK = "/catalog/stock";
router.get("/stock", authenticateToken(), requireMenu(STOCK, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const where: Record<string | symbol, any> = { isRemoved: false };
  if (req.query.stockStatus) where.stockStatus = req.query.stockStatus;
  const rows = await m.Sku.findAll({
    where,
    include: [{ model: m.ProductStyle, as: "style", attributes: ["productStyleId", "name"], include: [{ model: m.ProductType, as: "productType", attributes: ["productTypeId", "name"] }] }, { model: m.StyleColour, as: "colour", attributes: ["styleColourId", "name", "hex"] }],
    order: [["productStyleId", "ASC"], ["styleColourId", "ASC"], ["skuId", "ASC"]],
    limit: 2000,
  });
  return { data: rows };
}));
router.put("/stock", authenticateToken(), requireMenu(STOCK, "write"), handle(async (req) => {
  const ids = (Array.isArray(req.body.skuIds) ? req.body.skuIds : [req.body.skuId]).map(Number).filter(Boolean);
  need(ids.length, "Choose at least one SKU");
  const result = await setStockStatus(req.sequelize, ids, req.body.stockStatus, { restockEta: req.body.restockEta }, await actorOf(req));
  await writeAudit(req, "set_stock", "Sku", ids.join(","), null, { stockStatus: req.body.stockStatus, ...result });
  return { message: `${result.changed} SKU${result.changed === 1 ? "" : "s"} updated${result.flagged ? `; ${result.flagged} open unit(s) flagged for Ops` : ""}`, data: result };
}));
// CSV: "sku_code,status" per line.
router.post("/stock/csv", authenticateToken(), requireMenu(STOCK, "write"), handle(async (req) => {
  const m = pod(req.sequelize);
  const text = String(req.body.csv || "");
  const rows = text.split(/\r?\n/).map((l) => l.split(",").map((c) => c.trim())).filter((c) => c[0] && c[0].toLowerCase() !== "sku_code");
  need(rows.length, "The CSV has no rows");
  const actor = await actorOf(req);
  const byStatus: Record<string, number[]> = {};
  const unknown = [];
  for (const [code, status] of rows) {
    const sku = await m.Sku.findOne({ where: { skuCode: code, isRemoved: false }, attributes: ["skuId"] });
    if (!sku || !["in_stock", "low", "out"].includes(status)) { unknown.push(code); continue; }
    (byStatus[status] ||= []).push(sku.skuId);
  }
  let changed = 0;
  let flagged = 0;
  for (const [status, ids] of Object.entries(byStatus)) {
    const r = await setStockStatus(req.sequelize, ids, status, {}, actor);
    changed += r.changed;
    flagged = r.flagged;
  }
  await writeAudit(req, "stock_csv", "Sku", null, null, { changed, unknown });
  return { message: `${changed} SKU(s) updated${unknown.length ? `; skipped ${unknown.length} unknown row(s)` : ""}`, data: { changed, flagged, unknown } };
}));
router.get("/stock/events", authenticateToken(), requireMenu(STOCK, "read"), handle(async (req) => ({
  data: await pod(req.sequelize).StockEvent.findAll({ where: req.query.skuId ? { skuId: req.query.skuId } : {}, order: [["stockEventId", "DESC"]], limit: 200 }),
})));

// Mockup templates (F-20, F-27): every save is a new version per style × colour × view.
const TEMPLATES = "/catalog/templates";
router.get("/templates", authenticateToken(), requireMenu(TEMPLATES, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  return { data: await m.MockupTemplate.findAll({ where: { isCurrent: true }, include: [{ model: m.ProductStyle, as: "style", attributes: ["productStyleId", "name"] }, { model: m.StyleColour, as: "colour", attributes: ["styleColourId", "name", "hex"] }], order: [["productStyleId", "ASC"], ["styleColourId", "ASC"], ["view", "ASC"]] }) };
}));
const saveTemplate = async (req: Req, b: any) => {
  const m = pod(req.sequelize);
  need(["front", "back", "wrap"].includes(b.view), "View must be front, back or wrap");
  const colour = await m.StyleColour.findOne({ where: { styleColourId: b.styleColourId, productStyleId: b.productStyleId, isRemoved: false } });
  need(colour, "Choose a colour of this style");
  let quad = b.quad;
  if (typeof quad === "string") { try { quad = JSON.parse(quad); } catch { quad = null; } }
  need(!quad || (Array.isArray(quad) && quad.length === 4 && quad.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))), "Quad must be 4 [x, y] points");
  const template = await req.sequelize.transaction(async (transaction: Transaction) => {
    const where: Record<string | symbol, any> = { productStyleId: b.productStyleId, styleColourId: b.styleColourId, view: b.view };
    const last = await m.MockupTemplate.max<number, any>("version", { where, transaction });
    await m.MockupTemplate.update({ isCurrent: false }, { where, transaction });
    return m.MockupTemplate.create({ ...where, version: (last || 0) + 1, baseImageKey: b.baseImageKey || null, maskKey: b.maskKey || null, quad, displacementKey: b.displacementKey || null, displacementStrength: b.displacementStrength || 0, shadingKey: b.shadingKey || null, highlightKey: b.highlightKey || null, isCurrent: true, createdBy: req.user.userId }, { transaction });
  });
  await writeAudit(req, "new_version", "MockupTemplate", template.mockupTemplateId, null, plain(template));
  return { status: 201, message: `Template v${template.version} saved`, data: template };
};
router.post("/templates", authenticateToken(), requireMenu(TEMPLATES, "write"), handle((req) => saveTemplate(req, req.body)));
// Delete: retires every version of this style × colour × view (rows are kept for history and audit).
// The store then falls back to the flat preview; adding a template for the same trio later starts a new version.
router.delete("/templates/:id", authenticateToken(), requireMenu(TEMPLATES, "delete"), handle(async (req) => {
  const m = pod(req.sequelize);
  const current = await m.MockupTemplate.findByPk(req.params.id);
  need(current, "Template not found", 404);
  await m.MockupTemplate.update({ isCurrent: false }, { where: { productStyleId: current.productStyleId, styleColourId: current.styleColourId, view: current.view } });
  await writeAudit(req, "remove", "MockupTemplate", current.mockupTemplateId, plain(current), null);
  return { message: "Template deleted" };
}));
// Template layer files (base photo, mask, displacement, shading, highlight): raw image body; returns the storage key.
router.post("/templates/files", authenticateToken(), requireMenu(TEMPLATES, "write"), express.raw({ type: () => true, limit: "20mb" }), handle(async (req) => {
  const style = await pod(req.sequelize).ProductStyle.findOne({ where: { productStyleId: req.query.productStyleId, isRemoved: false } });
  need(style, "Choose a style first", 400);
  const { key, info } = saveProductImage(style.productStyleId, req.body);
  return { status: 201, message: "File uploaded", data: { key, ...info } };
}));
// GET /templates/files?key=products/<productStyleId>/<file>: shows an uploaded layer.
router.get("/templates/files", authenticateToken(), requireMenu(TEMPLATES, "read"), handle(async (req, res) => sendProductImage(res, req.query.key)));
// GET /templates/:id/preview: the template rendered with a test card, to check placement and shading.
router.get("/templates/:id/preview", authenticateToken(), requireMenu(TEMPLATES, "read"), handle(async (req, res) => {
  const m = pod(req.sequelize);
  const row = await m.MockupTemplate.findByPk(req.params.id);
  need(row, "Template not found", 404);
  const { template, box } = await templateInputs(m, row);
  const file = await renderCached({ template, box, artFile: await testArt(), artId: "test" });
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "private, max-age=60");
  await new Promise<void>((resolve, reject) => res.sendFile(file, (err) => (err ? reject(err) : resolve())));
}));
// Editing a template saves a new version of the same style × colour × view.
router.put("/templates/:id", authenticateToken(), requireMenu(TEMPLATES, "write"), handle(async (req) => {
  const current = await pod(req.sequelize).MockupTemplate.findByPk(req.params.id);
  need(current, "Template not found", 404);
  return saveTemplate(req, { ...req.body, productStyleId: current.productStyleId, styleColourId: current.styleColourId, view: current.view });
}));

router.use("/print-partners", adminCrud("PrintPartner", { route: "/catalog/print-partners", label: "Print partner", fields: ["name", "contactEmail", "contactPhone"], searchFields: ["name"], validate: (req, b, r) => (!r && !b.name ? "Name is required" : null) }));

router.use("/tags", adminCrud("Tag", {
  route: "/catalog/tags", label: "Tag", fields: ["slug", "name", "synonymOfTagId"], searchFields: ["name", "slug"], order: [["name", "ASC"]],
  beforeSave: (req, b) => ({ ...b, ...(b.name && !b.slug ? { slug: String(b.name).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") } : {}), ...(b.slug ? { slug: String(b.slug).toLowerCase() } : {}) }),
  validate: (req, b, r) => (!r && !b.name ? "Name is required" : null),
}));

// Options for admin forms (product types with styles and colours).
router.get("/options", authenticateToken(), handle(async (req) => {
  const m = pod(req.sequelize);
  const types = await m.ProductType.findAll({ where: { isRemoved: false, isActive: true }, order: [["sort", "ASC"]], include: [{ model: m.ProductStyle, as: "styles", where: { isRemoved: false, isActive: true }, required: false, include: [{ model: m.StyleColour, as: "colours", where: { isRemoved: false }, required: false }, { model: m.PrintArea, as: "printAreas", where: { isRemoved: false }, required: false }, { model: m.Sku, as: "skus", where: { isRemoved: false, isActive: true }, required: false, attributes: ["skuId", "styleColourId", "size", "skuCode", "sizeSurcharge", "stockStatus"] }] }] });
  const tags = await m.Tag.findAll({ where: { isRemoved: false }, attributes: ["tagId", "name", "slug"], order: [["name", "ASC"]] });
  const collections = await m.Collection.findAll({ where: { isRemoved: false }, attributes: ["collectionId", "title", "slug"], order: [["title", "ASC"]] });
  return { data: { productTypes: types, tags, collections } };
}));

export default router;
