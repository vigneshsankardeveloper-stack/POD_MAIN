// ⑧ CMS, Config & Ops (doc 10 §10.9), adapted to MySQL.
// Doc names that clash with existing tables: menu_items -> nav_items (menus is the admin sidebar),
// notifications -> message_log (notifications is the staff bell). audit_logs is new.
const { DataTypes } = require("sequelize");
const { withAudit } = require("../../utils/audit");

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DATE, DATEONLY, TEXT } = DataTypes;

module.exports = (sequelize) => {
  const define = (name, table, attributes, options = {}) =>
    sequelize.models[name] || sequelize.define(name, attributes, { tableName: table, ...options });
  const id = { type: INTEGER, primaryKey: true, autoIncrement: true };

  const Banner = define("Banner", "banners", withAudit({
    id,
    title: { type: STRING(150), allowNull: false },
    desktopImageKey: { type: STRING(300) },
    mobileImageKey: { type: STRING(300) },
    linkUrl: { type: STRING(300) },
    placement: { type: STRING(12), allowNull: false, defaultValue: "home_hero", validate: { isIn: [["home_hero", "category"]] } },
    startsAt: { type: DATE },
    endsAt: { type: DATE },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const NavItem = define("NavItem", "nav_items", withAudit({
    id,
    parentId: { type: INTEGER },
    label: { type: STRING(80), allowNull: false },
    linkUrl: { type: STRING(300), allowNull: false },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const HomeSection = define("HomeSection", "home_sections", withAudit({
    id,
    type: { type: STRING(14), allowNull: false, validate: { isIn: [["new_drops", "featured", "collections", "categories", "meet_artist"]] } },
    title: { type: STRING(120), allowNull: false },
    config: { type: JSON },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const Page = define("Page", "pages", withAudit({
    id,
    slug: { type: STRING(120), allowNull: false, unique: true },
    title: { type: STRING(150), allowNull: false },
    body: { type: TEXT },
    seoTitle: { type: STRING(70) },
    seoDescription: { type: STRING(170) },
    published: { type: BOOLEAN, allowNull: false, defaultValue: false },
  }));

  const Faq = define("Faq", "faqs", withAudit({
    id,
    question: { type: STRING(300), allowNull: false },
    answer: { type: TEXT, allowNull: false },
    groupName: { type: STRING(80) },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const Announcement = define("Announcement", "announcements", withAudit({
    id,
    text: { type: STRING(200), allowNull: false },
    couponCode: { type: STRING(40) },
    startsAt: { type: DATE },
    endsAt: { type: DATE },
  }));

  const Setting = define("Setting", "settings", {
    key: { type: STRING(80), primaryKey: true },
    value: { type: JSON, allowNull: false },
    updatedBy: { type: INTEGER },
  }, { createdAt: false });

  const MessageLog = define("MessageLog", "message_log", {
    id,
    recipientType: { type: STRING(10), allowNull: false },
    recipientId: { type: INTEGER },
    channel: { type: STRING(10), allowNull: false },
    template: { type: STRING(60), allowNull: false },
    payload: { type: JSON },
    status: { type: STRING(10), allowNull: false, defaultValue: "queued" },
    providerMessageId: { type: STRING(80) },
    error: { type: STRING(300) },
    sentAt: { type: DATE },
  }, { updatedAt: false, indexes: [{ fields: ["status", "createdAt"] }] });

  const SearchQuery = define("SearchQuery", "search_queries", {
    id,
    q: { type: STRING(200), allowNull: false },
    resultsCount: { type: INTEGER, allowNull: false },
    customerId: { type: INTEGER },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }, { timestamps: false, indexes: [{ fields: ["at"] }] });

  const ListingDailyStat = define("ListingDailyStat", "listing_daily_stats", {
    listingId: { type: INTEGER, primaryKey: true },
    day: { type: DATEONLY, primaryKey: true },
    views: { type: INTEGER, defaultValue: 0 },
    addToCarts: { type: INTEGER, defaultValue: 0 },
    unitsSold: { type: INTEGER, defaultValue: 0 },
    revenue: { type: BIGINT, defaultValue: 0 },
  }, { timestamps: false });

  const AuditLog = define("AuditLog", "audit_logs", {
    id,
    staffId: { type: INTEGER },
    action: { type: STRING(60), allowNull: false },
    entity: { type: STRING(60), allowNull: false },
    entityId: { type: STRING(40) },
    before: { type: JSON },
    after: { type: JSON },
    ip: { type: STRING(45) },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }, { timestamps: false, indexes: [{ fields: ["entity", "entityId", "at"] }, { fields: ["staffId", "at"] }] });

  return { Banner, NavItem, HomeSection, Page, Faq, Announcement, Setting, MessageLog, SearchQuery, ListingDailyStat, AuditLog };
};
