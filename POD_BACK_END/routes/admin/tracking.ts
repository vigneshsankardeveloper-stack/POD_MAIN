// Admin → Audit Log (admin activity, store activity), Cart Tracking and Wishlist Tracking. All read only.
import type { Req } from "../../types";
import express from "express";
import { Op } from "sequelize";
import { authenticateToken, isSuperAdmin, requireMenu } from "../../middlewares/verification";
import { pod, type PodModels } from "../../models/pod";
import { handle, need, writeAudit } from "../../services/platform";
import { resolvePrice } from "../../services/money";
import Menu from "../../models/menus";
import MenuRoleAssociation from "../../models/menu_roles_association";
import User from "../../models/user";

const router = express.Router();
const ADMIN_AUDIT = "/audit-log/admin";
const STORE_AUDIT = "/audit-log/store";
const CARTS = "/cart-tracking";
const WISHLISTS = "/wishlist-tracking";

type Where = Record<string | symbol, any>;
const parsed = (value: any) => { if (typeof value !== "string") return value; try { return JSON.parse(value); } catch { return value; } };
const limitOf = (req: Req) => Math.min(Math.max(Number(req.query.limit) || 500, 1), 2000);

// ?from= and ?to= as date-times (from included, to excluded).
const between = (req: Req): Where => {
  const range: Where = {};
  for (const [key, op] of [["from", Op.gte], ["to", Op.lt]] as const) {
    if (!req.query[key]) continue;
    const date = new Date(String(req.query[key]));
    need(!Number.isNaN(date.getTime()), `${key} is not a valid date`);
    range[op] = date;
  }
  return Reflect.ownKeys(range).length ? { at: range } : {};
};

// Menu ids this role can open; null = all of them.
const readableMenuIds = async (req: Req): Promise<Set<number> | null> => {
  if (isSuperAdmin(req)) return null;
  const grants = await MenuRoleAssociation(req.sequelize).findAll({ where: { roleId: req.user.roleId, isReadable: true, isActive: true, isRemoved: false }, attributes: ["menuId"], raw: true });
  return new Set(grants.map((g) => g.menuId));
};

// ---- Admin activity (F-81) ----

// POST /admin/activity { path }: the signed-in user opened this admin page. Recorded against the menu it belongs to.
router.post("/activity", authenticateToken(), handle(async (req) => {
  const path = String(req.body.path || "");
  need(/^\/[^\s?#]*$/.test(path) && path.length <= 300, "path is not valid");
  const menus = await Menu(req.sequelize).findAll({ where: { isActive: true, isRemoved: false }, attributes: ["menuId", "menuName", "route"], raw: true });
  const readable = await readableMenuIds(req);
  const [menu] = menus
    .filter((menu) => (path === menu.route || path.startsWith(`${menu.route}/`)) && (!readable || readable.has(menu.menuId)))
    .sort((a, b) => b.route.length - a.route.length);
  need(menu, "No such page", 404);
  req.menuRoute = menu.route;
  await writeAudit(req, "open", "Menu", menu.menuId, null, { path });
  return { message: "Recorded" };
}));

// GET /admin/audit-log?module=<top menu menuId | signin>&type=changes|opens&from=&to=&limit=
// modules: the tabs (top-level menus, plus sign-ins). Staff see entries of the menus their role can open.
const SIGN_IN = "signin";
router.get("/audit-log", authenticateToken(), requireMenu(ADMIN_AUDIT, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  // Newest first, so a route that was removed and added again is named after its current menu.
  const allMenus = await Menu(req.sequelize).findAll({ attributes: ["menuId", "menuName", "route", "parentMenuId", "sortOrder", "isRemoved"], order: [["isRemoved", "ASC"], ["menuId", "DESC"]], raw: true });
  const readable = await readableMenuIds(req);
  const menuById = new Map<number, any>(allMenus.map((menu) => [menu.menuId, menu]));
  const menuByRoute = new Map<string, any>();
  for (const menu of allMenus) if (!menuByRoute.has(menu.route)) menuByRoute.set(menu.route, menu);
  const topOf = (menu: any) => menuById.get(menu.parentMenuId) || menu;
  const visible = [...menuByRoute.values()].filter((menu) => !readable || readable.has(menu.menuId));

  const where: Where = { ...between(req) };
  if (req.query.entity) where.entity = String(req.query.entity);
  if (req.query.userId) where.userId = Number(req.query.userId);
  if (req.query.type === "opens") where.action = "open";
  if (req.query.type === "changes") Object.assign(where, { action: { [Op.ne]: "open" }, entity: where.entity || { [Op.ne]: "Session" } });
  if (req.query.module === SIGN_IN) where.entity = "Session";
  else if (req.query.module) where.menuRoute = visible.filter((menu) => topOf(menu).menuId === Number(req.query.module)).map((menu) => menu.route);
  else if (readable) where[Op.or] = [{ menuRoute: null }, { menuRoute: visible.map((menu) => menu.route) }];

  const { rows, count } = await m.AuditLog.findAndCountAll({ where, order: [["auditLogId", "DESC"]], limit: limitOf(req), raw: true });
  const staffIds = [...new Set(rows.map((r) => r.userId).filter(Boolean))];
  const staff = Object.fromEntries((await User(req.sequelize).findAll({ where: { userId: staffIds }, attributes: ["userId", "name"], raw: true })).map((u) => [u.userId, u.name]));
  const modules = [...new Map(visible.map(topOf).filter((menu) => !menu.isRemoved).map((menu) => [menu.menuId, menu])).values()].sort((a, b) => a.sortOrder - b.sortOrder || a.menuId - b.menuId);
  return {
    data: rows.map((r) => {
      const menu = menuByRoute.get(r.menuRoute);
      return {
        ...r,
        before: parsed(r.before),
        after: parsed(r.after),
        staffName: staff[r.userId] || (r.userId ? `#${r.userId}` : "System"),
        menuName: menu?.menuName || r.menuRoute || (r.entity === "Session" ? "Sign-in" : null),
      };
    }),
    total: count,
    modules: [...modules.map((menu) => ({ key: String(menu.menuId), label: menu.menuName })), { key: SIGN_IN, label: "Sign-in" }],
  };
}));

// ---- Store activity, carts and wishlists ----

// Includes that name a listing: design title and product type.
const listingInclude = (m: PodModels) => ({
  model: m.Listing, as: "listing", attributes: ["listingId", "designId", "productTypeId"],
  include: [
    { model: m.Design, as: "design", attributes: ["designId", "title"] },
    { model: m.ProductType, as: "productType", attributes: ["productTypeId", "name"] },
    { model: m.ListingPrice, as: "prices" },
  ],
});
const productName = (listing: any) => (listing ? [listing.design?.title, listing.productType?.name].filter(Boolean).join(" · ") : null);

// skuId -> { sku, style, label: "Regular · Black · M" }
const skuDetails = async (m: PodModels, skuIds: number[]) => {
  const skus = await m.Sku.findAll({ where: { skuId: skuIds }, attributes: ["skuId", "productStyleId", "styleColourId", "size", "sizeSurcharge"], raw: true });
  const styles = await m.ProductStyle.findAll({ where: { productStyleId: [...new Set(skus.map((s) => s.productStyleId))] }, attributes: ["productStyleId", "name", "defaultPrice", "defaultMrp"], raw: true });
  const colours = await m.StyleColour.findAll({ where: { styleColourId: [...new Set(skus.map((s) => s.styleColourId))] }, attributes: ["styleColourId", "name"], raw: true });
  const styleById = new Map(styles.map((s) => [s.productStyleId, s]));
  const colourById = new Map(colours.map((c) => [c.styleColourId, c]));
  return new Map(skus.map((sku) => {
    const style = styleById.get(sku.productStyleId);
    return [sku.skuId, { sku, style, label: [style?.name, colourById.get(sku.styleColourId)?.name, sku.size].filter(Boolean).join(" · ") }];
  }));
};

// Store events with product names. scope: which events the page may show.
const listEvents = async (req: Req, scope: Where) => {
  const m = pod(req.sequelize);
  const { rows, count } = await m.StoreEvent.findAndCountAll({ where: { ...scope, ...between(req) }, order: [["storeEventId", "DESC"]], limit: limitOf(req), raw: true });
  const idsOf = (key: string) => [...new Set(rows.map((r: any) => r[key]).filter(Boolean))] as number[];
  const listings = await m.Listing.findAll({ where: { listingId: idsOf("listingId") }, attributes: ["listingId"], include: listingInclude(m).include.slice(0, 2) });
  const names = new Map(listings.map((l) => [l.listingId, productName(l)]));
  const skus = await skuDetails(m, idsOf("skuId"));
  return {
    data: rows.map((r) => ({ ...r, details: parsed(r.details), product: r.listingId ? names.get(r.listingId) || `#${r.listingId}` : null, variant: skus.get(r.skuId)?.label || null })),
    total: count,
  };
};

// GET /admin/store-audit?area=shop|product|search|cart|wishlist|other&from=&to=&limit=
const AREAS = ["shop", "product", "search", "cart", "wishlist", "other"];
router.get("/store-audit", authenticateToken(), requireMenu(STORE_AUDIT, "read"), handle((req) => {
  need(!req.query.area || AREAS.includes(String(req.query.area)), "Unknown area");
  return listEvents(req, req.query.area ? { area: String(req.query.area) } : {});
}));

// History tabs: adds, quantity changes and removals (page views stay in Store Activity).
router.get("/cart-tracking/history", authenticateToken(), requireMenu(CARTS, "read"), handle((req) => listEvents(req, { action: ["cart_add", "cart_qty", "cart_remove"] })));
router.get("/wishlist-tracking/history", authenticateToken(), requireMenu(WISHLISTS, "read"), handle((req) => listEvents(req, { action: ["wishlist_add", "wishlist_remove"] })));

const visitorFields = (line: any) => ({ storeVisitorId: line.storeVisitorId, ip: line.visitor?.ip || null, userAgent: line.visitor?.userAgent || null, lastSeenAt: line.visitor?.lastSeenAt || null });

// What is in visitors' carts now, one row per line, at today's prices (paise).
router.get("/cart-tracking", authenticateToken(), requireMenu(CARTS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const { rows, count } = await m.CartItem.findAndCountAll({ include: [listingInclude(m), { model: m.StoreVisitor, as: "visitor" }], order: [["updatedAt", "DESC"], ["cartItemId", "DESC"]], limit: limitOf(req), distinct: true });
  const skus = await skuDetails(m, [...new Set(rows.map((r) => r.skuId))]);
  return {
    data: rows.map((r) => {
      const detail = skus.get(r.skuId);
      const override = r.listing?.prices?.find((p: any) => p.productStyleId === detail?.sku.productStyleId);
      const price = detail?.style ? resolvePrice({ override, style: detail.style, sku: detail.sku }).price : null;
      return { cartItemId: r.cartItemId, ...visitorFields(r), listingId: r.listingId, product: productName(r.listing) || `#${r.listingId}`, variant: detail?.label || null, qty: r.qty, price, value: price === null ? null : price * r.qty, addedAt: r.createdAt, updatedAt: r.updatedAt };
    }),
    total: count,
  };
}));

// What is on visitors' wishlists now, one row per product.
router.get("/wishlist-tracking", authenticateToken(), requireMenu(WISHLISTS, "read"), handle(async (req) => {
  const m = pod(req.sequelize);
  const { rows, count } = await m.WishlistItem.findAndCountAll({ include: [listingInclude(m), { model: m.StoreVisitor, as: "visitor" }], order: [["wishlistItemId", "DESC"]], limit: limitOf(req), distinct: true });
  return {
    data: rows.map((r) => ({ wishlistItemId: r.wishlistItemId, ...visitorFields(r), listingId: r.listingId, product: productName(r.listing) || `#${r.listingId}`, addedAt: r.createdAt })),
    total: count,
  };
}));

export default router;
