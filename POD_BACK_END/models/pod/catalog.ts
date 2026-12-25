// ② Catalog & Print Setup (doc 10 §10.4), adapted to MySQL.
// Money is integer paise (BIGINT), rates are basis points (1200 = 12%).
import { DataTypes, type Sequelize } from "sequelize";
import { definer } from "./define";
import { withAudit } from "../../utils/audit";

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DECIMAL, DATEONLY, DATE } = DataTypes;

export default (sequelize: Sequelize) => {
  const define = definer(sequelize);

  const PrintPartner = define("PrintPartner", "print_partners", withAudit({
    printPartnerId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: STRING(150), allowNull: false },
    contactEmail: { type: STRING(150) },
    contactPhone: { type: STRING(20) },
  }));

  const ProductType = define("ProductType", "product_types", withAudit({
    productTypeId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    slug: { type: STRING(100), allowNull: false, unique: true },
    name: { type: STRING(150), allowNull: false },
    category: { type: STRING(20), allowNull: false, validate: { isIn: [["clothing", "accessories", "prints"]] } },
    hsn: { type: STRING(10) },
    gstRateBp: { type: INTEGER, allowNull: false, defaultValue: 1200 },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const ProductStyle = define("ProductStyle", "product_styles", withAudit({
    productStyleId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    productTypeId: { type: INTEGER, allowNull: false },
    slug: { type: STRING(100), allowNull: false },
    name: { type: STRING(150), allowNull: false },
    defaultPrice: { type: BIGINT, allowNull: false },
    defaultMrp: { type: BIGINT, allowNull: false },
    productionCost: { type: BIGINT, allowNull: false, defaultValue: 0 },
    weightG: { type: INTEGER, defaultValue: 0 },
    sizeChart: { type: JSON },
    imageKey: { type: STRING(300) }, // main blank product photo (used when a colour has none)
  }), { indexes: [{ unique: true, fields: ["productTypeId", "slug"] }] });

  const StyleColour = define("StyleColour", "style_colours", withAudit({
    styleColourId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    productStyleId: { type: INTEGER, allowNull: false },
    name: { type: STRING(80), allowNull: false },
    hex: { type: STRING(9), allowNull: false },
    sort: { type: INTEGER, defaultValue: 0 },
    imageKey: { type: STRING(300) }, // blank product photo in this colour
  }), { indexes: [{ unique: true, fields: ["productStyleId", "name"] }] });

  const Sku = define("Sku", "skus", withAudit({
    skuId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    productStyleId: { type: INTEGER, allowNull: false },
    styleColourId: { type: INTEGER, allowNull: false },
    size: { type: STRING(20), allowNull: false },
    skuCode: { type: STRING(80), allowNull: false, unique: true },
    sizeSurcharge: { type: BIGINT, allowNull: false, defaultValue: 0 },
    stockStatus: { type: STRING(10), allowNull: false, defaultValue: "in_stock", validate: { isIn: [["in_stock", "low", "out"]] } },
    restockEta: { type: DATEONLY },
    stockUpdatedByType: { type: STRING(10) },
    stockUpdatedById: { type: INTEGER },
    stockUpdatedAt: { type: DATE },
  }), { indexes: [{ unique: true, fields: ["productStyleId", "styleColourId", "size"] }, { fields: ["stockStatus"] }] });

  const StockEvent = define("StockEvent", "stock_events", withAudit({
    stockEventId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    skuId: { type: INTEGER, allowNull: false },
    fromStatus: { type: STRING(10) },
    toStatus: { type: STRING(10), allowNull: false },
    actorType: { type: STRING(10), allowNull: false },
    actorId: { type: INTEGER },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["skuId"] }] });

  const PrintSpec = define("PrintSpec", "print_specs", withAudit({
    printSpecId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    productStyleId: { type: INTEGER, allowNull: false },
    version: { type: INTEGER, allowNull: false },
    printMethod: { type: STRING(15), allowNull: false, validate: { isIn: [["dtg", "sublimation", "uv", "paper"]] } },
    printWMm: { type: DECIMAL(8, 2), allowNull: false },
    printHMm: { type: DECIMAL(8, 2), allowNull: false },
    bleedMm: { type: DECIMAL(6, 2), defaultValue: 0 },
    safeZoneMm: { type: DECIMAL(6, 2), defaultValue: 0 },
    mirror: { type: BOOLEAN, defaultValue: false },
    underbaseMode: { type: STRING(15), defaultValue: "rip", validate: { isIn: [["rip", "separate_layer", "none"]] } },
    alphaThreshold: { type: INTEGER, defaultValue: 128 },
    outputFormat: { type: STRING(10), defaultValue: "png", validate: { isIn: [["png", "pdf_x"]] } },
    iccProfileKey: { type: STRING(300) },
    isCurrent: { type: BOOLEAN, allowNull: false, defaultValue: true },
  }), { indexes: [{ unique: true, fields: ["productStyleId", "version"] }] });

  const PrintArea = define("PrintArea", "print_areas", withAudit({
    printAreaId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    productStyleId: { type: INTEGER, allowNull: false },
    view: { type: STRING(10), allowNull: false, validate: { isIn: [["front", "back", "wrap"]] } },
    defaultBox: { type: JSON, allowNull: false }, // { x, y, w, h } normalised 0..1
  }), { indexes: [{ unique: true, fields: ["productStyleId", "view"] }] });

  const MockupTemplate = define("MockupTemplate", "mockup_templates", withAudit({
    mockupTemplateId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    productStyleId: { type: INTEGER, allowNull: false },
    styleColourId: { type: INTEGER, allowNull: false },
    view: { type: STRING(10), allowNull: false },
    version: { type: INTEGER, allowNull: false },
    baseImageKey: { type: STRING(300) },
    maskKey: { type: STRING(300) },
    quad: { type: JSON }, // [[x,y] x4] in base-image pixels
    displacementKey: { type: STRING(300) },
    displacementStrength: { type: DECIMAL(5, 2), defaultValue: 0 },
    shadingKey: { type: STRING(300) },
    highlightKey: { type: STRING(300) },
    isCurrent: { type: BOOLEAN, allowNull: false, defaultValue: true },
  }), { indexes: [{ unique: true, fields: ["productStyleId", "styleColourId", "view", "version"] }] });

  if (!ProductType.associations.styles) {
    ProductType.hasMany(ProductStyle, { foreignKey: "productTypeId", as: "styles" });
    ProductStyle.belongsTo(ProductType, { foreignKey: "productTypeId", as: "productType" });
    ProductStyle.hasMany(StyleColour, { foreignKey: "productStyleId", as: "colours" });
    ProductStyle.hasMany(Sku, { foreignKey: "productStyleId", as: "skus" });
    ProductStyle.hasMany(PrintSpec, { foreignKey: "productStyleId", as: "printSpecs" });
    ProductStyle.hasMany(PrintArea, { foreignKey: "productStyleId", as: "printAreas" });
    Sku.belongsTo(ProductStyle, { foreignKey: "productStyleId", as: "style" });
    Sku.belongsTo(StyleColour, { foreignKey: "styleColourId", as: "colour" });
    MockupTemplate.belongsTo(ProductStyle, { foreignKey: "productStyleId", as: "style" });
    MockupTemplate.belongsTo(StyleColour, { foreignKey: "styleColourId", as: "colour" });
  }

  return { PrintPartner, ProductType, ProductStyle, StyleColour, Sku, StockEvent, PrintSpec, PrintArea, MockupTemplate };
};
