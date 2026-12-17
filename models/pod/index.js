// All POD domain models on one connection: const m = pod(req.sequelize); m.Order.findAll(...)
const catalog = require("./catalog");
const designs = require("./designs");
const orders = require("./orders");
const fulfilment = require("./fulfilment");
const cms = require("./cms");

const pod = (sequelize) => {
  if (sequelize.__pod) return sequelize.__pod;
  const m = { ...catalog(sequelize), ...designs(sequelize), ...orders(sequelize), ...fulfilment(sequelize), ...cms(sequelize) };

  // Cross-domain associations.
  m.Listing.belongsTo(m.ProductType, { foreignKey: "productTypeId", as: "productType" });
  m.Listing.belongsTo(m.ProductStyle, { foreignKey: "defaultStyleId", as: "defaultStyle" });
  m.OrderItem.belongsTo(m.Sku, { foreignKey: "skuId", as: "sku" });
  m.OrderItem.belongsTo(m.Listing, { foreignKey: "listingId", as: "listing" });
  m.OrderItem.hasMany(m.PrintJob, { foreignKey: "orderItemId", as: "printJobs" });
  m.PrintJob.belongsTo(m.OrderItem, { foreignKey: "orderItemId", as: "orderItem" });
  m.PrintJob.belongsTo(m.PrintPartner, { foreignKey: "partnerId", as: "partner" });
  m.Order.hasMany(m.Shipment, { foreignKey: "orderId", as: "shipments" });
  m.Order.hasMany(m.Invoice, { foreignKey: "orderId", as: "invoices" });
  m.Order.hasMany(m.ReturnRequest, { foreignKey: "orderId", as: "returns" });
  m.Order.hasMany(m.Refund, { foreignKey: "orderId", as: "refunds" });
  m.Shipment.belongsTo(m.Order, { foreignKey: "orderId", as: "order" });
  m.ReturnRequest.belongsTo(m.Order, { foreignKey: "orderId", as: "order" });
  m.ReturnRequest.belongsTo(m.Customer, { foreignKey: "customerId", as: "customer" });
  m.ReturnItem.belongsTo(m.OrderItem, { foreignKey: "orderItemId", as: "orderItem" });

  sequelize.__pod = m;
  return m;
};

module.exports = { pod };
