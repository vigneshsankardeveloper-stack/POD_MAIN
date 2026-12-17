// ⑦ Fulfilment, Shipping, Returns & Tax (doc 10 §10.8), adapted to MySQL.
const { DataTypes } = require("sequelize");

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DATE, DATEONLY, TEXT } = DataTypes;

module.exports = (sequelize) => {
  const define = (name, table, attributes, options = {}) =>
    sequelize.models[name] || sequelize.define(name, attributes, { tableName: table, ...options });
  const id = { type: INTEGER, primaryKey: true, autoIncrement: true };
  const taxCols = {
    taxableValue: { type: BIGINT, allowNull: false, defaultValue: 0 },
    cgst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    sgst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    igst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    total: { type: BIGINT, allowNull: false, defaultValue: 0 },
  };

  const PrintJob = define("PrintJob", "print_jobs", {
    id,
    orderItemId: { type: INTEGER, allowNull: false },
    partnerId: { type: INTEGER },
    attempt: { type: INTEGER, allowNull: false, defaultValue: 1 },
    status: { type: STRING(10), allowNull: false, defaultValue: "queued", validate: { isIn: [["queued", "printing", "qc_pass", "qc_fail", "packed"]] } },
    printFileKey: { type: STRING(300) },
    qcPhotoKey: { type: STRING(300) },
    qcNotes: { type: STRING(500) },
    reprintOfJobId: { type: INTEGER },
    queuedAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
    completedAt: { type: DATE },
  }, { indexes: [{ unique: true, fields: ["orderItemId", "attempt"] }, { fields: ["partnerId", "status", "queuedAt"] }] });

  const Shipment = define("Shipment", "shipments", {
    id,
    orderId: { type: INTEGER, allowNull: false },
    direction: { type: STRING(8), allowNull: false, validate: { isIn: [["forward", "reverse"]] } },
    purpose: { type: STRING(14), allowNull: false, validate: { isIn: [["sale", "exchange", "return_pickup"]] } },
    courier: { type: STRING(40) },
    awb: { type: STRING(40), unique: true },
    labelKey: { type: STRING(300) },
    status: { type: STRING(20), allowNull: false, defaultValue: "created" },
    codAmount: { type: BIGINT, allowNull: false, defaultValue: 0 },
    eta: { type: DATEONLY },
    pickedUpAt: { type: DATE },
    deliveredAt: { type: DATE },
  }, { indexes: [{ fields: ["orderId"] }, { fields: ["status"] }] });

  const ShipmentItem = define("ShipmentItem", "shipment_items", {
    shipmentId: { type: INTEGER, primaryKey: true },
    orderItemId: { type: INTEGER, primaryKey: true },
  }, { timestamps: false });

  const TrackingEvent = define("TrackingEvent", "tracking_events", {
    id,
    shipmentId: { type: INTEGER, allowNull: false },
    status: { type: STRING(20), allowNull: false },
    location: { type: STRING(120) },
    raw: { type: JSON },
    occurredAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }, { timestamps: false, indexes: [{ fields: ["shipmentId"] }] });

  const ReturnRequest = define("ReturnRequest", "return_requests", {
    id,
    orderId: { type: INTEGER, allowNull: false },
    customerId: { type: INTEGER, allowNull: false },
    status: { type: STRING(18), allowNull: false, defaultValue: "requested", validate: { isIn: [["requested", "approved", "rejected", "pickup_scheduled", "picked", "closed"]] } },
    pickupShipmentId: { type: INTEGER },
    decidedBy: { type: INTEGER },
    decidedAt: { type: DATE },
    decisionNote: { type: STRING(300) },
  }, { indexes: [{ fields: ["orderId"] }, { fields: ["status"] }] });

  const ReturnItem = define("ReturnItem", "return_items", {
    id,
    returnRequestId: { type: INTEGER, allowNull: false },
    orderItemId: { type: INTEGER, allowNull: false },
    reason: { type: STRING(14), allowNull: false, validate: { isIn: [["defect", "wrong_item", "wrong_size", "size_exchange"]] } },
    photoKeys: { type: JSON },
    exchangeSkuId: { type: INTEGER },
    qcResult: { type: STRING(8), allowNull: false, defaultValue: "pending" },
    outcome: { type: STRING(10) }, // refund | exchange | rejected
  }, { timestamps: false, indexes: [{ fields: ["orderItemId"] }] });

  const Refund = define("Refund", "refunds", {
    id,
    orderId: { type: INTEGER, allowNull: false },
    paymentId: { type: INTEGER },
    method: { type: STRING(10), allowNull: false, validate: { isIn: [["gateway", "bank_upi"]] } },
    amount: { type: BIGINT, allowNull: false },
    status: { type: STRING(10), allowNull: false, defaultValue: "pending", validate: { isIn: [["pending", "processed", "failed"]] } },
    gatewayRefundId: { type: STRING(80) },
    bankDetailsEnc: { type: TEXT }, // encrypted with utils/encryptionAndDecryption (COD only)
    reason: { type: STRING(30) },
    processedAt: { type: DATE },
  }, { updatedAt: false, indexes: [{ fields: ["orderId"] }] });

  const RefundItem = define("RefundItem", "refund_items", {
    refundId: { type: INTEGER, primaryKey: true },
    orderItemId: { type: INTEGER, primaryKey: true },
    amount: { type: BIGINT, allowNull: false },
  }, { timestamps: false });

  const Invoice = define("Invoice", "invoices", {
    id,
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
  }, { timestamps: false, indexes: [{ fields: ["orderId"] }] });

  const InvoiceLine = define("InvoiceLine", "invoice_lines", {
    id,
    invoiceId: { type: INTEGER, allowNull: false },
    orderItemId: { type: INTEGER, unique: true }, // null for fee lines; a unit is billed once
    lineType: { type: STRING(8), allowNull: false, validate: { isIn: [["unit", "shipping", "cod_fee"]] } },
    description: { type: STRING(200), allowNull: false },
    hsnSac: { type: STRING(10) },
    gstRateBp: { type: INTEGER, allowNull: false },
    ...taxCols,
  }, { timestamps: false, indexes: [{ fields: ["invoiceId"] }] });

  const CreditNote = define("CreditNote", "credit_notes", {
    id,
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
  }, { timestamps: false, indexes: [{ fields: ["invoiceId"] }] });

  const CreditNoteLine = define("CreditNoteLine", "credit_note_lines", {
    id,
    creditNoteId: { type: INTEGER, allowNull: false },
    invoiceLineId: { type: INTEGER, allowNull: false },
    ...taxCols,
  }, { timestamps: false, indexes: [{ fields: ["invoiceLineId"] }] });

  const DocumentSequence = define("DocumentSequence", "document_sequences", {
    series: { type: STRING(12), primaryKey: true },
    fy: { type: STRING(7), primaryKey: true },
    nextValue: { type: BIGINT, allowNull: false, defaultValue: 1 },
  }, { timestamps: false });

  if (!Shipment.associations.items) {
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

  return { PrintJob, Shipment, ShipmentItem, TrackingEvent, ReturnRequest, ReturnItem, Refund, RefundItem, Invoice, InvoiceLine, CreditNote, CreditNoteLine, DocumentSequence };
};
