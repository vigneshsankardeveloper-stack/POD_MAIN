// Fulfilment, shipping, invoices, credit notes, refunds, returns & exchanges, stock-outs, RTO stats.
// Rules: doc 03 F-24, F-37, F-41..F-48; doc 05 §5.4a; doc 04 §4.5b, §4.6, §4.10; doc 10 §10.8, §10.11.
const { Op } = require("sequelize");
const { pod } = require("../models/pod");
const { gstSplit } = require("./money");
const { assertTransition } = require("./stateMachines");
const { HttpError, need, getSettings, nextNumber, formatNumber } = require("./platform");
const { paymentProvider, courierProvider, messageSender } = require("./adapters");
const { encrypt } = require("../utils/encryptionAndDecryption");

const orders = () => require("./orders"); // lazy: orders.js requires this file too

// confirmed -> in_production, one print job per unit (F-40, F-41).
const releaseToProduction = async (sequelize, itemIds, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const items = await m.OrderItem.findAll({ where: { id: itemIds, status: "confirmed" }, transaction });
    need(items.length, "No confirmed items to release");
    const blocked = items.filter((i) => i.flag === "stock_out");
    need(!blocked.length, `Items ${blocked.map((i) => i.id).join(", ")} use an out-of-stock blank`);
    const partner = await m.PrintPartner.findOne({ where: { isActive: true, isRemoved: false }, order: [["id", "ASC"]], transaction });
    for (const item of items) {
      await m.PrintJob.create({ orderItemId: item.id, partnerId: partner?.id || null, attempt: 1, status: "queued", printFileKey: item.printFileKey }, { transaction });
    }
    await orders().transitionUnits(sequelize, items, "in_production", { actorType: actor.type, actorId: actor.id, reason: "released to production" }, transaction);
    return items.length;
  });
};

// Print job status (fulfilment partner / ops). qc_fail creates a reprint job; packed moves the unit to packed.
const updatePrintJob = async (sequelize, jobId, to, { qcNotes, qcPhotoKey } = {}, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const job = await m.PrintJob.findByPk(jobId, { transaction, lock: transaction.LOCK.UPDATE });
    need(job, "Print job not found", 404);
    if (actor.partnerId) need(job.partnerId === actor.partnerId, "This job belongs to another partner", 403);
    assertTransition("printJob", job.status, to);
    const item = await m.OrderItem.findByPk(job.orderItemId, { transaction });
    need(item.status === "in_production", `Unit is ${item.status}, not in production`);
    await job.update({ status: to, qcNotes: qcNotes ?? job.qcNotes, qcPhotoKey: qcPhotoKey ?? job.qcPhotoKey, completedAt: ["qc_fail", "packed"].includes(to) ? new Date() : job.completedAt }, { transaction });
    let reprint = null;
    if (to === "qc_fail") {
      reprint = await m.PrintJob.create({ orderItemId: job.orderItemId, partnerId: job.partnerId, attempt: job.attempt + 1, status: "queued", printFileKey: job.printFileKey, reprintOfJobId: job.id }, { transaction });
      await m.OrderItemEvent.create({ orderItemId: item.id, fromStatus: item.status, toStatus: item.status, actorType: actor.type, actorId: actor.id, reason: `QC failed: reprint attempt ${reprint.attempt}` }, { transaction });
    }
    if (to === "packed") await orders().transitionUnits(sequelize, [item], "packed", { actorType: actor.type, actorId: actor.id, reason: "QC passed, packed" }, transaction);
    return { job, reprint };
  });
};

// Ship-or-wait (doc 04 §4.5b): which packed units of an order are ready, and should we wait for the rest?
const shipmentAdvice = async (sequelize, orderId) => {
  const m = pod(sequelize);
  const settings = await getSettings(sequelize);
  const items = await m.OrderItem.findAll({ where: { orderId }, include: [{ model: m.OrderItemEvent, as: "events" }] });
  const shipped = new Set((await m.ShipmentItem.findAll({ include: [], where: { orderItemId: items.map((i) => i.id) }, raw: true })).map((r) => r.orderItemId));
  const packed = items.filter((i) => i.status === "packed" && !shipped.has(i.id));
  const pending = items.filter((i) => ["confirmed", "in_production"].includes(i.status));
  const firstPackedAt = packed.flatMap((i) => i.events.filter((e) => e.toStatus === "packed").map((e) => +e.at)).sort()[0];
  const windowMs = Number(settings.get("shipping.togetherWindowDays")) * 86400000;
  const waitExpired = firstPackedAt ? Date.now() - firstPackedAt > windowMs : false;
  return {
    packedItemIds: packed.map((i) => i.id),
    pendingItemIds: pending.map((i) => i.id),
    advice: !packed.length ? "nothing_packed" : !pending.length ? "ship_all" : waitExpired ? "ship_ready_now" : "wait_for_rest",
  };
};

// Dispatch: forward shipment + AWB + GST invoice at dispatch (F-37, F-43, doc 05 §5.4a).
// Fees go in full on the order's first forward-shipment invoice; COD collection follows the invoice.
const createShipment = async (sequelize, orderId, itemIds, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const order = await m.Order.findByPk(orderId, { transaction, lock: transaction.LOCK.UPDATE });
    need(order, "Order not found", 404);
    const items = await m.OrderItem.findAll({ where: { orderId, id: itemIds }, transaction });
    need(items.length && items.length === itemIds.length, "Some items are not part of this order");
    items.forEach((i) => need(i.status === "packed", `Item ${i.id} is ${i.status}; only packed items can ship`));
    const already = await m.ShipmentItem.findAll({ where: { orderItemId: itemIds }, include: [], raw: true, transaction });
    if (already.length) {
      const forward = await m.Shipment.count({ where: { id: already.map((a) => a.shipmentId), direction: "forward" }, transaction });
      need(!forward, "An item is already in a forward shipment");
    }
    const isExchange = items.every((i) => i.exchangeOfItemId);
    need(isExchange || items.every((i) => !i.exchangeOfItemId), "Ship exchange replacements separately from sale items");
    const settings = await getSettings(sequelize, transaction);
    const intraState = order.shipStateCode === String(settings.get("tax.brandStateCode"));
    const feesInvoiced = await m.Invoice.count({ where: { orderId, includesOrderFees: true }, transaction });
    const includesFees = !isExchange && !feesInvoiced && (Number(order.shippingFee) > 0 || Number(order.codFee) > 0);
    const unitsTotal = items.reduce((s, i) => s + Number(i.netPaid), 0);
    const feesTotal = includesFees ? Number(order.shippingFee) + Number(order.codFee) : 0;
    const codAmount = order.paymentMethod === "cod" && !isExchange ? unitsTotal + feesTotal : 0;

    const courier = await courierProvider.createShipment({ order, items, codAmount });
    const shipment = await m.Shipment.create({ orderId, direction: "forward", purpose: isExchange ? "exchange" : "sale", courier: courier.courier, awb: courier.awb, labelKey: courier.labelKey, status: "shipped", codAmount, eta: courier.eta, pickedUpAt: new Date() }, { transaction });
    await m.ShipmentItem.bulkCreate(items.map((i) => ({ shipmentId: shipment.id, orderItemId: i.id })), { transaction });
    await m.TrackingEvent.create({ shipmentId: shipment.id, status: "shipped", location: "Origin" }, { transaction });

    const lines = items.map((i) => ({
      orderItemId: i.id, lineType: "unit", description: `${i.designTitleSnap} ${i.variantSnap.productType} (${i.variantSnap.colour}, ${i.variantSnap.size})`,
      hsnSac: i.hsn, gstRateBp: i.gstRateBp, taxableValue: Number(i.taxableValue), cgst: Number(i.cgst), sgst: Number(i.sgst), igst: Number(i.igst), total: Number(i.netPaid),
    }));
    if (includesFees) {
      const feeRate = Number(settings.get("shipping.feeGstRateBp"));
      const feeLine = (lineType, description, amount) => ({ orderItemId: null, lineType, description, hsnSac: settings.get("shipping.feeSac"), gstRateBp: feeRate, ...gstSplit(amount, feeRate, intraState), total: amount });
      if (Number(order.shippingFee) > 0) lines.push(feeLine("shipping", "Shipping charges", Number(order.shippingFee)));
      if (Number(order.codFee) > 0) lines.push(feeLine("cod_fee", "Cash on delivery charges", Number(order.codFee)));
    }
    let referencesInvoiceId = null;
    if (isExchange) {
      const originalLine = await m.InvoiceLine.findOne({ where: { orderItemId: items[0].exchangeOfItemId }, transaction });
      referencesInvoiceId = originalLine?.invoiceId || null;
    }
    const { fy, value } = await nextNumber(sequelize, "invoice", transaction);
    const sum = (key) => lines.reduce((s, l) => s + l[key], 0);
    const invoice = await m.Invoice.create({
      number: formatNumber("INV", fy, value), fy, orderId, shipmentId: shipment.id, type: isExchange ? "exchange" : "sale", referencesInvoiceId,
      includesOrderFees: includesFees, placeOfSupply: order.shipStateCode, taxableTotal: sum("taxableValue"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), total: sum("total"),
    }, { transaction });
    await m.InvoiceLine.bulkCreate(lines.map((l) => ({ ...l, invoiceId: invoice.id })), { transaction });
    await orders().transitionUnits(sequelize, items, "shipped", { actorType: actor.type, actorId: actor.id, reason: `AWB ${courier.awb}` }, transaction);
    await messageSender.send(m, { recipientType: "customer", recipientId: order.customerId, channel: "sms", template: "shipped", payload: { orderNumber: order.number, awb: courier.awb } });
    return { shipment, invoice };
  });
};

// Courier status (webhook or staff): out_for_delivery / delivered / rto / rto_received.
const SHIPMENT_TO_UNIT = { out_for_delivery: "out_for_delivery", delivered: "delivered", rto: "rto", rto_received: "rto_received" };
const updateShipmentStatus = async (sequelize, shipmentId, status, { location } = {}, actor) => {
  const m = pod(sequelize);
  need(SHIPMENT_TO_UNIT[status] || status === "picked", "Unknown shipment status");
  return sequelize.transaction(async (transaction) => {
    const shipment = await m.Shipment.findByPk(shipmentId, { transaction, lock: transaction.LOCK.UPDATE });
    need(shipment, "Shipment not found", 404);
    const links = await m.ShipmentItem.findAll({ where: { shipmentId }, raw: true, transaction });
    const items = await m.OrderItem.findAll({ where: { id: links.map((l) => l.orderItemId) }, transaction });
    await m.TrackingEvent.create({ shipmentId, status, location: location || null }, { transaction });
    if (shipment.direction === "reverse") {
      await shipment.update({ status }, { transaction });
      return { shipment };
    }
    const to = SHIPMENT_TO_UNIT[status];
    const moving = items.filter((i) => i.status !== to);
    await orders().transitionUnits(sequelize, moving, to, { actorType: actor.type, actorId: actor.id, reason: `shipment ${shipment.awb}: ${status}` }, transaction);
    await shipment.update({ status, deliveredAt: status === "delivered" ? new Date() : shipment.deliveredAt }, { transaction });
    let creditNote = null;
    let refund = null;
    if (status === "rto_received") {
      // RTO: invoice reversed by a credit note; prepaid units are refunded, COD moves no money (doc 05 §5.4a).
      creditNote = await creditNoteFor(sequelize, items.map((i) => i.id), "rto", transaction, { includeFeeLines: true });
      const order = await m.Order.findByPk(shipment.orderId, { transaction });
      if (order.paymentStatus === "paid") refund = await createRefund(sequelize, { order, items, reason: "rto", actor }, transaction);
    }
    if (["delivered", "rto_received"].includes(status)) await recomputeRtoStats(sequelize, transaction, shipment.orderId);
    return { shipment, creditNote, refund };
  });
};

// Credit note against the original invoice, copying stored amounts (never recomputed).
const creditNoteFor = async (sequelize, itemIds, reason, transaction, { includeFeeLines = false } = {}) => {
  const m = pod(sequelize);
  const unitLines = await m.InvoiceLine.findAll({ where: { orderItemId: itemIds }, transaction });
  if (!unitLines.length) return null; // never invoiced: no credit note needed
  const byInvoice = {};
  unitLines.forEach((l) => (byInvoice[l.invoiceId] ||= []).push(l));
  const notes = [];
  for (const [invoiceId, lines] of Object.entries(byInvoice)) {
    const invoice = await m.Invoice.findByPk(invoiceId, { include: [{ model: m.InvoiceLine, as: "lines" }], transaction });
    let toCredit = [...lines];
    if (includeFeeLines && invoice.includesOrderFees) {
      const unitIdsOnInvoice = invoice.lines.filter((l) => l.lineType === "unit").map((l) => l.id);
      const coversAllUnits = unitIdsOnInvoice.every((id) => toCredit.some((l) => l.id === id));
      if (coversAllUnits) toCredit = toCredit.concat(invoice.lines.filter((l) => l.lineType !== "unit"));
    }
    const credited = await m.CreditNoteLine.findAll({ where: { invoiceLineId: toCredit.map((l) => l.id) }, raw: true, transaction });
    toCredit = toCredit.filter((l) => !credited.some((c) => c.invoiceLineId === l.id));
    if (!toCredit.length) continue;
    const { fy, value } = await nextNumber(sequelize, "credit_note", transaction);
    const sum = (key) => toCredit.reduce((s, l) => s + Number(l[key]), 0);
    const note = await m.CreditNote.create({ number: formatNumber("CN", fy, value), fy, invoiceId: Number(invoiceId), reason, taxableTotal: sum("taxableValue"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), total: sum("total") }, { transaction });
    await m.CreditNoteLine.bulkCreate(toCredit.map((l) => ({ creditNoteId: note.id, invoiceLineId: l.id, taxableValue: l.taxableValue, cgst: l.cgst, sgst: l.sgst, igst: l.igst, total: l.total })), { transaction });
    notes.push(note);
  }
  return notes.length === 1 ? notes[0] : notes.length ? notes : null;
};

// Refund = Σ stored net_paid of the units (+ extraAmount, e.g. shipping on full cancellation). Never recomputed.
// Online: gateway refund now. COD: bank/UPI refund stays pending until staff mark it paid.
const createRefund = async (sequelize, { order, items, extraAmount = 0, reason, bankDetails, actor }, transaction) => {
  const m = pod(sequelize);
  const amount = items.reduce((s, i) => s + Number(i.netPaid), 0) + Number(extraAmount);
  if (!amount) return null;
  const payment = order.paymentMethod === "online" ? await m.Payment.findOne({ where: { orderId: order.id, status: { [Op.in]: ["captured", "refunded"] } }, transaction }) : null;
  const refund = await m.Refund.create({
    orderId: order.id, paymentId: payment?.id || null, method: payment ? "gateway" : "bank_upi", amount, status: "pending", reason,
    bankDetailsEnc: bankDetails ? encrypt(JSON.stringify(bankDetails)) : null,
  }, { transaction });
  await m.RefundItem.bulkCreate(items.map((i) => ({ refundId: refund.id, orderItemId: i.id, amount: i.netPaid })), { transaction });
  if (payment) {
    const result = await paymentProvider.refund({ payment, amount });
    await refund.update({ status: "processed", gatewayRefundId: result.gatewayRefundId, processedAt: new Date() }, { transaction });
    await settleRefundedUnits(sequelize, items, actor, transaction);
  }
  await messageSender.send(m, { recipientType: "customer", recipientId: order.customerId, channel: "sms", template: payment ? "refund_done" : "refund_pending", payload: { orderNumber: order.number, amount } });
  return refund;
};

const settleRefundedUnits = async (sequelize, items, actor, transaction) => {
  for (const item of items) {
    await item.update({ refundedAmount: Number(item.refundedAmount) + Number(item.netPaid) }, { transaction });
    const to = item.status === "return_picked" || item.status === "cancelled" || item.status === "rto_received" ? "refunded" : null;
    if (to) await orders().transitionUnits(sequelize, [item], to, { actorType: actor.type, actorId: actor.id, reason: "refund processed" }, transaction);
  }
};

// Staff mark a COD bank/UPI refund as paid.
const markRefundProcessed = async (sequelize, refundId, reference, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const refund = await m.Refund.findByPk(refundId, { include: [{ model: m.RefundItem, as: "items" }], transaction, lock: transaction.LOCK.UPDATE });
    need(refund, "Refund not found", 404);
    need(refund.status === "pending", `Refund is already ${refund.status}`);
    await refund.update({ status: "processed", gatewayRefundId: reference || null, processedAt: new Date() }, { transaction });
    const items = await m.OrderItem.findAll({ where: { id: refund.items.map((i) => i.orderItemId) }, transaction });
    await settleRefundedUnits(sequelize, items, actor, transaction);
    return refund;
  });
};

// ---- Returns & exchanges (F-46, F-47, doc 04 §4.6) ----

const deliveredAt = async (m, itemId, transaction) => {
  const link = await m.ShipmentItem.findOne({ where: { orderItemId: itemId }, include: [], raw: true, transaction });
  if (!link) return null;
  const shipment = await m.Shipment.findByPk(link.shipmentId, { transaction });
  return shipment?.deliveredAt || null;
};

// Same-price, in-stock sizes of the same style and colour (MVP size exchange).
const exchangeOptions = async (sequelize, orderItemId) => {
  const m = pod(sequelize);
  const item = await m.OrderItem.findByPk(orderItemId, { include: [{ model: m.Sku, as: "sku" }] });
  need(item, "Item not found", 404);
  return m.Sku.findAll({
    where: { styleId: item.sku.styleId, colourId: item.sku.colourId, sizeSurcharge: item.sku.sizeSurcharge, stockStatus: { [Op.ne]: "out" }, isActive: true, isRemoved: false, id: { [Op.ne]: item.skuId } },
    attributes: ["id", "size", "skuCode", "stockStatus"],
  });
};

const createReturn = async (sequelize, orderId, lines, actor) => {
  const m = pod(sequelize);
  need(Array.isArray(lines) && lines.length, "Choose at least one item to return");
  const settings = await getSettings(sequelize);
  return sequelize.transaction(async (transaction) => {
    const order = await m.Order.findByPk(orderId, { transaction });
    need(order, "Order not found", 404);
    const items = await m.OrderItem.findAll({ where: { orderId, id: lines.map((l) => l.orderItemId) }, include: [{ model: m.Sku, as: "sku" }], transaction });
    need(items.length === lines.length, "Some items are not part of this order");
    const windowMs = Number(settings.get("returns.windowDays")) * 86400000;
    for (const line of lines) {
      const item = items.find((i) => i.id === Number(line.orderItemId));
      need(item.status === "delivered", `Item ${item.id} is ${item.status}; only delivered items can be returned`);
      const at = await deliveredAt(m, item.id, transaction);
      need(at && Date.now() - +at <= windowMs, `Item ${item.id} is outside the ${settings.get("returns.windowDays")}-day return window`);
      need(["defect", "wrong_item", "wrong_size", "size_exchange"].includes(line.reason), "Reason must be defect, wrong_item, wrong_size or size_exchange");
      if (["defect", "wrong_item"].includes(line.reason)) need(Array.isArray(line.photoKeys) && line.photoKeys.length, "Photos are required for defect or wrong item");
      if (line.exchangeSkuId) {
        const options = await exchangeOptions(sequelize, item.id);
        need(options.some((o) => o.id === Number(line.exchangeSkuId)), "That size is not available at the same price; offer return + new order");
      }
    }
    const request = await m.ReturnRequest.create({ orderId, customerId: order.customerId, status: "requested" }, { transaction });
    await m.ReturnItem.bulkCreate(lines.map((l) => ({ returnRequestId: request.id, orderItemId: l.orderItemId, reason: l.reason, photoKeys: l.photoKeys || null, exchangeSkuId: l.exchangeSkuId || null })), { transaction });
    await orders().transitionUnits(sequelize, items, "return_requested", { actorType: actor.type, actorId: actor.id, reason: "return requested" }, transaction);
    return request;
  });
};

const loadReturn = async (m, id, transaction) => {
  const request = await m.ReturnRequest.findByPk(id, { include: [{ model: m.ReturnItem, as: "items", include: [{ model: m.OrderItem, as: "orderItem" }] }], transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
  need(request, "Return not found", 404);
  return request;
};

// approve -> reverse pickup scheduled; reject -> units return_rejected.
const decideReturn = async (sequelize, id, decision, note, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const request = await loadReturn(m, id, transaction);
    const items = request.items.map((ri) => ri.orderItem);
    if (decision === "reject") {
      assertTransition("return", request.status, "rejected");
      await request.update({ status: "rejected", decidedBy: actor.id, decidedAt: new Date(), decisionNote: note || null }, { transaction });
      await m.ReturnItem.update({ outcome: "rejected" }, { where: { returnRequestId: id }, transaction });
      await orders().transitionUnits(sequelize, items, "return_rejected", { actorType: actor.type, actorId: actor.id, reason: note || "return rejected" }, transaction);
      return request;
    }
    need(decision === "approve", "Decision must be approve or reject");
    assertTransition("return", request.status, "approved");
    for (const ri of request.items) {
      if (!ri.exchangeSkuId) continue;
      const sku = await m.Sku.findByPk(ri.exchangeSkuId, { transaction });
      need(sku.stockStatus !== "out", `Exchange size ${sku.size} went out of stock; offer a refund`);
    }
    const pickup = await courierProvider.createReversePickup({ request });
    const shipment = await m.Shipment.create({ orderId: request.orderId, direction: "reverse", purpose: "return_pickup", courier: pickup.courier, awb: pickup.awb, status: "pickup_scheduled" }, { transaction });
    await m.ShipmentItem.bulkCreate(items.map((i) => ({ shipmentId: shipment.id, orderItemId: i.id })), { transaction });
    await request.update({ status: "pickup_scheduled", pickupShipmentId: shipment.id, decidedBy: actor.id, decidedAt: new Date(), decisionNote: note || null }, { transaction });
    return request;
  });
};

const markReturnPicked = async (sequelize, id, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const request = await loadReturn(m, id, transaction);
    assertTransition("return", request.status, "picked");
    await request.update({ status: "picked" }, { transaction });
    if (request.pickupShipmentId) await m.Shipment.update({ status: "picked", pickedUpAt: new Date() }, { where: { id: request.pickupShipmentId }, transaction });
    await orders().transitionUnits(sequelize, request.items.map((ri) => ri.orderItem), "return_picked", { actorType: actor.type, actorId: actor.id, reason: "reverse pickup done" }, transaction);
    return request;
  });
};

// QC per returned unit. pass + refund: credit note + refund net_paid. pass + exchange: credit note + replacement unit
// copying money and tax (no money moves). fail: unit return_rejected (shipped back).
const qcReturnItem = async (sequelize, returnId, returnItemId, { result, outcome, bankDetails }, actor) => {
  const m = pod(sequelize);
  return sequelize.transaction(async (transaction) => {
    const request = await loadReturn(m, returnId, transaction);
    need(request.status === "picked", "QC happens after the reverse pickup");
    const ri = request.items.find((x) => x.id === Number(returnItemId));
    need(ri, "Return item not found", 404);
    need(ri.qcResult === "pending", "This item already has a QC result");
    const item = await m.OrderItem.findByPk(ri.orderItemId, { transaction });
    const order = await m.Order.findByPk(item.orderId, { transaction });
    let creditNote = null;
    let refund = null;
    let replacement = null;
    if (result === "fail") {
      await ri.update({ qcResult: "fail", outcome: "rejected" }, { transaction });
      await orders().transitionUnits(sequelize, [item], "return_rejected", { actorType: actor.type, actorId: actor.id, reason: "return QC failed" }, transaction);
    } else {
      need(result === "pass", "Result must be pass or fail");
      const wantsExchange = outcome ? outcome === "exchange" : Boolean(ri.exchangeSkuId);
      if (wantsExchange) {
        need(ri.exchangeSkuId, "No exchange size was chosen; refund instead");
        const sku = await m.Sku.findByPk(ri.exchangeSkuId, { include: [{ model: m.StyleColour, as: "colour" }], transaction });
        if (sku.stockStatus === "out") throw new HttpError(409, "Exchange size is out of stock; refund instead");
        creditNote = await creditNoteFor(sequelize, [item.id], "exchange", transaction);
        replacement = await m.OrderItem.create({
          ...item.get({ plain: true }), id: undefined, createdAt: undefined, updatedAt: undefined,
          skuId: sku.id, variantSnap: { ...item.variantSnap, size: sku.size, skuCode: sku.skuCode }, status: "confirmed",
          exchangeOfItemId: item.id, refundedAmount: 0, printFileKey: null, flag: null,
        }, { transaction });
        await m.OrderItemEvent.create({ orderItemId: replacement.id, toStatus: "confirmed", actorType: actor.type, actorId: actor.id, reason: `exchange of item ${item.id}` }, { transaction });
        await ri.update({ qcResult: "pass", outcome: "exchange" }, { transaction });
        await orders().transitionUnits(sequelize, [item], "exchanged", { actorType: actor.type, actorId: actor.id, reason: `replaced by item ${replacement.id}` }, transaction);
      } else {
        creditNote = await creditNoteFor(sequelize, [item.id], "return", transaction);
        await ri.update({ qcResult: "pass", outcome: "refund" }, { transaction });
        need(order.paymentMethod === "online" || bankDetails, "COD refunds need the customer's bank or UPI details");
        refund = await createRefund(sequelize, { order, items: [item], reason: "return", bankDetails, actor }, transaction);
      }
    }
    const open = await m.ReturnItem.count({ where: { returnRequestId: request.id, qcResult: "pending" }, transaction });
    if (!open) await request.update({ status: "closed" }, { transaction });
    return { creditNote, refund, replacement };
  });
};

// ---- Blank stock (F-48, doc 04 §4.10) ----

const setStockStatus = async (sequelize, skuIds, to, { restockEta } = {}, actor) => {
  const m = pod(sequelize);
  need(["in_stock", "low", "out"].includes(to), "Stock status must be in_stock, low or out");
  return sequelize.transaction(async (transaction) => {
    const skus = await m.Sku.findAll({ where: { id: skuIds, isRemoved: false }, transaction });
    need(skus.length === skuIds.length, "Some SKUs were not found");
    let changed = 0;
    for (const sku of skus) {
      if (sku.stockStatus === to) continue;
      await m.StockEvent.create({ skuId: sku.id, fromStatus: sku.stockStatus, toStatus: to, actorType: actor.type, actorId: actor.id }, { transaction });
      await sku.update({ stockStatus: to, restockEta: restockEta || null, stockUpdatedByType: actor.type, stockUpdatedById: actor.id, stockUpdatedAt: new Date() }, { transaction });
      changed += 1;
    }
    const flagged = await stockoutSweep(sequelize, transaction);
    return { changed, flagged };
  });
};

// Flags open units on out-of-stock blanks (and clears the flag once back in stock); alerts staff.
const stockoutSweep = async (sequelize, transaction) => {
  const m = pod(sequelize);
  const outSkus = (await m.Sku.findAll({ where: { stockStatus: "out" }, attributes: ["id"], raw: true, transaction })).map((s) => s.id);
  await m.OrderItem.update({ flag: null }, { where: { flag: "stock_out", ...(outSkus.length ? { skuId: { [Op.notIn]: outSkus } } : {}) }, transaction });
  if (!outSkus.length) return 0;
  const [count] = await m.OrderItem.update({ flag: "stock_out" }, { where: { skuId: outSkus, status: { [Op.in]: ["pending_payment", "confirmed"] }, flag: { [Op.is]: null } }, transaction });
  if (count) await messageSender.send(m, { recipientType: "staff", channel: "email", template: "stockout_affects_orders", payload: { units: count } });
  return count;
};

// RTO rate per phone and pincode (job: rto-stats). Pass orderId to refresh just that order's keys.
const recomputeRtoStats = async (sequelize, transaction, orderId) => {
  const m = pod(sequelize);
  const scope = orderId ? await m.Order.findByPk(orderId, { transaction }) : null;
  const where = scope ? { [Op.or]: [{ verifiedPhone: scope.verifiedPhone }] } : {};
  const all = await m.Order.findAll({ where, include: [{ model: m.OrderItem, as: "items", attributes: ["status"] }], transaction });
  const pinScope = scope ? scope.shippingAddress.pincode : null;
  const pinOrders = pinScope ? (await m.Order.findAll({ include: [{ model: m.OrderItem, as: "items", attributes: ["status"] }], transaction })).filter((o) => o.shippingAddress?.pincode === pinScope) : all;
  const tally = (list, keyOf, keyType) => {
    const stats = {};
    list.forEach((o) => {
      const key = keyOf(o);
      if (!key) return;
      const s = (stats[key] ||= { keyType, key, orders: 0, delivered: 0, rto: 0 });
      const settled = o.items.some((i) => ["delivered", "completed", "return_requested", "return_picked", "return_rejected", "refunded", "exchanged"].includes(i.status));
      const rto = o.items.some((i) => ["rto", "rto_received"].includes(i.status));
      if (!settled && !rto) return;
      s.orders += 1;
      if (rto) s.rto += 1; else s.delivered += 1;
    });
    return Object.values(stats).map((s) => ({ ...s, rateBp: s.orders ? Math.round((s.rto * 10000) / s.orders) : 0 }));
  };
  const rows = [...tally(all, (o) => o.verifiedPhone, "phone"), ...tally(pinOrders, (o) => o.shippingAddress?.pincode, "pincode")];
  for (const row of rows) await m.RtoStat.upsert(row, { transaction });
  return rows.length;
};

module.exports = {
  releaseToProduction, updatePrintJob, shipmentAdvice, createShipment, updateShipmentStatus, creditNoteFor, createRefund, markRefundProcessed,
  exchangeOptions, createReturn, decideReturn, markReturnPicked, qcReturnItem, setStockStatus, stockoutSweep, recomputeRtoStats,
};
