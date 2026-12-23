// End-to-end API check of the admin workflows against a running server with the demo catalog.
// Run against a TEST database only:  BASE_URL=http://localhost:3099 node tests/e2e.api.ts
// Needs: SUPER_ADMIN login (E2E_USER / E2E_PASSWORD) and DEV_PASSWORD as the OTP (non-production).
import assert from "node:assert/strict";
import zlib from "zlib";

const BASE = process.env.BASE_URL || "http://localhost:3099";
const USER = process.env.E2E_USER || "testadmin";
const PASSWORD = process.env.E2E_PASSWORD || "TestPassword123";
const OTP = process.env.E2E_OTP || "123456";
const run = Date.now().toString(36);

const jar: Record<string, string> = {};
const call = async (method: string, path: string, body?: any, { raw, who = "admin", expect }: { raw?: boolean; who?: string; expect?: number | number[] } = {}): Promise<any> => {
  const headers: Record<string, string> = { Cookie: jar[who] || "" };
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
const login = async (who: string, userName: string, password: string) => {
  await call("POST", "/auth/login", { userName, password }, { who });
  await call("POST", "/auth/verify-otp", { userName, otp: OTP }, { who });
};

// A real 1000×1000 transparent PNG.
const png = (size = 1000) => {
  const crc = (buf: any) => { let c, crcTable = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = crcTable[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: any) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc(size * (1 + size * 4));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
};

const sum = (list: any, key: string) => list.reduce((s: any, x: any) => s + Number(x[key]), 0);
const step = (name: string) => console.log(`✔ ${name}`);

(async () => {
  await login("admin", USER, PASSWORD);
  step("staff login with OTP");

  const { data: options } = await call("GET", "/admin/options");
  const tees = options.productTypes.find((t: any) => t.slug === "t-shirts");
  const mugs = options.productTypes.find((t: any) => t.slug === "mugs");
  assert.ok(tees && mugs, "demo catalog missing: run npm run seed:pod -- --demo");
  const regular = tees.styles.find((s: any) => s.slug === "regular");
  const black = regular.colours.find((c: any) => c.name === "Black");
  const skuOf = (style: any, colour: any, size: string) => style.skus.find((k: any) => k.styleColourId === colour.styleColourId && k.size === size);
  const teeM = skuOf(regular, black, "M");
  const teeL = skuOf(regular, black, "L");
  const mugStyle = mugs.styles[0];
  const mugSku = mugStyle.skus[0];

  // ---- Design studio ----
  const { data: design } = await call("POST", "/admin/designs", { title: `Monsoon Lotus ${run}` });
  assert.equal(design.status, "draft");
  await call("POST", `/admin/designs/${design.designId}/asset`, Buffer.from("not an image"), { raw: true, expect: 400 });
  const upload = await call("POST", `/admin/designs/${design.designId}/asset`, png(), { raw: true });
  assert.equal(upload.data.widthPx, 1000);
  assert.equal(upload.data.hasAlpha, true);
  assert.ok(upload.warnings.some((w: any) => w.includes("1600")), "expected the under-1600px warning");
  step("upload: MIME sniffed, size/alpha read, <1600px warned, junk refused");

  let studio = (await call("PUT", `/admin/designs/${design.designId}/listings`, { listings: [{ productTypeId: tees.productTypeId, defaultProductStyleId: regular.productStyleId, styleColourIds: [black.styleColourId] }, { productTypeId: mugs.productTypeId }] })).data;
  assert.equal(studio.listings.length, 2);
  const teeListing = studio.listings.find((l: any) => l.productTypeId === tees.productTypeId);
  const mugListing = studio.listings.find((l: any) => l.productTypeId === mugs.productTypeId);
  assert.ok(teeListing.placements.length >= 1, "auto-placement expected");
  const blocked = await call("POST", `/admin/designs/${design.designId}/publish`, {}, { expect: 400 });
  assert.match(blocked.message, /tags/);
  step("publish refused until 3–25 tags");

  await call("PUT", `/admin/designs/listings/${teeListing.listingId}/prices`, { prices: [{ productStyleId: regular.productStyleId, price: 89900, mrp: 79900 }] }, { expect: 400 });
  await call("PUT", `/admin/designs/listings/${teeListing.listingId}/prices`, { prices: [{ productStyleId: regular.productStyleId, price: 64900, mrp: 89900 }] });
  const placementV1 = teeListing.placements.find((p: any) => p.productStyleId === regular.productStyleId && p.view === "front");
  studio = (await call("PUT", `/admin/designs/listings/${teeListing.listingId}/placements`, { placements: [{ productStyleId: regular.productStyleId, view: "front", x: 0.5, y: 0.4, scale: 0.8, rotation: 0 }] })).data;
  const placementV2 = studio.listings.find((l: any) => l.listingId === teeListing.listingId).placements.find((p: any) => p.productStyleId === regular.productStyleId && p.view === "front");
  assert.equal(placementV2.version, placementV1.version + 1);
  step("pricing validated (price ≤ MRP); placement edit makes a new version");

  await call("PUT", `/admin/designs/${design.designId}`, { story: "Painted in the rain.", tags: ["Botanical", "Lotus", "Monsoon"] });
  const published = await call("POST", `/admin/designs/${design.designId}/publish`, {});
  assert.equal(published.data.status, "published");
  assert.match(published.message, /render/);
  await call("PUT", `/admin/designs/${design.designId}`, { slug: "changed-slug" }, { expect: 400 });
  step("published; render warm-up queued; slug locked after publish");

  // ---- Coupon + 3-unit prepaid order ----
  const code = `WELCOME${run}`.toUpperCase().slice(0, 30);
  await call("POST", "/admin/coupons", { code, type: "pct", value: 1000, maxDiscount: 20000, isActive: true });
  const address = { name: "Asha", phone: "9876500000", line1: "12 Lake Road", city: "Chennai", stateCode: "33", pincode: "600001" };
  const phone = `98${String(Date.now()).slice(-8)}`;
  const lines = [{ listingId: teeListing.listingId, skuId: teeM.skuId, qty: 2 }, { listingId: mugListing.listingId, skuId: mugSku.skuId, qty: 1 }];
  const quote = (await call("POST", "/admin/orders/quote", { phone, address, lines, couponCode: code, paymentMethod: "online" })).data;
  assert.equal(quote.units.length, 3);
  const expectedSubtotal = 64900 * 2 + 39900;
  assert.equal(quote.totals.subtotal, expectedSubtotal);
  assert.equal(quote.totals.discount, Math.min(Math.floor(expectedSubtotal * 0.1), 20000));
  assert.equal(sum(quote.units, "discountAllocated"), quote.totals.discount);
  quote.units.forEach((u: any) => assert.equal(u.taxableValue + u.cgst + u.sgst + u.igst, u.netPaid));
  assert.ok(quote.units.every((u: any) => u.igst === 0), "same state -> CGST+SGST");
  step(`quote: 3 units, discount ${quote.totals.discount} paise allocated exactly, GST split sums to net`);

  const idem = `e2e-${run}`;
  const { data: order } = await call("POST", "/admin/orders", { phone, address, lines, couponCode: code, paymentMethod: "online", idempotencyKey: idem });
  const replay = await call("POST", "/admin/orders", { phone, address, lines, couponCode: code, paymentMethod: "online", idempotencyKey: idem });
  assert.equal(replay.data.orderId, order.orderId);
  assert.equal(order.paymentStatus, "pending");

  // ---- Shipping company assignment: only once paid, only once, only an active company ----
  const listed = async (id: number) => (await call("GET", "/admin/orders?limit=1000")).data.find((o: any) => o.orderId === id);
  await call("POST", "/admin/shipping-companies", { name: `Bad ${run}`, trackingUrlTemplate: "javascript:alert(1)//{awb}" }, { expect: 400 });
  await call("POST", "/admin/shipping-companies", { name: `Bad ${run}`, trackingUrlTemplate: "https://track.example/find" }, { expect: 400 });
  const { data: company } = await call("POST", "/admin/shipping-companies", { name: `Test Express ${run}`, contactPhone: "9000000000", trackingUrlTemplate: "https://track.example/find?awb={awb}", isActive: true });
  const { data: closedCompany } = await call("POST", "/admin/shipping-companies", { name: `Closed Express ${run}`, isActive: false });
  await call("POST", "/admin/shipping-companies", { name: `Test Express ${run}` }, { expect: 400 });
  const choices = (await call("GET", "/admin/shipping-companies/options")).data.map((c: any) => c.shippingCompanyId);
  assert.ok(choices.includes(company.shippingCompanyId) && !choices.includes(closedCompany.shippingCompanyId), "only active companies are offered");
  const awbOf = (n: string | number) => `T${run}-${n}`.toUpperCase();
  const details = (n: string | number, more = {}) => ({ shippingCompanyId: company.shippingCompanyId, awb: awbOf(n), shippingCharge: 6500, shipmentDate: "2026-12-22", expectedDeliveryDate: "2026-12-27", ...more });
  const assign = (id: number, body: any, expect: number) => call("POST", `/admin/orders/${id}/shipment`, body, { expect });
  assert.equal((await listed(order.orderId)).shippingStatus, null);
  assert.match((await assign(order.orderId, details(0), 409)).message, /not paid/);
  await assign(99999999, details(0), 404);
  await call("POST", `/admin/orders/${order.orderId}/confirm-payment`, {});
  assert.equal((await listed(order.orderId)).shippingStatus, "pending_shipment");
  assert.equal((await call("GET", `/admin/orders/${order.orderId}`)).data.shipments.length, 0, "paying does not create a shipment");
  assert.match((await assign(order.orderId, details(0, { shippingCompanyId: closedCompany.shippingCompanyId }), 400)).message, /inactive/);
  await assign(order.orderId, details(0, { shippingCompanyId: 99999999 }), 404);
  for (const bad of [{ awb: "" }, { awb: "a b!" }, { shippingCharge: -1 }, { shippingCharge: "" }, { shipmentDate: "2026-02-30" }, { expectedDeliveryDate: "2026-12-21" }]) await assign(order.orderId, details(0, bad), 400);
  const race = await Promise.all(Array.from({ length: 8 }, (_, i) => fetch(`${BASE}/admin/orders/${order.orderId}/shipment`, { method: "POST", headers: { Cookie: jar.admin, "Content-Type": "application/json" }, body: JSON.stringify(details(`R${i}`)) }).then((x) => x.status)));
  assert.deepEqual(race.sort(), [201, 409, 409, 409, 409, 409, 409, 409], "8 requests at once make one shipment");
  let shipped = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.equal(shipped.shipments.length, 1);
  const shipment = shipped.shipments[0];
  assert.equal(shipment.status, "created");
  assert.equal(shipment.items.length, 3);
  assert.equal(shipment.tracking.length, 1, "initial tracking entry");
  assert.equal(shipment.company.name, company.name);
  assert.equal(shipment.trackingUrl, `https://track.example/find?awb=${shipment.awb}`);
  assert.deepEqual([shipped.paymentStatus, shipped.derivedStatus, shipped.shippingStatus, shipped.invoices.length], ["paid", "confirmed", "created", 0], "payment, order and shipping status stay separate; no invoice before dispatch");
  assert.equal(shipped.assignBlocked, `This order already has a shipment (AWB ${shipment.awb})`);
  const move = (id: number, status: string, expect = 200) => call("PUT", `/admin/shipments/${id}/status`, { status }, { expect });
  assert.match((await move(shipment.shipmentId, "ready_for_pickup", 409)).message, /3 of 3 items are not packed/);
  await move(shipment.shipmentId, "shipped", 409);
  await move(shipment.shipmentId, "delivered", 409);
  await move(shipment.shipmentId, "cancelled", 400);
  await call("PUT", `/admin/shipments/${shipment.shipmentId}`, { awb: awbOf("FIXED"), expectedDeliveryDate: "2026-12-28" });
  shipped = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.match(shipped.shipments[0].tracking[0].note, /AWB: .* to .*FIXED; Expected delivery: 27 Dec 2026 to 28 Dec 2026/);
  step("shipping company assigned once (8 at the same time -> 1 shipment), refused when unpaid, inactive, unknown or invalid");

  let detail = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.ok(detail.items.every((i: any) => i.status === "confirmed"));
  assert.equal(detail.items.find((i: any) => i.listingId === teeListing.listingId).placementId, placementV2.placementId, "unit snapshots the current placement version");
  step("order created idempotently; payment confirmed -> 3 confirmed units");

  // ---- Production: print jobs, QC fail -> reprint, pack ----
  await call("POST", `/admin/orders/${order.orderId}/release`, {});
  const jobsFor = async () => (await call("GET", "/admin/print-jobs")).data.filter((j: any) => j.orderItem.orderId === order.orderId);
  let jobs = await jobsFor();
  assert.equal(jobs.length, 3);
  const [j1] = jobs;
  await call("PUT", `/admin/print-jobs/${j1.printJobId}/status`, { status: "printing" });
  const fail = await call("PUT", `/admin/print-jobs/${j1.printJobId}/status`, { status: "qc_fail", qcNotes: "smudge" });
  assert.equal(fail.data.reprint.attempt, 2);
  await call("PUT", `/admin/print-jobs/${j1.printJobId}/status`, { status: "packed" }, { expect: 409 });
  jobs = (await jobsFor()).filter((j: any) => j.status === "queued");
  for (const j of jobs) for (const s of ["printing", "qc_pass", "packed"]) await call("PUT", `/admin/print-jobs/${j.printJobId}/status`, { status: s });
  detail = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.ok(detail.items.every((i: any) => i.status === "packed"));
  step("print jobs: QC fail made a reprint; illegal transition refused; all packed");

  // ---- Dispatch: one shipment, one invoice ----
  const [u1, , u3] = detail.items;
  assert.match((await call("POST", `/admin/orders/${order.orderId}/shipments`, { itemIds: [u1.orderItemId] }, { expect: 400 })).message, /Assign a shipping company/);
  await move(shipment.shipmentId, "ready_for_pickup");
  const s1 = (await move(shipment.shipmentId, "shipped")).data;
  assert.equal(s1.invoice.includesOrderFees, Number(detail.shippingFee) + Number(detail.codFee) > 0);
  await move(shipment.shipmentId, "shipped", 409);
  await call("PUT", `/admin/shipments/${shipment.shipmentId}`, { awb: awbOf("LATE") }, { expect: 409 });
  await call("PUT", `/admin/shipments/${shipment.shipmentId}`, { expectedDeliveryDate: "2026-12-30" });
  detail = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.equal(detail.invoices.length, 1);
  assert.equal(sum(detail.invoices, "total"), Number(detail.grandTotal), "invoice = amount collected");
  assert.match(detail.invoices[0].number, /^INV\/\d{4}-\d{2}\/\d{6}$/);
  assert.equal(detail.derivedStatus, "shipped");
  await move(shipment.shipmentId, "out_for_delivery");
  await move(shipment.shipmentId, "failed_delivery");
  assert.equal((await listed(order.orderId)).derivedStatus, "out_for_delivery", "a failed delivery is a shipping status, not an order status");
  await move(shipment.shipmentId, "out_for_delivery");
  await move(shipment.shipmentId, "delivered");
  await move(shipment.shipmentId, "returned", 409);
  assert.equal((await listed(order.orderId)).shippingStatus, "delivered");
  step(`1 shipment, 1 invoice (${detail.invoices[0].number}) = grand total; failed delivery then delivered`);

  detail = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.ok(detail.items.every((i: any) => i.status === "delivered"));

  // ---- Return u3 (mug) for refund; exchange u1 (tee M -> L, same price) ----
  const returnUnit = detail.items.find((i: any) => i.orderItemId === u3.orderItemId);
  const exchangeUnit = detail.items.find((i: any) => i.orderItemId === u1.orderItemId);
  const opts = (await call("GET", `/admin/order-items/${exchangeUnit.orderItemId}/exchange-options`)).data;
  assert.ok(opts.some((o: any) => o.skuId === teeL.skuId), "L should be offered (same price)");
  assert.ok(!opts.some((o: any) => o.size === "2XL"), "2XL has a surcharge and must not be offered");
  await call("POST", `/admin/orders/${order.orderId}/returns`, { items: [{ orderItemId: returnUnit.orderItemId, reason: "defect" }] }, { expect: 400 });
  const ret = (await call("POST", `/admin/orders/${order.orderId}/returns`, { items: [{ orderItemId: returnUnit.orderItemId, reason: "defect", photoKeys: ["qc/photo1.jpg"] }, { orderItemId: exchangeUnit.orderItemId, reason: "size_exchange", exchangeSkuId: teeL.skuId }] })).data;
  await call("POST", `/admin/returns/${ret.returnRequestId}/decision`, { decision: "approve" });
  await call("POST", `/admin/returns/${ret.returnRequestId}/picked`, {});
  const retDetail = (await call("GET", "/admin/returns")).data.find((r: any) => r.returnRequestId === ret.returnRequestId);
  const riRefund = retDetail.items.find((i: any) => i.orderItemId === returnUnit.orderItemId);
  const riExchange = retDetail.items.find((i: any) => i.orderItemId === exchangeUnit.orderItemId);
  const qc1 = (await call("POST", `/admin/returns/${ret.returnRequestId}/items/${riRefund.returnItemId}/qc`, { result: "pass" })).data;
  assert.equal(Number(qc1.refund.amount), Number(returnUnit.netPaid), "refund = stored net_paid, to the paise");
  assert.equal(qc1.refund.status, "processed");
  assert.equal(Number(qc1.creditNote.total), Number(returnUnit.netPaid));
  assert.equal(qc1.creditNote.invoiceId, s1.invoice.invoiceId, "credit note references the original invoice");
  const qc2 = (await call("POST", `/admin/returns/${ret.returnRequestId}/items/${riExchange.returnItemId}/qc`, { result: "pass" })).data;
  assert.equal(qc2.replacement.exchangeOfOrderItemId, exchangeUnit.orderItemId);
  assert.equal(Number(qc2.replacement.netPaid), Number(exchangeUnit.netPaid));
  step(`return refunded ${qc1.refund.amount} paise with credit note ${qc1.creditNote.number}; exchange replacement created`);

  await call("POST", `/admin/orders/${order.orderId}/release`, { itemIds: [qc2.replacement.orderItemId] });
  const rjob = (await jobsFor()).find((j: any) => j.orderItemId === qc2.replacement.orderItemId);
  for (const s of ["printing", "qc_pass", "packed"]) await call("PUT", `/admin/print-jobs/${rjob.printJobId}/status`, { status: s });
  const s3 = (await call("POST", `/admin/orders/${order.orderId}/shipments`, { itemIds: [qc2.replacement.orderItemId] })).data;
  assert.equal(s3.invoice.type, "exchange");
  assert.equal(s3.invoice.referencesInvoiceId, s1.invoice.invoiceId);
  assert.equal(s3.shipment.purpose, "exchange");
  detail = (await call("GET", `/admin/orders/${order.orderId}`)).data;
  assert.deepEqual(detail.shipments.map((x: any) => x.purpose).sort(), ["exchange", "return_pickup", "sale"], "pickup and exchange parcels sit beside the one sale shipment");
  assert.equal(detail.shippingStatus, "delivered");
  step(`exchange shipped with exchange invoice ${s3.invoice.number} referencing ${s1.invoice.number}`);

  // ---- Cancellation before production on a prepaid order: exact refund ----
  const { data: order2 } = await call("POST", "/admin/orders", { phone, address, lines: [{ listingId: teeListing.listingId, skuId: teeM.skuId, qty: 2 }], paymentMethod: "online" });
  await call("POST", `/admin/orders/${order2.orderId}/confirm-payment`, {});
  const o2 = (await call("GET", `/admin/orders/${order2.orderId}`)).data;
  const cancel1 = (await call("POST", `/admin/orders/${order2.orderId}/cancel`, { itemIds: [o2.items[0].orderItemId], reason: "changed mind" })).data;
  assert.equal(Number(cancel1.refund.amount), Number(o2.items[0].netPaid), "partial cancel refunds only that unit's net_paid");
  const cancel2 = (await call("POST", `/admin/orders/${order2.orderId}/cancel`, { itemIds: [o2.items[1].orderItemId], reason: "changed mind" })).data;
  assert.equal(Number(cancel2.refund.amount), Number(o2.items[1].netPaid) + Number(o2.shippingFee), "full cancellation also refunds shipping");
  step("cancellations: per-unit net_paid refunds; shipping refunded only when all units cancelled");

  // ---- COD risk: first order over ₹1,500 is refused and logged ----
  const codPhone = `97${String(Date.now()).slice(-8)}`;
  const codRefused = await call("POST", "/admin/orders", { phone: codPhone, address, lines: [{ listingId: teeListing.listingId, skuId: teeM.skuId, qty: 3 }], paymentMethod: "cod" }, { expect: 422 });
  assert.match(codRefused.message, /first_order_over_limit/);
  const { data: codOrder } = await call("POST", "/admin/orders", { phone: codPhone, address, lines: [{ listingId: teeListing.listingId, skuId: teeM.skuId, qty: 1 }], paymentMethod: "cod" });
  assert.equal(codOrder.paymentStatus, "cod");
  assert.equal(Number(codOrder.codFee), 4900);
  // COD is accepted when the order is placed, so it is ready for a shipping company straight away.
  assert.equal((await listed(codOrder.orderId)).shippingStatus, "pending_shipment");
  assert.match((await assign(codOrder.orderId, details("FIXED"), 409)).message, /AWB number is already used/);
  const codShipment = (await assign(codOrder.orderId, details("COD"), 201)).data;
  assert.equal(Number(codShipment.codAmount), Number(codOrder.grandTotal), "the courier collects the grand total");
  step("COD: risky first order refused (decision logged), small COD order accepted with fee");

  // ---- Stock-out sweep flags open units ----
  const stock = await call("PUT", "/admin/stock", { skuIds: [teeM.skuId], stockStatus: "out" });
  assert.ok(stock.data.flagged >= 1);
  await call("POST", `/admin/orders/${codOrder.orderId}/release`, {}, { expect: 400 });
  await call("PUT", "/admin/stock", { skuIds: [teeM.skuId], stockStatus: "in_stock" });
  await call("POST", `/admin/orders/quote`, { phone, address, lines: [{ listingId: teeListing.listingId, skuId: teeM.skuId, qty: 1 }] });
  step("stock-out flags open units and blocks their release; restock clears it");

  // ---- Shipping and cancellation / return to us ----
  const place = async (qty: number) => {
    const { data: o } = await call("POST", "/admin/orders", { phone, address, lines: [{ listingId: teeListing.listingId, skuId: teeM.skuId, qty }], paymentMethod: "online" });
    await call("POST", `/admin/orders/${o.orderId}/confirm-payment`, {});
    return (await call("GET", `/admin/orders/${o.orderId}`)).data;
  };
  const pack = async (id: number) => {
    await call("POST", `/admin/orders/${id}/release`, {});
    for (const j of (await call("GET", "/admin/print-jobs")).data.filter((x: any) => x.orderItem.orderId === id)) for (const st of ["printing", "qc_pass", "packed"]) await call("PUT", `/admin/print-jobs/${j.printJobId}/status`, { status: st });
  };
  const gone = await place(2);
  const goneShipment = (await assign(gone.orderId, details("CANCEL"), 201)).data;
  await call("POST", `/admin/orders/${gone.orderId}/cancel`, { itemIds: [gone.items[0].orderItemId], reason: "one less" });
  let after = (await call("GET", `/admin/orders/${gone.orderId}`)).data;
  assert.deepEqual([after.shippingStatus, after.shipments[0].items.length], ["created", 1], "a cancelled item leaves the shipment");
  const lastOne = await call("POST", `/admin/orders/${gone.orderId}/cancel`, { itemIds: [gone.items[1].orderItemId], reason: "all of it" });
  assert.match(lastOne.message, /shipment cancelled/);
  after = (await call("GET", `/admin/orders/${gone.orderId}`)).data;
  assert.deepEqual([after.shippingStatus, after.shipments[0].tracking[0].status], ["cancelled", "cancelled"]);
  await move(goneShipment.shipmentId, "shipped", 409);
  await assign(gone.orderId, details("AGAIN"), 409);
  const never = await place(1);
  await call("POST", `/admin/orders/${never.orderId}/cancel`, { itemIds: [never.items[0].orderItemId], reason: "no shipment yet" });
  assert.equal((await listed(never.orderId)).shippingStatus, "cancelled");
  assert.match((await assign(never.orderId, details("NEVER"), 409)).message, /cancelled and refunded/);
  const back = await place(1);
  await pack(back.orderId);
  const backShipment = (await assign(back.orderId, details("BACK"), 201)).data;
  await move(backShipment.shipmentId, "shipped");
  await move(backShipment.shipmentId, "failed_delivery");
  const returned = (await move(backShipment.shipmentId, "returned")).data;
  after = (await call("GET", `/admin/orders/${back.orderId}`)).data;
  assert.equal(Number(returned.refund.amount), Number(after.items[0].netPaid), "prepaid parcel back with us: refunded");
  assert.ok(returned.creditNote);
  assert.deepEqual([after.shippingStatus, after.derivedStatus, after.paymentStatus], ["returned", "refunded", "paid"]);
  step("cancelling items updates or cancels the shipment; a returned parcel is credited and refunded");

  // ---- Reports & dashboard ----
  const gst = (await call("GET", "/admin/reports/gst")).data;
  assert.ok(gst.rows.some((r: any) => r.type === "Credit note"));
  const csv = await call("GET", "/admin/reports/gst?format=csv");
  assert.match(csv, /^Type,Number,Against invoice/);
  const dash = (await call("GET", "/admin/dashboard")).data;
  assert.ok(dash.orders >= 2 && dash.revenue > 0);
  const audit = (await call("GET", "/admin/audit-log")).data;
  assert.ok(audit.some((a: any) => a.action === "publish" && a.entity === "Design"));
  step("GST report (with credit notes) + CSV, dashboard, audit log");

  // ---- Audit log: menu, IP, before/after, menus opened, sign-ins ----
  const publishEntry = audit.find((a: any) => a.action === "publish" && a.entity === "Design");
  assert.equal(publishEntry.menuRoute, "/catalog/designs");
  assert.ok(publishEntry.menuName && publishEntry.ip && publishEntry.staffName);
  const { data: tag } = await call("POST", "/admin/tags", { name: `Before ${run}`, slug: `before-${run}` });
  await call("PUT", `/admin/tags/${tag.tagId}`, { name: `After ${run}` });
  const [edit] = (await call("GET", "/admin/audit-log?entity=Tag&limit=1")).data;
  assert.deepEqual([edit.action, edit.before.name, edit.after.name], ["update", `Before ${run}`, `After ${run}`]);
  await call("POST", "/admin/activity", { path: `/orders/${back.orderId}` });
  await call("POST", "/admin/activity", { path: "/no-such-page" }, { expect: 404 });
  const { data: opens, modules } = await call("GET", "/admin/audit-log?type=opens&limit=1");
  assert.deepEqual([opens[0].action, opens[0].menuRoute, opens[0].after.path], ["open", "/orders", `/orders/${back.orderId}`]);
  const sales = modules.find((mod: any) => mod.label === "Sales");
  const salesLog = (await call("GET", `/admin/audit-log?module=${sales.key}`)).data;
  assert.ok(salesLog.length && salesLog.every((a: any) => ["/orders", "/fulfilment", "/returns", "/customers", "/coupons", "/shipping-companies", "/cart-tracking", "/wishlist-tracking"].includes(a.menuRoute)));
  assert.ok((await call("GET", "/admin/audit-log?module=signin")).data.some((a: any) => a.action === "login"));
  assert.equal((await call("GET", "/admin/audit-log?to=2000-01-01")).data.length, 0);
  step("audit log: menu, IP, before/after and module tabs, menus opened, sign-ins, dates");

  // ---- Store tracking: cart and wishlist changes are worked out from the whole list ----
  const storeVisitorId = crypto.randomUUID();
  const shop = (await call("GET", "/store/products")).data;
  const tee = shop.find((p: any) => p.productType.slug === "t-shirts"); // several sizes
  const product = (await call("GET", `/store/products/${tee.listingId}`)).data;
  const [skuA, skuB] = product.styles[0].skus;
  const cart = (items: any[]) => call("PUT", "/store/cart", { storeVisitorId, items });
  const mine = (rows: any[]) => rows.filter((r) => r.storeVisitorId === storeVisitorId);
  await cart([{ listingId: product.listingId, skuId: skuA.skuId, qty: 1 }]);
  await cart([{ listingId: product.listingId, skuId: skuA.skuId, qty: 1 }]); // same again: nothing to log
  await Promise.all([1, 2, 3].map(() => cart([{ listingId: product.listingId, skuId: skuA.skuId, qty: 3 }, { listingId: product.listingId, skuId: skuB.skuId, qty: 1 }])));
  await cart([{ listingId: product.listingId, skuId: skuA.skuId, qty: 3 }, { listingId: product.listingId, skuId: 999999, qty: 1 }]);
  const inCart = mine((await call("GET", "/admin/cart-tracking")).data);
  assert.deepEqual(inCart.map((r) => [r.qty, r.price, r.value]), [[3, skuA.price, skuA.price * 3]]);
  assert.deepEqual(mine((await call("GET", "/admin/cart-tracking/history")).data).map((r) => r.action).reverse(), ["cart_add", "cart_qty", "cart_add", "cart_remove"]);
  await call("PUT", "/store/wishlist", { storeVisitorId, listingIds: [product.listingId, 999999] });
  assert.equal(mine((await call("GET", "/admin/wishlist-tracking")).data).length, 1);
  await call("PUT", "/store/wishlist", { storeVisitorId, listingIds: [] });
  assert.equal(mine((await call("GET", "/admin/wishlist-tracking")).data).length, 0);
  assert.deepEqual(mine((await call("GET", "/admin/wishlist-tracking/history")).data).map((r) => r.action), ["wishlist_remove", "wishlist_add"]);
  await call("POST", "/store/events", { storeVisitorId, action: "page_view", path: `/product/${product.listingId}` });
  const seen = mine((await call("GET", "/admin/store-audit?area=product")).data);
  assert.ok(seen[0].product.includes(product.title) && seen[0].ip);
  await call("PUT", "/store/cart", { storeVisitorId: "me", items: [] }, { expect: 400 });
  await cart([{ listingId: product.listingId, skuId: skuA.skuId, qty: -1 }]).then(() => assert.fail("bad qty accepted"), (e) => assert.match(e.message, /-> 400/));
  await call("GET", "/admin/cart-tracking", undefined, { who: "nobody", expect: 401 });
  step("store tracking: cart, wishlist and page views, with bad input refused");

  // ---- RBAC: Content staff can edit designs but cannot publish or price ----
  const { data: roles } = await call("GET", "/static-data/roles");
  const content = roles.find((r: any) => r.roleCode === "CONTENT");
  const email = `content.${run}@example.com`;
  await call("POST", "/users", { name: "Content Person", email, phone: "9123456780", password: "ContentPass123", roleId: content.roleId, department: "Design", isActive: true });
  const users = (await call("GET", "/users")).data;
  const contentUser = users.find((u: any) => u.email === email);
  await login("content", contentUser.userName, "ContentPass123");
  await call("PUT", `/admin/designs/${design.designId}`, { story: "Edited by content." }, { who: "content" });
  await call("POST", `/admin/designs/${design.designId}/unpublish`, {}, { who: "content", expect: 403 });
  await call("PUT", `/admin/designs/listings/${teeListing.listingId}/prices`, { prices: [] }, { who: "content", expect: 403 });
  await call("GET", "/admin/orders", undefined, { who: "content", expect: 403 });
  await call("POST", `/admin/orders/${order2.orderId}/shipment`, details("RBAC"), { who: "content", expect: 403 });
  await call("GET", "/admin/shipping-companies", undefined, { who: "content", expect: 403 });
  step("RBAC: Content edits designs; publish, prices and orders refused");

  console.log("\nAll end-to-end checks passed.");
})().catch((error) => {
  console.error("✘", error.message);
  process.exit(1);
});
