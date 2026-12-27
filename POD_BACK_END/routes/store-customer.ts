// The shopper's side of buying: sign-in, live cart totals, checkout, account, returns and order tracking.
// Prices, coupons, shipping and COD rules are the admin's own (services/orders.ts); the browser's numbers are never trusted.
import express, { type NextFunction, type Response } from "express";
import type { Sequelize } from "sequelize";
import type { Req } from "../types";
import { pod } from "../models/pod";
import { getSettings, handle, need } from "../services/platform";
import { cancelUnits, createOrder, normalisePhone, quote, validateAddress, type Address, type OrderLine } from "../services/orders";
import { createReturn, exchangeOptions } from "../services/fulfilment";
import { codToCollect, trackingUrlOf } from "../services/shipping";
import { paymentProvider } from "../services/adapters";
import { customerOf, requireCustomer, sendCode, signIn, signOut, verifyCode } from "../services/customerAuth";
import { saveMedia } from "../utils/mediaFiles";
import { customerPhotos } from "../utils/userPhotos";
import { printDetails, readPlace } from "../services/artwork";
import { artworkUrl, mockupOf } from "./store";

const router = express.Router();
const MAX_LINES = 50;
const MAX_ADDRESSES = 10;
// shortcut: no payment gateway is connected (services/adapters.ts holds a stand-in), so only cash on delivery is offered.
const onlineReady = () => paymentProvider.name !== "fake";

// Requests per IP per minute for one group of routes, kept in memory.
export const limit = (max: number) => {
  let start = 0;
  let hits = new Map<string, number>();
  return (req: Req, res: Response, next: NextFunction) => {
    if (Date.now() - start > 60000) { start = Date.now(); hits = new Map(); }
    const count = (hits.get(String(req.ip)) || 0) + 1;
    hits.set(String(req.ip), count);
    if (count > max) return res.status(429).json({ status: 429, message: "Too many tries. Please wait a minute." });
    return next();
  };
};

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const profile = (c: any) => ({ phone: c.phone, name: c.name || "", email: c.email || "", photo: c.photoKey ? `/api/store/profile/photo/${c.photoKey.split("/")[1]}` : null });

// ---- Sign-in ----
router.post("/auth/code", limit(10), handle(async (req) => {
  const phone = normalisePhone(req.body?.phone);
  return { message: "Code sent", data: await sendCode(req.sequelize, phone, req.ip || null) };
}));
router.post("/auth/verify", limit(20), handle(async (req, res) => {
  const phone = normalisePhone(req.body?.phone);
  const code = text(req.body?.code, 10);
  need(/^\d{6}$/.test(code), "Enter the 6-digit code");
  const customer = await verifyCode(req.sequelize, phone, code);
  signIn(res, customer.customerId);
  return { data: profile(customer) };
}));
router.get("/auth/me", handle(async (req) => {
  const customer = await customerOf(req);
  return { data: customer ? profile(customer) : null };
}));
router.post("/auth/logout", handle(async (_req, res) => { signOut(res); return { message: "Signed out" }; }));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
router.put("/profile", handle(async (req) => {
  const customer = await requireCustomer(req);
  const email = text(req.body?.email, 150);
  need(!email || EMAIL.test(email), "Enter a valid email address");
  await customer.update({ name: text(req.body?.name, 150) || null, email: email || null });
  return { data: profile(customer) };
}));

// A photo in the request body, for a signed-in shopper only: checked before the file is read.
const photoBody = [
  limit(15),
  async (req: Req, res: Response, next: NextFunction) => ((await customerOf(req).catch(() => null)) ? next() : res.status(401).json({ status: 401, message: "Sign in to continue" })),
  express.raw({ type: () => true, limit: "8mb" }),
];
// key: null removes the photo. The old file goes once the new key is saved.
const setPhoto = async (customer: any, key: string | null) => {
  const old = customer.photoKey;
  await customer.update({ photoKey: key });
  if (old !== key) customerPhotos.removePhoto(old);
  return { data: profile(customer) };
};
router.post("/profile/photo", ...photoBody, handle(async (req) => {
  const customer = await requireCustomer(req);
  return setPhoto(customer, await customerPhotos.savePhoto(req.body, `customer:${customer.customerId}`));
}));
router.delete("/profile/photo", handle(async (req) => setPhoto(await requireCustomer(req), null)));
router.get("/profile/photo/:file", handle(async (req, res) => {
  const customer = await requireCustomer(req);
  need(customer.photoKey === `customers/${req.params.file}`, "Photo not found", 404);
  return customerPhotos.sendPhoto(res, String(req.params.file));
}));

// ---- Addresses ----
const readAddress = (body: any): Address => {
  const address = { name: text(body?.name, 150), phone: normalisePhone(body?.phone), line1: text(body?.line1, 200), line2: text(body?.line2, 200) || null, landmark: text(body?.landmark, 150) || null, city: text(body?.city, 100), stateCode: text(body?.stateCode, 2), pincode: text(body?.pincode, 6) };
  validateAddress(address);
  return address;
};
const ADDRESS_FIELDS = ["addressId", "name", "phone", "line1", "line2", "landmark", "city", "stateCode", "pincode", "isDefault"];
const addressesOf = (sequelize: Sequelize, customerId: number) => pod(sequelize).Address.findAll({ where: { customerId, isRemoved: false }, attributes: ADDRESS_FIELDS, order: [["isDefault", "DESC"], ["addressId", "DESC"]] });
const ownAddress = async (req: Req, customer: any) => {
  const address = await pod(req.sequelize).Address.findOne({ where: { addressId: Number(req.params.id) || 0, customerId: customer.customerId, isRemoved: false } });
  need(address, "Address not found", 404);
  return address;
};
const setDefault = (sequelize: Sequelize, address: any) => sequelize.transaction(async (transaction) => {
  await pod(sequelize).Address.update({ isDefault: false }, { where: { customerId: address.customerId }, transaction });
  await address.update({ isDefault: true }, { transaction });
});

router.get("/addresses", handle(async (req) => ({ data: await addressesOf(req.sequelize, (await requireCustomer(req)).customerId) })));
router.post("/addresses", handle(async (req) => {
  const customer = await requireCustomer(req);
  const values = readAddress(req.body);
  const saved = await addressesOf(req.sequelize, customer.customerId);
  need(saved.length < MAX_ADDRESSES, `You can save up to ${MAX_ADDRESSES} addresses`);
  const address = await pod(req.sequelize).Address.create({ ...values, customerId: customer.customerId });
  if (!saved.length || req.body.isDefault) await setDefault(req.sequelize, address);
  return { status: 201, data: await addressesOf(req.sequelize, customer.customerId) };
}));
router.put("/addresses/:id", handle(async (req) => {
  const customer = await requireCustomer(req);
  const address = await ownAddress(req, customer);
  await address.update(readAddress(req.body));
  if (req.body.isDefault) await setDefault(req.sequelize, address);
  return { data: await addressesOf(req.sequelize, customer.customerId) };
}));
router.delete("/addresses/:id", handle(async (req) => {
  const customer = await requireCustomer(req);
  const address = await ownAddress(req, customer);
  const wasDefault = address.isDefault;
  await address.update({ isRemoved: true, isDefault: false });
  const next = wasDefault && await pod(req.sequelize).Address.findOne({ where: { customerId: customer.customerId, isRemoved: false }, order: [["addressId", "DESC"]] });
  if (next) await setDefault(req.sequelize, next);
  return { data: await addressesOf(req.sequelize, customer.customerId) };
}));

// ---- Cart totals and checkout ----
const readLines = (value: unknown): OrderLine[] => {
  need(Array.isArray(value) && value.length && value.length <= MAX_LINES, "Your cart is empty");
  return value.map((l: any) => ({ listingId: Number(l?.listingId) || 0, skuId: Number(l?.skuId) || 0, qty: Number(l?.qty), own: l?.own ? String(l.own) : null, place: readPlace(l?.place) }));
};

const COD_REASONS: Record<string, string> = {
  cod_disabled: "Cash on delivery isn't available right now.",
  too_many_open_cod_orders: "You already have cash on delivery orders on the way. Please wait until they arrive.",
};
const codMessage = (hits: string[], settings: { get: (key: string) => unknown }) => {
  const upTo = (key: string) => `₹${(Number(settings.get(key)) / 100).toLocaleString("en-IN")}`;
  if (hits.includes("first_order_over_limit")) return `Cash on delivery is for first orders up to ${upTo("cod.firstOrderMax")}. Please take something out of your cart.`;
  if (hits.includes("over_max_value")) return `Cash on delivery is for orders up to ${upTo("cod.maxValue")}. Please take something out of your cart.`;
  return hits.map((h) => COD_REASONS[h]).find(Boolean) || "Cash on delivery isn't available for this order.";
};

// POST /store/quote { lines, couponCode?, pincode?, stateCode? }: what the cart costs now. Works before sign-in; a line that can no longer be bought is
// reported and left out of the totals. COD is only decided once the shopper and pincode are known.
router.post("/quote", limit(120), handle(async (req) => {
  const lines = readLines(req.body?.lines);
  const customer = await customerOf(req);
  const settings = await getSettings(req.sequelize);
  const pincode = /^\d{6}$/.test(String(req.body.pincode)) ? String(req.body.pincode) : "";
  const address = { pincode, stateCode: /^\d{2}$/.test(String(req.body.stateCode)) ? String(req.body.stateCode) : String(settings.get("tax.brandStateCode")) } as Address;
  const price = (some: OrderLine[], couponCode?: string | null) => quote(req.sequelize, { lines: some, couponCode, customer, phone: customer?.phone || "", address, method: "online" });

  const checked = await Promise.all(lines.map(async (line) => {
    try {
      const { units } = await price([line]);
      return { listingId: line.listingId, skuId: line.skuId, qty: line.qty, price: units[0].unitPrice, error: null };
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      return { listingId: line.listingId, skuId: line.skuId, qty: line.qty, price: null, error: "This is no longer available. Please remove it." };
    }
  }));
  const good = lines.filter((_, i) => !checked[i].error);
  const base = { lines: checked, online: onlineReady() };
  if (!good.length) return { data: { ...base, totals: null, coupon: null, couponError: null, freeShippingFrom: null, cod: null } };

  const couponCode = text(req.body.couponCode, 40);
  let result = await price(good);
  let coupon = null;
  let couponError = null;
  if (couponCode) {
    try {
      result = await price(good, couponCode);
      coupon = { code: result.coupon.code, discount: result.totals.discount, freeShipping: result.coupon.type === "free_ship" };
    } catch (error) {
      if (!error.status || error.status >= 500) throw error;
      couponError = error.message;
    }
  }
  const value = result.totals.subtotal - result.totals.discount;
  const free = await pod(req.sequelize).ShippingRule.findAll({ where: { isActive: true, isRemoved: false, fee: 0 }, attributes: ["minOrder"], raw: true });
  const next = free.map((r: any) => Number(r.minOrder)).filter((min: number) => min > value).sort((a: number, b: number) => a - b)[0];
  return {
    data: {
      ...base,
      totals: result.totals,
      coupon,
      couponError,
      freeShippingFrom: result.totals.shippingFee > 0 && next ? next : null,
      cod: { fee: settings.codFee, allowed: result.cod.allowed, message: result.cod.allowed ? null : codMessage(result.cod.ruleHits, settings) },
    },
  };
}));

// POST /store/orders { lines, address, couponCode?, email?, paymentMethod, idempotencyKey }
router.post("/orders", limit(10), handle(async (req) => {
  const customer = await requireCustomer(req);
  const settings = await getSettings(req.sequelize);
  need(!settings.get("store.maintenanceMode"), "The store is closed for a short while. Please try again soon.", 503);
  const paymentMethod = String(req.body?.paymentMethod);
  need(paymentMethod === "cod" || onlineReady(), "Online payment isn't available yet. Please choose cash on delivery.");
  const idempotencyKey = text(req.body.idempotencyKey, 60);
  need(/^[\w-]{16,60}$/.test(idempotencyKey), "Please reload the page and try again");
  const email = text(req.body.email, 150);
  need(!email || EMAIL.test(email), "Enter a valid email address");
  const lines = readLines(req.body.lines);
  const address = readAddress(req.body.address);
  const couponCode = text(req.body.couponCode, 40) || null;
  if (paymentMethod === "cod") {
    const { cod } = await quote(req.sequelize, { lines, couponCode, customer, phone: customer.phone, address, method: "cod" });
    need(cod.allowed, codMessage(cod.ruleHits, settings), 422);
  }
  // The key carries the customer, so one shopper can never be handed another's order.
  const { order } = await createOrder(req.sequelize, { phone: customer.phone, name: address.name, email: email || customer.email, address, lines, couponCode, paymentMethod, idempotencyKey: `${customer.customerId}:${idempotencyKey}`, source: "store" }, { type: "customer", id: customer.customerId });
  if ((!customer.name && address.name) || (!customer.email && email)) await customer.update({ name: customer.name || address.name, email: customer.email || email || null });
  return { status: 201, data: { number: order.number } };
}));

// ---- Orders ----
const json = (value: any) => { try { return typeof value === "string" ? JSON.parse(value) : value; } catch { return null; } };
const COUNTS_AS_CANCELLED = new Set(["cancelled", "expired"]);
const orderIncludes = (m: ReturnType<typeof pod>) => [
  { model: m.OrderItem, as: "items", include: [{ model: m.Listing, as: "listing", attributes: ["listingId", "designId"], include: [{ model: m.Design, as: "design", attributes: ["designId", "slug", "status", "originalDesignAssetId"] }] },
    // the blank in the colour that was bought, for the picture
    { model: m.Sku, as: "sku", attributes: ["skuId"], include: [{ model: m.ProductStyle, as: "style", attributes: ["productStyleId", "imageKey"], include: [{ model: m.PrintArea, as: "printAreas", attributes: ["view", "defaultBox"], where: { isRemoved: false, isActive: true }, required: false }] }, { model: m.StyleColour, as: "colour", attributes: ["styleColourId", "imageKey"] }] },
  ] },
  { model: m.Shipment, as: "shipments", include: [{ model: m.ShipmentItem, as: "items", attributes: ["orderItemId"] }, { model: m.TrackingEvent, as: "tracking" }, { model: m.ShippingCompany, as: "company", attributes: ["trackingUrlTemplate"] }] },
  { model: m.Invoice, as: "invoices", attributes: ["number", "total", "issuedAt"] },
];
const shipmentView = (s: any) => ({
  shipmentId: s.shipmentId, status: s.status, courier: s.courier, awb: s.awb, eta: s.eta, deliveredAt: s.deliveredAt,
  trackingUrl: trackingUrlOf(s.company?.trackingUrlTemplate, s.awb),
  itemIds: (s.items || []).map((i: any) => i.orderItemId),
  history: (s.tracking || []).map((t: any) => ({ status: t.status, location: t.location, at: t.occurredAt })).sort((a: any, b: any) => +new Date(a.at) - +new Date(b.at)),
});
const spotsOf = (req: Req, orders: any[]) => printDetails(pod(req.sequelize), orders.flatMap((o) => o.items.filter((i: any) => i.listing?.design?.status === "custom").map((i: any) => i.orderItemId)));
const oneOrder = async (req: Req, customer: any) => { const order = await ownOrder(req, customer); return orderView(order, await returnDays(req.sequelize), await spotsOf(req, [order])); };
const salesOnly = (order: any) => (order.shipments || []).filter((s: any) => s.direction === "forward" && s.status !== "cancelled");
const imageOf = (design: any) => (["published", "custom"].includes(design?.status) ? artworkUrl(design) : null);

const photoOf = (sku: any) => mockupOf({}, sku?.style ? [{ productStyleId: sku.style.productStyleId, imageKey: sku.style.imageKey, printAreas: sku.style.printAreas, colours: sku.colour ? [sku.colour] : [] }] : []);
// spots: where the shopper put their own pictures (printDetails)
const orderView = (order: any, windowDays: number, spots: Map<number, any>) => {
  const shipments = salesOnly(order).map(shipmentView);
  const items = order.items.map((i: any) => {
    const delivered = shipments.find((s: any) => s.itemIds.includes(i.orderItemId))?.deliveredAt;
    return {
      orderItemId: i.orderItemId, listingId: i.listingId, title: i.designTitleSnap, variant: json(i.variantSnap), status: i.status, price: Number(i.unitPrice), image: imageOf(i.listing?.design), ...photoOf(i.sku), spot: spots.get(i.orderItemId)?.spot || null,
      canCancel: ["confirmed", "pending_payment"].includes(i.status),
      canReturn: i.status === "delivered" && Boolean(delivered) && Date.now() - +new Date(delivered) <= windowDays * 86400000,
    };
  });
  return {
    number: order.number, placedAt: order.placedAt, status: order.derivedStatus, paymentMethod: order.paymentMethod, paymentStatus: order.paymentStatus,
    subtotal: Number(order.subtotal), discount: Number(order.discount), shippingFee: Number(order.shippingFee), codFee: Number(order.codFee), total: Number(order.grandTotal),
    dueOnDelivery: order.paymentMethod === "cod" ? codToCollect(order, order.items) : 0,
    address: json(order.shippingAddress), items, shipments,
    invoices: (order.invoices || []).map((i: any) => ({ number: i.number, total: Number(i.total), issuedAt: i.issuedAt })),
    returnDays: windowDays,
  };
};
const ownOrder = async (req: Req, customer: any) => {
  const m = pod(req.sequelize);
  const order = await m.Order.findOne({ where: { number: String(req.params.number), customerId: customer.customerId, isRemoved: false }, include: orderIncludes(m) });
  need(order, "Order not found", 404);
  return order;
};
const returnDays = async (sequelize: Sequelize) => Number((await getSettings(sequelize)).get("returns.windowDays"));

router.get("/orders", handle(async (req) => {
  const customer = await requireCustomer(req);
  const m = pod(req.sequelize);
  const [orders, days] = await Promise.all([m.Order.findAll({ where: { customerId: customer.customerId, isRemoved: false }, include: orderIncludes(m), order: [["orderId", "DESC"]], limit: 50 }), returnDays(req.sequelize)]);
  const spots = await spotsOf(req, orders);
  return { data: orders.map((o: any) => orderView(o, days, spots)) };
}));
router.get("/orders/:number", handle(async (req) => {
  const customer = await requireCustomer(req);
  return { data: await oneOrder(req, customer) };
}));

const itemIdsOf = (value: unknown): number[] => {
  const ids = Array.isArray(value) ? [...new Set(value.map(Number))].filter((id) => Number.isInteger(id) && id > 0) : [];
  need(ids.length && ids.length <= 100, "Choose at least one item");
  return ids;
};
router.post("/orders/:number/cancel", limit(20), handle(async (req) => {
  const customer = await requireCustomer(req);
  const order = await ownOrder(req, customer);
  const itemIds = itemIdsOf(req.body?.itemIds);
  need(itemIds.every((id) => order.items.some((i: any) => i.orderItemId === id && ["confirmed", "pending_payment"].includes(i.status))), "Printing has started, so this can't be cancelled here. Please contact us.");
  await cancelUnits(req.sequelize, order.orderId, itemIds, { actorType: "customer", actorId: customer.customerId, reason: text(req.body.reason, 200) || "cancelled by customer" });
  return { data: await oneOrder(req, customer) };
}));

// Sizes one item can be swapped for: same price and in stock.
router.get("/orders/:number/items/:id/sizes", handle(async (req) => {
  const customer = await requireCustomer(req);
  const order = await ownOrder(req, customer);
  need(order.items.some((i: any) => i.orderItemId === Number(req.params.id)), "Item not found", 404);
  const options = await exchangeOptions(req.sequelize, Number(req.params.id));
  return { data: options.map((o: any) => ({ skuId: o.skuId, size: o.size })) };
}));

const PHOTO_KEY = /^media\/[a-f0-9]{64}\.(png|jpg|webp)$/;
router.post("/returns/photos", ...photoBody, handle(async (req) => ({ status: 201, data: { key: saveMedia(req.body).key } })));

// POST /store/orders/:number/returns { items: [{ orderItemId, reason, photoKeys?, exchangeSkuId? }] }
router.post("/orders/:number/returns", limit(10), handle(async (req) => {
  const customer = await requireCustomer(req);
  const order = await ownOrder(req, customer);
  const lines = Array.isArray(req.body?.items) ? req.body.items : [];
  need(lines.length && lines.length <= 50, "Choose at least one item to return");
  const clean = lines.map((l: any) => {
    const reason = String(l?.reason);
    const photoKeys = Array.isArray(l?.photoKeys) ? l.photoKeys.map(String).filter((k: string) => PHOTO_KEY.test(k)).slice(0, 5) : [];
    need(reason !== "size_exchange" || Number(l.exchangeSkuId), "Choose the new size");
    return { orderItemId: Number(l?.orderItemId) || 0, reason, photoKeys, exchangeSkuId: reason === "size_exchange" ? Number(l.exchangeSkuId) : null };
  });
  need(new Set(clean.map((l: any) => l.orderItemId)).size === clean.length, "Each item can be returned once");
  await createReturn(req.sequelize, order.orderId, clean, { type: "customer", id: customer.customerId });
  return { status: 201, data: await oneOrder(req, customer) };
}));

// POST /store/track { number, phone }: no sign-in, so only status, item names and city. The same answer for a wrong number or phone.
router.post("/track", limit(10), handle(async (req) => {
  const m = pod(req.sequelize);
  const order = await m.Order.findOne({ where: { number: text(req.body?.number, 30).toUpperCase(), verifiedPhone: normalisePhone(req.body?.phone), isRemoved: false }, include: orderIncludes(m) });
  need(order, "We can't find an order with that number and phone.", 404);
  return {
    data: {
      number: order.number, placedAt: order.placedAt, status: order.derivedStatus, city: json(order.shippingAddress)?.city || null,
      items: order.items.filter((i: any) => !COUNTS_AS_CANCELLED.has(i.status) || order.derivedStatus === "cancelled").map((i: any) => ({ title: i.designTitleSnap, productType: json(i.variantSnap)?.productType, status: i.status })),
      shipments: salesOnly(order).map(shipmentView).map(({ itemIds, ...s }: any) => s),
    },
  };
}));

export default router;
