// ⑧ CMS, Config & Ops (doc 10 §10.9), adapted to MySQL.
// Doc names that clash with existing tables: menu_items -> nav_items (menus is the admin sidebar),
// notifications -> message_log (notifications is the staff bell). audit_logs is new.
import { DataTypes, type Sequelize } from "sequelize";
import { definer } from "./define";
import { withAudit } from "../../utils/audit";

const { INTEGER, BIGINT, STRING, BOOLEAN, JSON, DATE, DATEONLY, TEXT } = DataTypes;

export default (sequelize: Sequelize) => {
  const define = definer(sequelize);

  const Banner = define("Banner", "banners", withAudit({
    bannerId: { type: INTEGER, primaryKey: true, autoIncrement: true },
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
    navItemId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    parentNavItemId: { type: INTEGER },
    label: { type: STRING(80), allowNull: false },
    linkUrl: { type: STRING(300), allowNull: false },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const HomeSection = define("HomeSection", "home_sections", withAudit({
    homeSectionId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    type: { type: STRING(14), allowNull: false, validate: { isIn: [["new_drops", "featured", "collections", "categories", "meet_artist"]] } },
    title: { type: STRING(120), allowNull: false },
    config: { type: JSON },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const Page = define("Page", "pages", withAudit({
    pageId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    slug: { type: STRING(120), allowNull: false, unique: true },
    title: { type: STRING(150), allowNull: false },
    body: { type: TEXT },
    seoTitle: { type: STRING(70) },
    seoDescription: { type: STRING(170) },
    published: { type: BOOLEAN, allowNull: false, defaultValue: false },
  }));

  const Faq = define("Faq", "faqs", withAudit({
    faqId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    question: { type: STRING(300), allowNull: false },
    answer: { type: TEXT, allowNull: false },
    groupName: { type: STRING(80) },
    sort: { type: INTEGER, defaultValue: 0 },
  }));

  const Announcement = define("Announcement", "announcements", withAudit({
    announcementId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    text: { type: STRING(200), allowNull: false },
    couponCode: { type: STRING(40) },
    startsAt: { type: DATE },
    endsAt: { type: DATE },
  }));

  const Setting = define("Setting", "settings", withAudit({
    settingId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    key: { type: STRING(80), allowNull: false },
    value: { type: JSON, allowNull: false },
  }), { indexes: [{ name: "settings_unique", unique: true, fields: ["key"] }] });

  // Admin Config > API Keys: groups (e.g. AWS, Shiprocket) of variables (NAME = value). A variable takes over from the
  // same name in .env. Values are encrypted with ENCRYPTION_SECRET; names are unique among variables not removed.
  const ApiKeyGroup = define("ApiKeyGroup", "api_key_groups", withAudit({
    apiKeyGroupId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: STRING(80), allowNull: false },
    description: { type: STRING(300) },
  }));
  const ApiKeyVariable = define("ApiKeyVariable", "api_key_variables", withAudit({
    apiKeyVariableId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    apiKeyGroupId: { type: INTEGER, allowNull: false },
    name: { type: STRING(80), allowNull: false },
    valueEnc: { type: TEXT, allowNull: false },
    isSecret: { type: BOOLEAN, allowNull: false, defaultValue: true },
  }), { indexes: [{ fields: ["apiKeyGroupId"] }] });

  // One "send to customers" of an announcement, by email and/or WhatsApp; each message is a message_log row (announcementSendId).
  const AnnouncementSend = define("AnnouncementSend", "announcement_sends", withAudit({
    announcementSendId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    announcementId: { type: INTEGER, allowNull: false },
    channels: { type: JSON, allowNull: false }, // ["email", "whatsapp"]
    emailSubject: { type: STRING(150) },
    emailBody: { type: TEXT },
    whatsappBody: { type: TEXT },
    status: { type: STRING(10), allowNull: false, defaultValue: "sending" }, // sending | done
    total: { type: INTEGER, allowNull: false, defaultValue: 0 },
    sent: { type: INTEGER, allowNull: false, defaultValue: 0 },
    failed: { type: INTEGER, allowNull: false, defaultValue: 0 },
    skipped: { type: INTEGER, allowNull: false, defaultValue: 0 },
    finishedAt: { type: DATE },
  }), { indexes: [{ fields: ["announcementId"] }] });

  const MessageLog = define("MessageLog", "message_log", withAudit({
    messageLogId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    recipientType: { type: STRING(10), allowNull: false },
    recipientId: { type: INTEGER },
    channel: { type: STRING(10), allowNull: false },
    template: { type: STRING(60), allowNull: false },
    payload: { type: JSON },
    status: { type: STRING(10), allowNull: false, defaultValue: "queued" },
    providerMessageId: { type: STRING(80) },
    announcementSendId: { type: INTEGER }, // announcement_sends.announcementSendId, for messages sent from an announcement
    destination: { type: STRING(160) }, // the email address or phone number used, as it was then
    error: { type: STRING(300) },
    sentAt: { type: DATE },
  }), { indexes: [{ fields: ["status", "createdAt"] }] });

  const SearchQuery = define("SearchQuery", "search_queries", withAudit({
    searchQueryId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    q: { type: STRING(200), allowNull: false },
    resultsCount: { type: INTEGER, allowNull: false },
    customerId: { type: INTEGER },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["at"] }] });

  const ListingDailyStat = define("ListingDailyStat", "listing_daily_stats", withAudit({
    listingDailyStatId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    listingId: { type: INTEGER, allowNull: false },
    day: { type: DATEONLY, allowNull: false },
    views: { type: INTEGER, defaultValue: 0 },
    addToCarts: { type: INTEGER, defaultValue: 0 },
    unitsSold: { type: INTEGER, defaultValue: 0 },
    revenue: { type: BIGINT, defaultValue: 0 },
  }), { indexes: [{ name: "listing_daily_stats_unique", unique: true, fields: ["listingId", "day"] }] });

  const AuditLog = define("AuditLog", "audit_logs", withAudit({
    auditLogId: { type: INTEGER, primaryKey: true, autoIncrement: true },
    userId: { type: INTEGER },
    action: { type: STRING(60), allowNull: false },
    entity: { type: STRING(60), allowNull: false },
    entityId: { type: STRING(40) },
    before: { type: JSON },
    after: { type: JSON },
    menuRoute: { type: STRING(150) }, // admin menu it was done in; null for sign-ins
    ip: { type: STRING(45) },
    userAgent: { type: STRING(300) },
    at: { type: DATE, allowNull: false, defaultValue: DataTypes.NOW },
  }), { indexes: [{ fields: ["entity", "entityId", "at"] }, { fields: ["userId", "at"] }, { fields: ["menuRoute", "at"] }] });

  return { Banner, NavItem, HomeSection, Page, Faq, Announcement, Setting, ApiKeyGroup, ApiKeyVariable, AnnouncementSend, MessageLog, SearchQuery, ListingDailyStat, AuditLog };
};
