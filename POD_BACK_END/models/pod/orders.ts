// ① Customers, ⑤ Promotions and ⑥ Orders & Payments (doc 10 §10.3, §10.6, §10.7), adapted to MySQL.
// Staff are the existing `users` table (login + email OTP 2FA); shoppers are `customers`.
import { DataTypes, type Sequelize } from "sequelize";
import { definer } from "./define";
import { withAudit } from "../../utils/audit";

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DATE, TEXT } = DataTypes;

export default (sequelize: Sequelize) => {
  const define = definer(sequelize);

  const Customer = define("Customer", "customers", withAudit({
    customerId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    phone: { type: STRING(20), allowNull: false, unique: true }, // E.164, OTP-verified
    phoneVerifiedAt: { type: DATE },
    email: { type: STRING(150) },
    name: { type: STRING(150) },
    photoKey: { type: STRING(300) }, // "customers/<file>", see utils/userPhotos.ts (sql/023)
    status: { type: STRING(10), allowNull: false, defaultValue: "active", validate: { isIn: [["active", "blocked"]] } },
    codBlocked: { type: BOOLEAN, allowNull: false, defaultValue: false },
    codBlockReason: { type: STRING(200) },
    anonymisedAt: { type: DATE },
  }));

  const Address = define("Address", "addresses", withAudit({
    addressId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    customerId: { type: INTEGER, allowNull: false },
    name: { type: STRING(150), allowNull: false },
    phone: { type: STRING(20), allowNull: false },
    line1: { type: STRING(200), allowNull: false },
    line2: { type: STRING(200) },
    landmark: { type: STRING(150) },
    city: { type: STRING(100), allowNull: false },
    stateCode: { type: STRING(2), allowNull: false }, // GST state code, e.g. 33 = Tamil Nadu
    pincode: { type: STRING(6), allowNull: false },
    isDefault: { type: BOOLEAN, defaultValue: false },
  }), { indexes: [{ fields: ["customerId"] }] });

  // One-time codes a shopper signs in with. Only a keyed hash of the code is kept.
  const CustomerOtp = define("CustomerOtp", "customer_otps", withAudit({
    customerOtpId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    phone: { type: STRING(20), allowNull: false },
    codeHash: { type: STRING(64), allowNull: false },
    ip: { type: STRING(45) },
    attempts: { type: INTEGER, allowNull: false, defaultValue: 0 },
    expiresAt: { type: DATE, allowNull: false },
    usedAt: { type: DATE },
  }), { indexes: [{ fields: ["phone", "createdAt"] }, { fields: ["ip", "createdAt"] }] });

  const Coupon = define("Coupon", "coupons", withAudit({
    couponId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    code: { type: STRING(40), allowNull: false, unique: true },
    type: { type: STRING(10), allowNull: false, validate: { isIn: [["pct", "flat", "free_ship"]] } },
    value: { type: BIGINT, allowNull: false, defaultValue: 0 }, // pct: basis points; flat: paise
    maxDiscount: { type: BIGINT },
    minCart: { type: BIGINT, defaultValue: 0 },
    startsAt: { type: DATE },
    endsAt: { type: DATE },
    globalLimit: { type: INTEGER },
    perUserLimit: { type: INTEGER },
    firstOrderOnly: { type: BOOLEAN, defaultValue: false },
    scope: { type: JSON }, // { type: all|category|collection|design|product_type, ids: [] }
  }));

  const CouponRedemption = define("CouponRedemption", "coupon_redemptions", withAudit({
    couponRedemptionId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    couponId: { type: INTEGER, allowNull: false },
    customerId: { type: INTEGER, allowNull: false },
    orderId: { type: INTEGER, allowNull: false },
    discount: { type: BIGINT, allowNull: false },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ unique: true, fields: ["couponId", "orderId"] }, { fields: ["couponId", "customerId"] }] });

  const Order = define("Order", "orders", withAudit({
    orderId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    number: { type: STRING(30), allowNull: false, unique: true },
    customerId: { type: INTEGER, allowNull: false },
    verifiedPhone: { type: STRING(20), allowNull: false },
    email: { type: STRING(150) },
    shippingAddress: { type: JSON, allowNull: false },
    shipStateCode: { type: STRING(2), allowNull: false },
    paymentMethod: { type: STRING(6), allowNull: false, validate: { isIn: [["online", "cod"]] } },
    paymentStatus: { type: STRING(10), allowNull: false, validate: { isIn: [["pending", "paid", "failed", "expired", "cod"]] } },
    derivedStatus: { type: STRING(30), allowNull: false },
    subtotal: { type: BIGINT, allowNull: false },
    discount: { type: BIGINT, allowNull: false, defaultValue: 0 },
    shippingFee: { type: BIGINT, allowNull: false, defaultValue: 0 },
    codFee: { type: BIGINT, allowNull: false, defaultValue: 0 },
    grandTotal: { type: BIGINT, allowNull: false },
    couponId: { type: INTEGER },
    idempotencyKey: { type: STRING(80), unique: true },
    source: { type: STRING(10), defaultValue: "store" }, // store | admin
    placedAt: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
    paidAt: { type: DATE },
  }), { indexes: [{ fields: ["customerId", "placedAt"] }, { fields: ["derivedStatus", "placedAt"] }] });

  // One row per unit (qty = 1), doc 05 §5.3.
  const OrderItem = define("OrderItem", "order_items", withAudit({
    orderItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER, allowNull: false },
    lineGroupId: { type: STRING(36), allowNull: false },
    unitIndex: { type: INTEGER, allowNull: false },
    listingId: { type: INTEGER, allowNull: false },
    skuId: { type: INTEGER, allowNull: false },
    designTitleSnap: { type: STRING(60), allowNull: false },
    designSlugSnap: { type: STRING(120), allowNull: false },
    variantSnap: { type: JSON, allowNull: false }, // { productType, style, colour, size, skuCode }
    status: { type: STRING(20), allowNull: false },
    unitPrice: { type: BIGINT, allowNull: false },
    mrpSnapshot: { type: BIGINT, allowNull: false },
    productionCostSnapshot: { type: BIGINT, allowNull: false },
    discountAllocated: { type: BIGINT, allowNull: false, defaultValue: 0 },
    netPaid: { type: BIGINT, allowNull: false },
    hsn: { type: STRING(10) },
    gstRateBp: { type: INTEGER, allowNull: false },
    taxableValue: { type: BIGINT, allowNull: false },
    cgst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    sgst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    igst: { type: BIGINT, allowNull: false, defaultValue: 0 },
    placementId: { type: INTEGER },
    printSpecId: { type: INTEGER },
    printFileKey: { type: STRING(300) },
    refundedAmount: { type: BIGINT, allowNull: false, defaultValue: 0 },
    exchangeOfOrderItemId: { type: INTEGER },
    flag: { type: STRING(40) }, // e.g. "stock_out" set by the stock-out sweep
  }), { indexes: [{ fields: ["orderId"] }, { fields: ["status"] }, { fields: ["skuId", "status"] }] });

  const OrderItemEvent = define("OrderItemEvent", "order_item_events", withAudit({
    orderItemEventId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderItemId: { type: INTEGER, allowNull: false },
    fromStatus: { type: STRING(20) },
    toStatus: { type: STRING(20), allowNull: false },
    actorType: { type: STRING(10), allowNull: false },
    actorId: { type: INTEGER },
    reason: { type: STRING(300) },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["orderItemId"] }] });

  const OrderNote = define("OrderNote", "order_notes", withAudit({
    orderNoteId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER, allowNull: false },
    userId: { type: INTEGER },
    body: { type: TEXT, allowNull: false },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["orderId"] }] });

  const Payment = define("Payment", "payments", withAudit({
    paymentId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER, allowNull: false },
    gateway: { type: STRING(20), allowNull: false },
    gatewayOrderId: { type: STRING(80), unique: true },
    gatewayPaymentId: { type: STRING(80), unique: true },
    amount: { type: BIGINT, allowNull: false },
    fee: { type: BIGINT, defaultValue: 0 },
    status: { type: STRING(10), allowNull: false, validate: { isIn: [["created", "captured", "failed", "refunded"]] } },
    methodDetail: { type: STRING(15) },
    raw: { type: JSON },
    capturedAt: { type: DATE },
  }), { indexes: [{ fields: ["orderId"] }] });

  const CodDecision = define("CodDecision", "cod_decisions", withAudit({
    codDecisionId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    orderId: { type: INTEGER },
    phone: { type: STRING(20), allowNull: false },
    pincode: { type: STRING(6), allowNull: false },
    amount: { type: BIGINT },
    allowed: { type: BOOLEAN, allowNull: false },
    ruleHits: { type: JSON, allowNull: false },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["orderId"] }, { fields: ["phone"] }] });

  const RtoStat = define("RtoStat", "rto_stats", withAudit({
    rtoStatId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    keyType: { type: STRING(8), allowNull: false },
    key: { type: STRING(20), allowNull: false },
    orders: { type: INTEGER, defaultValue: 0 },
    delivered: { type: INTEGER, defaultValue: 0 },
    rto: { type: INTEGER, defaultValue: 0 },
    rateBp: { type: INTEGER, defaultValue: 0 },
  }), { indexes: [{ name: "rto_stats_unique", unique: true, fields: ["keyType", "key"] }] });

  if (!Order.associations.items) {
    Customer.hasMany(Address, { foreignKey: "customerId", as: "addresses" });
    Customer.hasMany(Order, { foreignKey: "customerId", as: "orders" });
    Order.belongsTo(Customer, { foreignKey: "customerId", as: "customer" });
    Order.hasMany(OrderItem, { foreignKey: "orderId", as: "items" });
    Order.hasMany(OrderNote, { foreignKey: "orderId", as: "notes" });
    Order.hasMany(Payment, { foreignKey: "orderId", as: "payments" });
    Order.hasMany(CodDecision, { foreignKey: "orderId", as: "codDecisions" });
    Order.belongsTo(Coupon, { foreignKey: "couponId", as: "coupon" });
    OrderItem.belongsTo(Order, { foreignKey: "orderId", as: "order" });
    OrderItem.hasMany(OrderItemEvent, { foreignKey: "orderItemId", as: "events" });
  }

  return { Customer, CustomerOtp, Address, Coupon, CouponRedemption, Order, OrderItem, OrderItemEvent, OrderNote, Payment, CodDecision, RtoStat };
};
