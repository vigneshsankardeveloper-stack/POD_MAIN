// ③ Designs & Listings and ④ Rendering (doc 10 §10.5), adapted to MySQL.
import { DataTypes, type Sequelize } from "sequelize";
import { definer } from "./define";
import { withAudit } from "../../utils/audit";

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DECIMAL, DATE, TEXT } = DataTypes;

export default (sequelize: Sequelize) => {
  const define = definer(sequelize);

  const Design = define("Design", "designs", withAudit({
    designId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    slug: { type: STRING(120), allowNull: false, unique: true },
    title: { type: STRING(60), allowNull: false },
    story: { type: TEXT },
    // custom: a picture a shopper uploaded to print (services/artwork.ts); private, never published
    status: { type: STRING(12), allowNull: false, defaultValue: "draft", validate: { isIn: [["draft", "published", "unpublished", "custom"]] } },
    publishAt: { type: DATE },
    publishedAt: { type: DATE },
    unpublishedAt: { type: DATE },
    everPublished: { type: BOOLEAN, allowNull: false, defaultValue: false },
    originalDesignAssetId: { type: INTEGER },
    seoTitle: { type: STRING(70) },
    seoDescription: { type: STRING(170) },
  }), { indexes: [{ fields: ["status", "publishedAt"] }, { fields: ["publishAt"] }] });

  const DesignAsset = define("DesignAsset", "design_assets", withAudit({
    designAssetId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    designId: { type: INTEGER, allowNull: false },
    kind: { type: STRING(12), allowNull: false, validate: { isIn: [["original", "normalised", "preview"]] } },
    storageKey: { type: STRING(300), allowNull: false },
    mime: { type: STRING(40), allowNull: false },
    widthPx: { type: INTEGER, allowNull: false },
    heightPx: { type: INTEGER, allowNull: false },
    hasAlpha: { type: BOOLEAN, defaultValue: false },
    bytes: { type: BIGINT, allowNull: false },
    sha256: { type: STRING(64), allowNull: false },
  }), { indexes: [{ fields: ["designId"] }] });

  const DesignEvent = define("DesignEvent", "design_events", withAudit({
    designEventId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    designId: { type: INTEGER, allowNull: false },
    fromStatus: { type: STRING(12) },
    toStatus: { type: STRING(12), allowNull: false },
    userId: { type: INTEGER },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["designId"] }] });

  const Tag = define("Tag", "tags", withAudit({
    tagId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    slug: { type: STRING(80), allowNull: false, unique: true },
    name: { type: STRING(80), allowNull: false },
    synonymOfTagId: { type: INTEGER },
  }));

  const DesignTag = define("DesignTag", "design_tags", withAudit({
    designTagId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    designId: { type: INTEGER, allowNull: false },
    tagId: { type: INTEGER, allowNull: false },
  }), { indexes: [{ name: "design_tags_unique", unique: true, fields: ["designId", "tagId"] }] });

  const Collection = define("Collection", "collections", withAudit({
    collectionId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    slug: { type: STRING(120), allowNull: false, unique: true },
    title: { type: STRING(120), allowNull: false },
    intro: { type: TEXT },
    bannerKey: { type: STRING(300) },
    type: { type: STRING(8), allowNull: false, defaultValue: "manual", validate: { isIn: [["rule", "manual"]] } },
    rule: { type: JSON }, // { tagIds: [], productTypeIds: [] }
    startsAt: { type: DATE },
    endsAt: { type: DATE },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const CollectionItem = define("CollectionItem", "collection_items", withAudit({
    collectionItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    collectionId: { type: INTEGER, allowNull: false },
    designId: { type: INTEGER, allowNull: false },
    sort: { type: INTEGER, defaultValue: 0 },
  }), { indexes: [{ name: "collection_items_unique", unique: true, fields: ["collectionId", "designId"] }] });

  const Listing = define("Listing", "listings", withAudit({
    listingId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    designId: { type: INTEGER, allowNull: false },
    productTypeId: { type: INTEGER, allowNull: false },
    enabled: { type: BOOLEAN, allowNull: false, defaultValue: true },
    defaultProductStyleId: { type: INTEGER, allowNull: false },
    defaultStyleColourId: { type: INTEGER },
    productStyleIds: { type: JSON }, // sub types sold; null = all styles of the type
    popularityScore: { type: DECIMAL(12, 4), defaultValue: 0 },
  }), { indexes: [{ unique: true, fields: ["designId", "productTypeId"] }, { fields: ["productTypeId", "enabled"] }] });

  // Rows exist only where the owner overrides the style default (doc 05 §5.3).
  const ListingPrice = define("ListingPrice", "listing_prices", withAudit({
    listingPriceId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    listingId: { type: INTEGER, allowNull: false },
    productStyleId: { type: INTEGER, allowNull: false },
    price: { type: BIGINT, allowNull: false },
    mrp: { type: BIGINT, allowNull: false },
  }), { indexes: [{ name: "listing_prices_unique", unique: true, fields: ["listingId", "productStyleId"] }] });

  const ListingColour = define("ListingColour", "listing_colours", withAudit({
    listingColourId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    listingId: { type: INTEGER, allowNull: false },
    styleColourId: { type: INTEGER, allowNull: false },
  }), { indexes: [{ name: "listing_colours_unique", unique: true, fields: ["listingId", "styleColourId"] }] });

  const Placement = define("Placement", "placements", withAudit({
    placementId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    listingId: { type: INTEGER, allowNull: false },
    productStyleId: { type: INTEGER, allowNull: false },
    view: { type: STRING(10), allowNull: false },
    version: { type: INTEGER, allowNull: false },
    x: { type: DECIMAL(8, 5), allowNull: false },
    y: { type: DECIMAL(8, 5), allowNull: false },
    scale: { type: DECIMAL(8, 5), allowNull: false },
    rotation: { type: DECIMAL(8, 3), allowNull: false, defaultValue: 0 },
    isCurrent: { type: BOOLEAN, allowNull: false, defaultValue: true },
  }), { indexes: [{ unique: true, fields: ["listingId", "productStyleId", "view", "version"] }] });

  const Render = define("Render", "renders", withAudit({
    renderId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    listingId: { type: INTEGER, allowNull: false },
    productStyleId: { type: INTEGER, allowNull: false },
    styleColourId: { type: INTEGER, allowNull: false },
    view: { type: STRING(10), allowNull: false },
    sizePx: { type: INTEGER, allowNull: false },
    format: { type: STRING(5), allowNull: false },
    inputHash: { type: STRING(64), allowNull: false, unique: true },
    storageKey: { type: STRING(300) },
    status: { type: STRING(10), allowNull: false, defaultValue: "queued" }, // queued | done | failed
    isDefaultColour: { type: BOOLEAN, defaultValue: false },
  }), { indexes: [{ fields: ["listingId"] }] });

  if (!Design.associations.listings) {
    Design.hasMany(Listing, { foreignKey: "designId", as: "listings" });
    Design.hasMany(DesignAsset, { foreignKey: "designId", as: "assets" });
    Design.hasMany(DesignEvent, { foreignKey: "designId", as: "events" });
    Design.belongsToMany(Tag, { through: DesignTag, foreignKey: "designId", otherKey: "tagId", as: "tags" });
    Design.belongsToMany(Collection, { through: CollectionItem, foreignKey: "designId", otherKey: "collectionId", as: "collections" });
    Collection.belongsToMany(Design, { through: CollectionItem, foreignKey: "collectionId", otherKey: "designId", as: "designs" });
    Listing.belongsTo(Design, { foreignKey: "designId", as: "design" });
    Listing.hasMany(ListingPrice, { foreignKey: "listingId", as: "prices" });
    Listing.hasMany(ListingColour, { foreignKey: "listingId", as: "colours" });
    Listing.hasMany(Placement, { foreignKey: "listingId", as: "placements" });
  }

  return { Design, DesignAsset, DesignEvent, Tag, DesignTag, Collection, CollectionItem, Listing, ListingPrice, ListingColour, Placement, Render };
};
