// All POD domain models on one connection: const m = pod(req.sequelize); m.Order.findAll(...)
import type { Sequelize } from "sequelize";
import catalog from "./catalog";
import designs from "./designs";
import orders from "./orders";
import fulfilment from "./fulfilment";
import cms from "./cms";
import tracking from "./tracking";

const connections = new WeakMap<Sequelize, PodModels>();

const build = (sequelize: Sequelize) => {
  const m = { ...catalog(sequelize), ...designs(sequelize), ...orders(sequelize), ...fulfilment(sequelize), ...cms(sequelize), ...tracking(sequelize) };

  // Cross-domain associations.
  m.Listing.belongsTo(m.ProductType, { foreignKey: "productTypeId", as: "productType" });
  m.Listing.belongsTo(m.ProductStyle, { foreignKey: "defaultProductStyleId", as: "defaultStyle" });
  m.OrderItem.belongsTo(m.Sku, { foreignKey: "skuId", as: "sku" });
  m.OrderItem.belongsTo(m.Listing, { foreignKey: "listingId", as: "listing" });
  m.OrderItem.hasMany(m.PrintJob, { foreignKey: "orderItemId", as: "printJobs" });
  m.PrintJob.belongsTo(m.OrderItem, { foreignKey: "orderItemId", as: "orderItem" });
  m.PrintJob.belongsTo(m.PrintPartner, { foreignKey: "printPartnerId", as: "partner" });
  m.Order.hasMany(m.Shipment, { foreignKey: "orderId", as: "shipments" });
  m.Order.hasMany(m.Invoice, { foreignKey: "orderId", as: "invoices" });
  m.Order.hasMany(m.ReturnRequest, { foreignKey: "orderId", as: "returns" });
  m.Order.hasMany(m.Refund, { foreignKey: "orderId", as: "refunds" });
  m.Shipment.belongsTo(m.Order, { foreignKey: "orderId", as: "order" });
  m.ReturnRequest.belongsTo(m.Order, { foreignKey: "orderId", as: "order" });
  m.ReturnRequest.belongsTo(m.Customer, { foreignKey: "customerId", as: "customer" });
  m.ReturnItem.belongsTo(m.OrderItem, { foreignKey: "orderItemId", as: "orderItem" });

  m.CartItem.belongsTo(m.Listing, { foreignKey: "listingId", as: "listing", constraints: false });
  m.WishlistItem.belongsTo(m.Listing, { foreignKey: "listingId", as: "listing", constraints: false });
  m.StoreEvent.belongsTo(m.Listing, { foreignKey: "listingId", as: "listing", constraints: false });

  return m;
};

/** Every POD model of one connection, by name. */
export type PodModels = ReturnType<typeof build>;

const pod = (sequelize: Sequelize): PodModels => {
  let models = connections.get(sequelize);
  if (!models) connections.set(sequelize, (models = build(sequelize)));
  return models;
};

export { pod };
