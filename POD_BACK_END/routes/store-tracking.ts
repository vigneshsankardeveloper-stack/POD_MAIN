// What the store sends about a visitor (no login): page views, searches, and their cart and wishlist as they change.
// Public and written to by anyone, so every value is checked, sizes are capped and each IP is rate limited.
// Nothing here reads a visitor's data back.
import type { NextFunction, Response } from "express";
import type { Transaction } from "sequelize";
import type { Req } from "../types";
import express from "express";
import { pod } from "../models/pod";
import { clientOf, handle, need } from "../services/platform";

const router = express.Router();

// ---- Rate limit: requests per IP per minute, kept in memory ----
const MAX_PER_MINUTE = 240;
let windowStart = 0;
let hits = new Map<string, number>();
const limited = (req: Req, res: Response, next: NextFunction) => {
  const now = Date.now();
  if (now - windowStart > 60000) { windowStart = now; hits = new Map(); }
  const key = String(req.ip);
  const count = (hits.get(key) || 0) + 1;
  hits.set(key, count);
  if (count > MAX_PER_MINUTE) return res.status(429).json({ status: 429, message: "Too many requests" });
  return next();
};

const VISITOR = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const visitorOf = (req: Req): string => {
  const storeVisitorId = String(req.body?.storeVisitorId || "");
  need(VISITOR.test(storeVisitorId), "storeVisitorId is not valid");
  return storeVisitorId;
};
const positiveInt = (value: unknown): number | null => (Number.isInteger(value) && (value as number) > 0 && (value as number) < 2 ** 31 ? (value as number) : null);

const touchVisitor = (req: Req, id: string, transaction?: Transaction) =>
  pod(req.sequelize).StoreVisitor.upsert({ storeVisitorId: id, ...clientOf(req), lastSeenAt: new Date(), isActive: true, isRemoved: false }, { fields: ["storeVisitorId", "ip", "userAgent", "lastSeenAt", "isActive", "isRemoved", "createdAt", "updatedAt"], updateOnDuplicate: ["ip", "userAgent", "lastSeenAt", "updatedAt"], transaction } as any);

const areaOf = (path: string) => {
  if (path === "/") return "shop";
  if (path.startsWith("/product/")) return "product";
  if (path === "/cart") return "cart";
  if (path === "/wishlist") return "wishlist";
  return "other";
};

// POST /store/events { storeVisitorId, action: "page_view", path } | { action: "search", q } | { action: "filter", category }
router.post("/events", limited, handle(async (req) => {
  const storeVisitorId = visitorOf(req);
  const { action } = req.body;
  let event: Record<string, unknown>;
  if (action === "page_view") {
    const path = String(req.body.path || "");
    need(/^\/[^\s?#]*$/.test(path) && path.length <= 300, "path is not valid");
    const listingId = Number(path.match(/^\/product\/(\d{1,9})$/)?.[1]) || null;
    event = { area: areaOf(path), path, listingId };
  } else if (action === "search") {
    const q = String(req.body.q || "").trim().slice(0, 60);
    need(q, "q is required");
    event = { area: "search", path: "/", details: { q } };
  } else {
    need(action === "filter", "Unknown action");
    const category = String(req.body.category || "all");
    need(["all", "clothing", "accessories", "prints"].includes(category), "Unknown category");
    event = { area: "shop", path: "/", details: { category } };
  }
  await touchVisitor(req, storeVisitorId);
  await pod(req.sequelize).StoreEvent.create({ storeVisitorId, action, ...event, ...clientOf(req) });
  return { message: "Recorded" };
}));

// Runs work with the visitor's row locked, so two tabs saving at once cannot both add the same line.
const forVisitor = (req: Req, storeVisitorId: string, work: (transaction: Transaction) => Promise<void>) =>
  touchVisitor(req, storeVisitorId).then(() => req.sequelize.transaction(async (transaction) => {
    await pod(req.sequelize).StoreVisitor.findByPk(storeVisitorId, { transaction, lock: transaction.LOCK.UPDATE });
    await work(transaction);
  }));

// PUT /store/cart { storeVisitorId, items: [{ skuId, listingId, qty }] }: the whole cart. What changed since last time is logged.
router.put("/cart", limited, handle(async (req) => {
  const m = pod(req.sequelize);
  const storeVisitorId = visitorOf(req);
  need(Array.isArray(req.body.items) && req.body.items.length <= 100, "items must be a list of at most 100");
  const wanted = new Map<string, { skuId: number; listingId: number; qty: number }>();
  for (const item of req.body.items) {
    const skuId = positiveInt(item?.skuId);
    const listingId = positiveInt(item?.listingId);
    const qty = positiveInt(item?.qty);
    need(skuId && listingId && qty && qty <= 10, "Each item needs a skuId, a listingId and a qty of 1 to 10");
    wanted.set(`${listingId}:${skuId}`, { skuId, listingId, qty });
  }

  await forVisitor(req, storeVisitorId, async (transaction) => {
    const saved = await m.CartItem.findAll({ where: { storeVisitorId }, transaction });
    const log = (action: string, line: { skuId: number; listingId: number }, details: Record<string, number>) =>
      m.StoreEvent.create({ storeVisitorId, area: "cart", action, listingId: line.listingId, skuId: line.skuId, details, ...clientOf(req) }, { transaction });

    for (const line of saved) {
      const key = `${line.listingId}:${line.skuId}`;
      const now = wanted.get(key);
      wanted.delete(key);
      if (!now) {
        await line.destroy({ transaction });
        await log("cart_remove", line, { qty: line.qty });
      } else if (now.qty !== line.qty) {
        const from = line.qty;
        await line.update({ qty: now.qty }, { transaction });
        await log("cart_qty", line, { from, to: now.qty });
      }
    }
    // New lines: only a real size of a product that this listing sells.
    for (const line of wanted.values()) {
      const listing = await m.Listing.findByPk(line.listingId, { attributes: ["listingId", "productTypeId"], transaction });
      const sku = listing && (await m.Sku.findByPk(line.skuId, { attributes: ["skuId", "productStyleId"], transaction }));
      const style = sku && (await m.ProductStyle.findOne({ where: { productStyleId: sku.productStyleId, productTypeId: listing.productTypeId }, attributes: ["productStyleId"], transaction }));
      if (!style) continue;
      await m.CartItem.create({ storeVisitorId, ...line }, { transaction });
      await log("cart_add", line, { qty: line.qty });
    }
  });
  return { message: "Saved" };
}));

// PUT /store/wishlist { storeVisitorId, listingIds: [] }: the whole wishlist. What changed since last time is logged.
router.put("/wishlist", limited, handle(async (req) => {
  const m = pod(req.sequelize);
  const storeVisitorId = visitorOf(req);
  need(Array.isArray(req.body.listingIds) && req.body.listingIds.length <= 200, "listingIds must be a list of at most 200");
  const wanted = new Set<number>();
  for (const value of req.body.listingIds) {
    const listingId = positiveInt(value);
    need(listingId, "listingIds must be product ids");
    wanted.add(listingId);
  }

  await forVisitor(req, storeVisitorId, async (transaction) => {
    const saved = await m.WishlistItem.findAll({ where: { storeVisitorId }, transaction });
    const log = (action: string, listingId: number) =>
      m.StoreEvent.create({ storeVisitorId, area: "wishlist", action, listingId, ...clientOf(req) }, { transaction });
    for (const line of saved) {
      if (wanted.delete(line.listingId)) continue;
      await line.destroy({ transaction });
      await log("wishlist_remove", line.listingId);
    }
    const real = wanted.size ? await m.Listing.findAll({ where: { listingId: [...wanted] }, attributes: ["listingId"], transaction }) : [];
    for (const { listingId } of real) {
      await m.WishlistItem.create({ storeVisitorId, listingId }, { transaction });
      await log("wishlist_add", listingId);
    }
  });
  return { message: "Saved" };
}));

export default router;
