// What shoppers do in the store: visitors, their activity, and the cart and wishlist each one has now.
// The store has no login yet, so a visitor is a browser (a random id it keeps), not a customer.
import { DataTypes, type Sequelize } from "sequelize";
import { definer } from "./define";
import { withAudit } from "../../utils/audit";

const { INTEGER, STRING, JSON, DATE, UUID } = DataTypes;

export default (sequelize: Sequelize) => {
  const define = definer(sequelize);

  // createdAt = first visit.
  const StoreVisitor = define("StoreVisitor", "store_visitors", withAudit({
    storeVisitorId: { type: UUID, primaryKey: true },
    ip: { type: STRING(45) },
    userAgent: { type: STRING(300) },
    lastSeenAt: { type: DATE, allowNull: false },
  }), { indexes: [{ fields: ["lastSeenAt"] }] });

  // Append-only store audit log.
  const StoreEvent = define("StoreEvent", "store_events", withAudit({
    storeEventId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    storeVisitorId: { type: UUID, allowNull: false },
    area: { type: STRING(10), allowNull: false }, // shop | product | search | cart | wishlist | other
    action: { type: STRING(20), allowNull: false }, // page_view | search | filter | cart_add | cart_qty | cart_remove | wishlist_add | wishlist_remove
    path: { type: STRING(300) },
    listingId: { type: INTEGER },
    skuId: { type: INTEGER },
    details: { type: JSON }, // { q } | { category } | { qty } | { from, to }
    ip: { type: STRING(45) },
    userAgent: { type: STRING(300) },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["area", "at"] }, { fields: ["storeVisitorId", "at"] }, { fields: ["at"] }] });

  // createdAt = when it was added, updatedAt = last quantity change.
  const CartItem = define("CartItem", "cart_items", withAudit({
    cartItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    storeVisitorId: { type: UUID, allowNull: false },
    listingId: { type: INTEGER, allowNull: false },
    skuId: { type: INTEGER, allowNull: false },
    qty: { type: INTEGER, allowNull: false },
  }), { indexes: [{ unique: true, fields: ["storeVisitorId", "skuId", "listingId"] }, { fields: ["listingId"] }] });

  const WishlistItem = define("WishlistItem", "wishlist_items", withAudit({
    wishlistItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    storeVisitorId: { type: UUID, allowNull: false },
    listingId: { type: INTEGER, allowNull: false },
  }), { indexes: [{ unique: true, fields: ["storeVisitorId", "listingId"] }, { fields: ["listingId"] }] });

  if (!CartItem.associations.visitor) {
    CartItem.belongsTo(StoreVisitor, { foreignKey: "storeVisitorId", as: "visitor", constraints: false });
    WishlistItem.belongsTo(StoreVisitor, { foreignKey: "storeVisitorId", as: "visitor", constraints: false });
  }

  return { StoreVisitor, StoreEvent, CartItem, WishlistItem };
};
