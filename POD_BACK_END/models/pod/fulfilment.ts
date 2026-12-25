// ⑦ Fulfilment, Shipping, Returns & Tax (doc 10 §10.8), adapted to MySQL.
import { DataTypes, type Sequelize } from "sequelize";
import { definer } from "./define";

import { withAudit } from "../../utils/audit";

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DATE, DATEONLY, TEXT } = DataTypes;

export default (sequelize: Sequelize) => {
  const define = definer(sequelize);
  const taxCols = {
    taxableValue: { type: BIGINT, allowNull: false, defaultValue: 0 },
    cgst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    sgst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    igst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    total: { type: BIGINT, allowNull: false, defaultValue: 0 },
  };

  const PrintJob = define("PrintJob", "print_jobs", withAudit({
    printJobId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderItemId: { type: INTEGER, allowNull: false },
    printPartnerId: { type: INTEGER },
    attempt: { type: INTEGER, allowNull: false, defaultValue: 1 },
    status: { type: STRING(10), allowNull: false, defaultValue: "queued", validate: { isIn: [["queued", "printing", "qc_pass", "qc_fail", "packed"]] } },
    printFileKey: { type: STRING(300) },
    qcPhotoKey: { type: STRING(300) },
    qcNotes: { type: STRING(500) },
    reprintOfPrintJobId: { type: INTEGER },
    queuedAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
    completedAt: { type: DATE },
  }), { indexes: [{ unique: true, fields: ["orderItemId", "attempt"] }, { fields: ["printPartnerId", "status", "queuedAt"] }] });

  const ShippingCompany = define("ShippingCompany", "shipping_companies", withAudit({
    shippingCompanyId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: STRING(120), allowNull: false },
    contactPhone: { type: STRING(20) },
    contactEmail: { type: STRING(160) },
    trackingUrlTemplate: { type: STRING(500) }, // {awb} is replaced by the AWB number
  }));

  // Shipping rules (Store Config): the fee for an order value range, from minOrder (included) to below maxOrder
  // (null: and above). Paise. Active rules do not overlap (checked on save).
  const ShippingRule = define("ShippingRule", "shipping_rules", withAudit({
    shippingRuleId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: STRING(80), allowNull: false },
    minOrder: { type: BIGINT, allowNull: false, defaultValue: 0 },
    maxOrder: { type: BIGINT },
    fee: { type: BIGINT, allowNull: false, defaultValue: 0 },
  }));

  const Shipment = define("Shipment", "shipments", withAudit({
    shipmentId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER, allowNull: false },
    direction: { type: STRING(8), allowNull: false, validate: { isIn: [["forward", "reverse"]] } },
    purpose: { type: STRING(14), allowNull: false, validate: { isIn: [["sale", "exchange", "return_pickup"]] } },
    shippingCompanyId: { type: INTEGER }, // sale shipments; pickups and exchanges use the courier adapter
    courier: { type: STRING(120) }, // the company's name when it was assigned
    awb: { type: STRING(40), unique: true },
    labelKey: { type: STRING(300) },
    status: { type: STRING(20), allowNull: false, defaultValue: "created" },
    codAmount: { type: BIGINT, allowNull: false, defaultValue: 0 },
    shippingCharge: { type: BIGINT }, // paise, what the company charges us
    shipmentDate: { type: DATEONLY },
    eta: { type: DATEONLY }, // expected delivery date
    pickedUpAt: { type: DATE },
    deliveredAt: { type: DATE },
  }), {
    indexes: [
      { fields: ["orderId"] },
      { fields: ["status"] },
      // One sale shipment per order. NULL for return pickups and exchange parcels, which may repeat (sql/012).
      { name: "shipments_one_sale_per_order", unique: true, fields: [sequelize.literal("(CASE WHEN purpose = 'sale' THEN orderId END)")] },
    ],
  });

  const ShipmentItem = define("ShipmentItem", "shipment_items", withAudit({
    shipmentItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    shipmentId: { type: INTEGER, allowNull: false },
    orderItemId: { type: INTEGER, allowNull: false },
  }), { indexes: [{ name: "shipment_items_unique", unique: true, fields: ["shipmentId", "orderItemId"] }] });

  const TrackingEvent = define("TrackingEvent", "shipment_tracking_history", withAudit({
    shipmentTrackingHistoryId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    shipmentId: { type: INTEGER, allowNull: false },
    status: { type: STRING(20), allowNull: false },
    location: { type: STRING(120) },
    note: { type: STRING(300) },
    raw: { type: JSON },
    occurredAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["shipmentId"] }] });

  const ReturnRequest = define("ReturnRequest", "return_requests", withAudit({
    returnRequestId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER, allowNull: false },
    customerId: { type: INTEGER, allowNull: false },
    status: { type: STRING(18), allowNull: false, defaultValue: "requested", validate: { isIn: [["requested", "approved", "rejected", "pickup_scheduled", "picked", "closed"]] } },
    pickupShipmentId: { type: INTEGER },
    decidedBy: { type: INTEGER },
    decidedAt: { type: DATE },
    decisionNote: { type: STRING(300) },
  }), { indexes: [{ fields: ["orderId"] }, { fields: ["status"] }] });

  const ReturnItem = define("ReturnItem", "return_items", withAudit({
    returnItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    returnRequestId: { type: INTEGER, allowNull: false },
    orderItemId: { type: INTEGER, allowNull: false },
    reason: { type: STRING(14), allowNull: false, validate: { isIn: [["defect", "wrong_item", "wrong_size", "size_exchange"]] } },
    photoKeys: { type: JSON },
    exchangeSkuId: { type: INTEGER },
    qcResult: { type: STRING(8), allowNull: false, defaultValue: "pending" },
    outcome: { type: STRING(10) }, // refund | exchange | rejected
  }), { indexes: [{ fields: ["orderItemId"] }] });

  const Refund = define("Refund", "refunds", withAudit({
    refundId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER, allowNull: false },
    paymentId: { type: INTEGER },
    method: { type: STRING(10), allowNull: false, validate: { isIn: [["gateway", "bank_upi"]] } },
    amount: { type: BIGINT, allowNull: false },
    status: { type: STRING(10), allowNull: false, defaultValue: "pending", validate: { isIn: [["pending", "processed", "failed"]] } },
    gatewayRefundId: { type: STRING(80) },
    bankDetailsEnc: { type: TEXT }, // encrypted with utils/encryptionAndDecryption (COD only)
    reason: { type: STRING(30) },
    processedAt: { type: DATE },
  }), { indexes: [{ fields: ["orderId"] }] });

  const RefundItem = define("RefundItem", "refund_items", withAudit({
    refundItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    refundId: { type: INTEGER, allowNull: false },
    orderItemId: { type: INTEGER, allowNull: false },
    amount: { type: BIGINT, allowNull: false },
  }), { indexes: [{ name: "refund_items_unique", unique: true, fields: ["refundId", "orderItemId"] }] });

  const Invoice = define("Invoice", "invoices", withAudit({
    invoiceId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    number: { type: STRING(30), allowNull: false, unique: true },
    fy: { type: STRING(7), allowNull: false },
    orderId: { type: INTEGER, allowNull: false },
    shipmentId: { type: INTEGER, allowNull: false, unique: true },
    type: { type: STRING(8), allowNull: false, validate: { isIn: [["sale", "exchange"]] } },
    referencesInvoiceId: { type: INTEGER },
    includesOrderFees: { type: BOOLEAN, allowNull: false, defaultValue: false },
    placeOfSupply: { type: STRING(2), allowNull: false },
    taxableTotal: { type: BIGINT, allowNull: false },
    cgst: { type: BIGINT, allowNull: false },
    sgst: { type: BIGINT, allowNull: false },
    igst: { type: BIGINT, allowNull: false },
    total: { type: BIGINT, allowNull: false },
    pdfKey: { type: STRING(300) },
    issuedAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["orderId"] }] });

  const InvoiceLine = define("InvoiceLine", "invoice_lines", withAudit({
    invoiceLineId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    invoiceId: { type: INTEGER, allowNull: false },
    orderItemId: { type: INTEGER, unique: true }, // null for fee lines; a unit is billed once
    lineType: { type: STRING(8), allowNull: false, validate: { isIn: [["unit", "shipping", "cod_fee"]] } },
    description: { type: STRING(200), allowNull: false },
    hsnSac: { type: STRING(10) },
    gstRateBp: { type: INTEGER, allowNull: false },
    ...taxCols,
  }), { indexes: [{ fields: ["invoiceId"] }] });

  const CreditNote = define("CreditNote", "credit_notes", withAudit({
    creditNoteId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    number: { type: STRING(30), allowNull: false, unique: true },
    fy: { type: STRING(7), allowNull: false },
    invoiceId: { type: INTEGER, allowNull: false },
    reason: { type: STRING(24), allowNull: false, validate: { isIn: [["return", "cancel_after_dispatch", "rto", "exchange"]] } },
    taxableTotal: { type: BIGINT, allowNull: false },
    cgst: { type: BIGINT, allowNull: false },
    sgst: { type: BIGINT, allowNull: false },
    igst: { type: BIGINT, allowNull: false },
    total: { type: BIGINT, allowNull: false },
    pdfKey: { type: STRING(300) },
    issuedAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["invoiceId"] }] });

  const CreditNoteLine = define("CreditNoteLine", "credit_note_lines", withAudit({
    creditNoteLineId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    creditNoteId: { type: INTEGER, allowNull: false },
    invoiceLineId: { type: INTEGER, allowNull: false },
    ...taxCols,
  }), { indexes: [{ fields: ["invoiceLineId"] }] });

  const DocumentSequence = define("DocumentSequence", "document_sequences", withAudit({
    documentSequenceId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    series: { type: STRING(12), allowNull: false },
    fy: { type: STRING(7), allowNull: false },
    nextValue: { type: BIGINT, allowNull: false, defaultValue: 1 },
  }), { indexes: [{ name: "document_sequences_unique", unique: true, fields: ["series", "fy"] }] });

  if (!Shipment.associations.items) {
    Shipment.belongsTo(ShippingCompany, { foreignKey: "shippingCompanyId", as: "company", onDelete: "RESTRICT" });
    Shipment.hasMany(ShipmentItem, { foreignKey: "shipmentId", as: "items" });
    Shipment.hasMany(TrackingEvent, { foreignKey: "shipmentId", as: "tracking" });
    Shipment.hasOne(Invoice, { foreignKey: "shipmentId", as: "invoice" });
    ReturnRequest.hasMany(ReturnItem, { foreignKey: "returnRequestId", as: "items" });
    Refund.hasMany(RefundItem, { foreignKey: "refundId", as: "items" });
    Invoice.hasMany(InvoiceLine, { foreignKey: "invoiceId", as: "lines" });
    Invoice.hasMany(CreditNote, { foreignKey: "invoiceId", as: "creditNotes" });
    CreditNote.hasMany(CreditNoteLine, { foreignKey: "creditNoteId", as: "lines" });
    CreditNote.belongsTo(Invoice, { foreignKey: "invoiceId", as: "invoice" });
  }

  return { PrintJob, ShippingCompany, ShippingRule, Shipment, ShipmentItem, TrackingEvent, ReturnRequest, ReturnItem, Refund, RefundItem, Invoice, InvoiceLine, CreditNote, CreditNoteLine, DocumentSequence };
};
