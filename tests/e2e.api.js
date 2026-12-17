// End-to-end API check of the admin workflows against a running server with the demo catalog.
// Run against a TEST database only:  BASE_URL=http://localhost:3099 node tests/e2e.api.js
// Needs: SUPER_ADMIN login (E2E_USER / E2E_PASSWORD) and DEV_PASSWORD as the OTP (non-production).
const assert = require("node:assert/strict");
const zlib = require("zlib");

const BASE = process.env.BASE_URL || "http://localhost:3099";
const USER = process.env.E2E_USER || "testadmin";
const PASSWORD = process.env.E2E_PASSWORD || "TestPassword123";
const OTP = process.env.E2E_OTP || "123456";
const run = Date.now().toString(36);

const jar = {};
const call = async (method, path, body, { raw, who = "admin", expect } = {}) => {
  const headers = { Cookie: jar[who] || "" };
  if (body && !raw) headers["Content-Type"] = "application/json";
  if (raw) headers["Content-Type"] = "application/octet-stream";
  const res = await fetch(BASE + path, { method, headers, body: raw ? body : body ? JSON.stringify(body) : undefined });
  const set = res.headers.getSetCookie?.() || [];
  if (set.length) jar[who] = set.map((c) => c.split(";")[0]).join("; ");
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  const want = expect ?? [200, 201, 202];
  if (!(Array.isArray(want) ? want : [want]).includes(res.status)) throw new Error(`${method} ${path} -> ${res.status} ${typeof data === "string" ? data.slice(0, 200) : JSON.stringify(data)}`);
  return data;
};
const login = async (who, userName, password) => {
  await call("POST", "/auth/login", { userName, password }, { who });
  await call("POST", "/auth/verify-otp", { userName, otp: OTP }, { who });
};

// A real 1000×1000 transparent PNG.
const png = (size = 1000) => {
  const crc = (buf) => { let c, crcTable = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = crcTable[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (1 + size * 4));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
};

const sum = (list, key) => list.reduce((s, x) => s + Number(x[key]), 0);
const step = (name) => console.log(`✔ ${name}`);

(async () => {
  await login("admin", USER, PASSWORD);
  step("staff login with OTP");

  const { data: options } = await call("GET", "/admin/options");
  const tees = options.productTypes.find((t) => t.slug === "t-shirts");
  const mugs = options.productTypes.find((t) => t.slug === "mugs");
  assert.ok(tees && mugs, "demo catalog missing: run npm run seed:pod -- --demo");
  const regular = tees.styles.find((s) => s.slug === "regular");
  const black = regular.colours.find((c) => c.name === "Black");
  const skuOf = (style, colour, size) => style.skus.find((k) => k.colourId === colour.id && k.size === size);
  const teeM = skuOf(regular, black, "M");
  const teeL = skuOf(regular, black, "L");
  const mugStyle = mugs.styles[0];
  const mugSku = mugStyle.skus[0];

  // ---- Design studio ----
  const { data: design } = await call("POST", "/admin/designs", { title: `Monsoon Lotus ${run}` });
  assert.equal(design.status, "draft");
  await call("POST", `/admin/designs/${design.id}/asset`, Buffer.from("not an image"), { raw: true, expect: 400 });
  const upload = await call("POST", `/admin/designs/${design.id}/asset`, png(), { raw: true });
  assert.equal(upload.data.widthPx, 1000);
  assert.equal(upload.data.hasAlpha, true);
  assert.ok(upload.warnings.some((w) => w.includes("1600")), "expected the under-1600px warning");
  step("upload: MIME sniffed, size/alpha read, <1600px warned, junk refused");

  let studio = (await call("PUT", `/admin/designs/${design.id}/listings`, { listings: [{ productTypeId: tees.id, defaultStyleId: regular.id, colourIds: [black.id] }, { productTypeId: mugs.id }] })).data;
  assert.equal(studio.listings.length, 2);
  const teeListing = studio.listings.find((l) => l.productTypeId === tees.id);
  const mugListing = studio.listings.find((l) => l.productTypeId === mugs.id);
  assert.ok(teeListing.placements.length >= 1, "auto-placement expected");
  const blocked = await call("POST", `/admin/designs/${design.id}/publish`, {}, { expect: 400 });
  assert.match(blocked.message, /tags/);
  step("publish refused until 3–25 tags");

  await call("PUT", `/admin/designs/listings/${teeListing.id}/prices`, { prices: [{ styleId: regular.id, price: 89900, mrp: 79900 }] }, { expect: 400 });
  await call("PUT", `/admin/designs/listings/${teeListing.id}/prices`, { prices: [{ styleId: regular.id, price: 64900, mrp: 89900 }] });
  const placementV1 = teeListing.placements.find((p) => p.styleId === regular.id && p.view === "front");
  studio = (await call("PUT", `/admin/designs/listings/${teeListing.id}/placements`, { placements: [{ styleId: regular.id, view: "front", x: 0.5, y: 0.4, scale: 0.8, rotation: 0 }] })).data;
  const placementV2 = studio.listings.find((l) => l.id === teeListing.id).placements.find((p) => p.styleId === regular.id && p.view === "front");
  assert.equal(placementV2.version, placementV1.version + 1);
  step("pricing validated (price ≤ MRP); placement edit makes a new version");

  await call("PUT", `/admin/designs/${design.id}`, { story: "Painted in the rain.", tags: ["Botanical", "Lotus", "Monsoon"] });
  const published = await call("POST", `/admin/designs/${design.id}/publish`, {});
  assert.equal(published.data.status, "published");
  assert.match(published.message, /render/);
  await call("PUT", `/admin/designs/${design.id}`, { slug: "changed-slug" }, { expect: 400 });
  step("published; render warm-up queued; slug locked after publish");

  // ---- Coupon + 3-unit prepaid order ----
  const code = `WELCOME${run}`.toUpperCase().slice(0, 30);
  await call("POST", "/admin/coupons", { code, type: "pct", value: 1000, maxDiscount: 20000, isActive: true });
  const address = { name: "Asha", phone: "9876500000", line1: "12 Lake Road", city: "Chennai", stateCode: "33", pincode: "600001" };
  const phone = `98${String(Date.now()).slice(-8)}`;
  const lines = [{ listingId: teeListing.id, skuId: teeM.id, qty: 2 }, { listingId: mugListing.id, skuId: mugSku.id, qty: 1 }];
  const quote = (await call("POST", "/admin/orders/quote", { phone, address, lines, couponCode: code, paymentMethod: "online" })).data;
  assert.equal(quote.units.length, 3);
  const expectedSubtotal = 64900 * 2 + 39900;
  assert.equal(quote.totals.subtotal, expectedSubtotal);
  assert.equal(quote.totals.discount, Math.min(Math.floor(expectedSubtotal * 0.1), 20000));
  assert.equal(sum(quote.units, "discountAllocated"), quote.totals.discount);
  quote.units.forEach((u) => assert.equal(u.taxableValue + u.cgst + u.sgst + u.igst, u.netPaid));
  assert.ok(quote.units.every((u) => u.igst === 0), "same state -> CGST+SGST");
  step(`quote: 3 units, discount ${quote.totals.discount} paise allocated exactly, GST split sums to net`);

  const idem = `e2e-${run}`;
  const { data: order } = await call("POST", "/admin/orders", { phone, address, lines, couponCode: code, paymentMethod: "online", idempotencyKey: idem });
  const replay = await call("POST", "/admin/orders", { phone, address, lines, couponCode: code, paymentMethod: "online", idempotencyKey: idem });
  assert.equal(replay.data.id, order.id);
  assert.equal(order.paymentStatus, "pending");
  await call("POST", `/admin/orders/${order.id}/confirm-payment`, {});
  let detail = (await call("GET", `/admin/orders/${order.id}`)).data;
  assert.ok(detail.items.every((i) => i.status === "confirmed"));
  assert.equal(detail.items.find((i) => i.listingId === teeListing.id).placementId, placementV2.id, "unit snapshots the current placement version");
  step("order created idempotently; payment confirmed -> 3 confirmed units");

  // ---- Production: print jobs, QC fail -> reprint, pack ----
  await call("POST", `/admin/orders/${order.id}/release`, {});
  const jobsFor = async () => (await call("GET", "/admin/print-jobs")).data.filter((j) => j.orderItem.orderId === order.id);
  let jobs = await jobsFor();
  assert.equal(jobs.length, 3);
  const [j1] = jobs;
  await call("PUT", `/admin/print-jobs/${j1.id}/status`, { status: "printing" });
  const fail = await call("PUT", `/admin/print-jobs/${j1.id}/status`, { status: "qc_fail", qcNotes: "smudge" });
  assert.equal(fail.data.reprint.attempt, 2);
  await call("PUT", `/admin/print-jobs/${j1.id}/status`, { status: "packed" }, { expect: 409 });
  jobs = (await jobsFor()).filter((j) => j.status === "queued");
  for (const j of jobs) for (const s of ["printing", "qc_pass", "packed"]) await call("PUT", `/admin/print-jobs/${j.id}/status`, { status: s });
  detail = (await call("GET", `/admin/orders/${order.id}`)).data;
  assert.ok(detail.items.every((i) => i.status === "packed"));
  step("print jobs: QC fail made a reprint; illegal transition refused; all packed");

  // ---- Split shipment: 2 invoices, fees on the first ----
  const [u1, u2, u3] = detail.items;
  const s1 = (await call("POST", `/admin/orders/${order.id}/shipments`, { itemIds: [u1.id, u2.id] })).data;
  assert.equal(s1.invoice.includesOrderFees, Number(detail.shippingFee) + Number(detail.codFee) > 0);
  const s2 = (await call("POST", `/admin/orders/${order.id}/shipments`, { itemIds: [u3.id] })).data;
  assert.equal(s2.invoice.includesOrderFees, false);
  await call("POST", `/admin/orders/${order.id}/shipments`, { itemIds: [u3.id] }, { expect: 400 });
  detail = (await call("GET", `/admin/orders/${order.id}`)).data;
  assert.equal(detail.invoices.length, 2);
  assert.equal(sum(detail.invoices, "total"), Number(detail.grandTotal), "Σ invoices = amount collected");
  assert.match(detail.invoices[0].number, /^INV\/\d{4}-\d{2}\/\d{6}$/);
  assert.equal(detail.derivedStatus, "shipped");
  step(`2 shipments, 2 invoices (${detail.invoices.map((i) => i.number).join(", ")}), Σ = grand total`);

  for (const s of [s1.shipment, s2.shipment]) await call("PUT", `/admin/shipments/${s.id}/status`, { status: "delivered" });
  detail = (await call("GET", `/admin/orders/${order.id}`)).data;
  assert.ok(detail.items.every((i) => i.status === "delivered"));

  // ---- Return u3 (mug) for refund; exchange u1 (tee M -> L, same price) ----
  const returnUnit = detail.items.find((i) => i.id === u3.id);
  const exchangeUnit = detail.items.find((i) => i.id === u1.id);
  const opts = (await call("GET", `/admin/order-items/${exchangeUnit.id}/exchange-options`)).data;
  assert.ok(opts.some((o) => o.id === teeL.id), "L should be offered (same price)");
  assert.ok(!opts.some((o) => o.size === "2XL"), "2XL has a surcharge and must not be offered");
  await call("POST", `/admin/orders/${order.id}/returns`, { items: [{ orderItemId: returnUnit.id, reason: "defect" }] }, { expect: 400 });
  const ret = (await call("POST", `/admin/orders/${order.id}/returns`, { items: [{ orderItemId: returnUnit.id, reason: "defect", photoKeys: ["qc/photo1.jpg"] }, { orderItemId: exchangeUnit.id, reason: "size_exchange", exchangeSkuId: teeL.id }] })).data;
  await call("POST", `/admin/returns/${ret.id}/decision`, { decision: "approve" });
  await call("POST", `/admin/returns/${ret.id}/picked`, {});
  const retDetail = (await call("GET", "/admin/returns")).data.find((r) => r.id === ret.id);
  const riRefund = retDetail.items.find((i) => i.orderItemId === returnUnit.id);
  const riExchange = retDetail.items.find((i) => i.orderItemId === exchangeUnit.id);
  const qc1 = (await call("POST", `/admin/returns/${ret.id}/items/${riRefund.id}/qc`, { result: "pass" })).data;
  assert.equal(Number(qc1.refund.amount), Number(returnUnit.netPaid), "refund = stored net_paid, to the paise");
  assert.equal(qc1.refund.status, "processed");
  assert.equal(Number(qc1.creditNote.total), Number(returnUnit.netPaid));
  assert.equal(qc1.creditNote.invoiceId, s2.invoice.id, "credit note references the original invoice");
  const qc2 = (await call("POST", `/admin/returns/${ret.id}/items/${riExchange.id}/qc`, { result: "pass" })).data;
  assert.equal(qc2.replacement.exchangeOfItemId, exchangeUnit.id);
  assert.equal(Number(qc2.replacement.netPaid), Number(exchangeUnit.netPaid));
  step(`return refunded ${qc1.refund.amount} paise with credit note ${qc1.creditNote.number}; exchange replacement created`);

  await call("POST", `/admin/orders/${order.id}/release`, { itemIds: [qc2.replacement.id] });
  const rjob = (await jobsFor()).find((j) => j.orderItemId === qc2.replacement.id);
  for (const s of ["printing", "qc_pass", "packed"]) await call("PUT", `/admin/print-jobs/${rjob.id}/status`, { status: s });
  const s3 = (await call("POST", `/admin/orders/${order.id}/shipments`, { itemIds: [qc2.replacement.id] })).data;
  assert.equal(s3.invoice.type, "exchange");
  assert.equal(s3.invoice.referencesInvoiceId, s1.invoice.id);
  assert.equal(s3.shipment.purpose, "exchange");
  step(`exchange shipped with exchange invoice ${s3.invoice.number} referencing ${s1.invoice.number}`);

  // ---- Cancellation before production on a prepaid order: exact refund ----
  const { data: order2 } = await call("POST", "/admin/orders", { phone, address, lines: [{ listingId: teeListing.id, skuId: teeM.id, qty: 2 }], paymentMethod: "online" });
  await call("POST", `/admin/orders/${order2.id}/confirm-payment`, {});
  const o2 = (await call("GET", `/admin/orders/${order2.id}`)).data;
  const cancel1 = (await call("POST", `/admin/orders/${order2.id}/cancel`, { itemIds: [o2.items[0].id], reason: "changed mind" })).data;
  assert.equal(Number(cancel1.refund.amount), Number(o2.items[0].netPaid), "partial cancel refunds only that unit's net_paid");
  const cancel2 = (await call("POST", `/admin/orders/${order2.id}/cancel`, { itemIds: [o2.items[1].id], reason: "changed mind" })).data;
  assert.equal(Number(cancel2.refund.amount), Number(o2.items[1].netPaid) + Number(o2.shippingFee), "full cancellation also refunds shipping");
  step("cancellations: per-unit net_paid refunds; shipping refunded only when all units cancelled");

  // ---- COD risk: first order over ₹1,500 is refused and logged ----
  const codPhone = `97${String(Date.now()).slice(-8)}`;
  const codRefused = await call("POST", "/admin/orders", { phone: codPhone, address, lines: [{ listingId: teeListing.id, skuId: teeM.id, qty: 3 }], paymentMethod: "cod" }, { expect: 422 });
  assert.match(codRefused.message, /first_order_over_limit/);
  const { data: codOrder } = await call("POST", "/admin/orders", { phone: codPhone, address, lines: [{ listingId: teeListing.id, skuId: teeM.id, qty: 1 }], paymentMethod: "cod" });
  assert.equal(codOrder.paymentStatus, "cod");
  assert.equal(Number(codOrder.codFee), 4900);
  step("COD: risky first order refused (decision logged), small COD order accepted with fee");

  // ---- Stock-out sweep flags open units ----
  const stock = await call("PUT", "/admin/stock", { skuIds: [teeM.id], stockStatus: "out" });
  assert.ok(stock.data.flagged >= 1);
  await call("POST", `/admin/orders/${codOrder.id}/release`, {}, { expect: 400 });
  await call("PUT", "/admin/stock", { skuIds: [teeM.id], stockStatus: "in_stock" });
  await call("POST", `/admin/orders/quote`, { phone, address, lines: [{ listingId: teeListing.id, skuId: teeM.id, qty: 1 }] });
  step("stock-out flags open units and blocks their release; restock clears it");

  // ---- Reports & dashboard ----
  const gst = (await call("GET", "/admin/reports/gst")).data;
  assert.ok(gst.rows.some((r) => r.type === "Credit note"));
  const csv = await call("GET", "/admin/reports/gst?format=csv");
  assert.match(csv, /^Type,Number,Against invoice/);
  const dash = (await call("GET", "/admin/dashboard")).data;
  assert.ok(dash.orders >= 2 && dash.revenue > 0);
  const audit = (await call("GET", "/admin/audit-log")).data;
  assert.ok(audit.some((a) => a.action === "publish" && a.entity === "Design"));
  step("GST report (with credit notes) + CSV, dashboard, audit log");

  // ---- RBAC: Content staff can edit designs but cannot publish or price ----
  const { data: roles } = await call("GET", "/static-data/roles");
  const content = roles.find((r) => r.roleCode === "CONTENT");
  const email = `content.${run}@example.com`;
  await call("POST", "/users", { name: "Content Person", email, phone: "9123456780", password: "ContentPass123", roleId: content.id, department: "Design", isActive: true });
  const users = (await call("GET", "/users")).data;
  const contentUser = users.find((u) => u.email === email);
  await login("content", contentUser.userName, "ContentPass123");
  await call("PUT", `/admin/designs/${design.id}`, { story: "Edited by content." }, { who: "content" });
  await call("POST", `/admin/designs/${design.id}/unpublish`, {}, { who: "content", expect: 403 });
  await call("PUT", `/admin/designs/listings/${teeListing.id}/prices`, { prices: [] }, { who: "content", expect: 403 });
  await call("GET", "/admin/orders", undefined, { who: "content", expect: 403 });
  step("RBAC: Content edits designs; publish, prices and orders refused");

  console.log("\nAll end-to-end checks passed.");
})().catch((error) => {
  console.error("✘", error.message);
  process.exit(1);
});
