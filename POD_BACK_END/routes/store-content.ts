// Public storefront content the admin manages (no login, read-only): announcement, menu, pages, FAQs, collections and
// home sections. Only rows that are active, published and inside their dates; staff fields are never sent.
import express from "express";
import { Op, type Sequelize } from "sequelize";
import { pod } from "../models/pod";
import { getSettings, handle, need } from "../services/platform";
import { mediaUrl } from "../utils/mediaFiles";

const router = express.Router();
const live = { isRemoved: false, isActive: true };

/** Where clause: started (or no start date) and not ended (or no end date). */
export const runningNow = () => {
  const now = new Date();
  return {
    [Op.and]: [
      { [Op.or]: [{ startsAt: null }, { startsAt: { [Op.lte]: now } }] },
      { [Op.or]: [{ endsAt: null }, { endsAt: { [Op.gt]: now } }] },
    ],
  };
};

const json = (value: any): any => { try { return (typeof value === "string" ? JSON.parse(value) : value) || {}; } catch { return {}; } };
const idList = (value: any): number[] => (Array.isArray(value) ? value.map(Number).filter((id) => Number.isInteger(id) && id > 0) : []);

// The products (listings on sale) of a collection. manual: the designs picked in the studio.
// rule: any of tagIds (synonyms included) and any of productTypeIds; an empty rule matches nothing.
const listingIdsOf = async (sequelize: Sequelize, collection: any): Promise<number[]> => {
  const m = pod(sequelize);
  const where: Record<string, any> = { ...live, enabled: true };
  if (collection.type === "rule") {
    const rule = json(collection.rule);
    const tagIds = idList(rule.tagIds);
    const productTypeIds = idList(rule.productTypeIds);
    if (!tagIds.length && !productTypeIds.length) return [];
    if (productTypeIds.length) where.productTypeId = productTypeIds;
    if (tagIds.length) {
      const synonyms = await m.Tag.findAll({ where: { ...live, synonymOfTagId: tagIds }, attributes: ["tagId"], raw: true });
      const tagged = await m.DesignTag.findAll({ where: { ...live, tagId: [...tagIds, ...synonyms.map((t: any) => t.tagId)] }, attributes: ["designId"], raw: true });
      where.designId = tagged.map((t: any) => t.designId);
    }
  } else {
    const picked = await m.CollectionItem.findAll({ where: { ...live, collectionId: collection.collectionId }, attributes: ["designId"], raw: true });
    where.designId = picked.map((i: any) => i.designId);
  }
  const rows = await m.Listing.findAll({
    where,
    include: [
      { model: m.Design, as: "design", required: true, where: { ...live, status: "published" }, attributes: [] },
      { model: m.ProductType, as: "productType", required: true, where: live, attributes: [] },
    ],
    attributes: ["listingId"],
    order: [["popularityScore", "DESC"], ["listingId", "DESC"]],
    limit: 200,
  });
  return rows.map((l: any) => l.listingId);
};

// Running collections that have something to buy.
const openCollections = async (sequelize: Sequelize) => {
  const rows = await pod(sequelize).Collection.findAll({ where: { ...live, ...runningNow() }, order: [["sort", "ASC"], ["collectionId", "DESC"]], limit: 50 });
  const all = await Promise.all(rows.map(async (c: any) => ({ collectionId: c.collectionId, slug: c.slug, title: c.title, intro: c.intro || null, banner: mediaUrl(c.bannerKey), listingIds: await listingIdsOf(sequelize, c) })));
  return all.filter((c) => c.listingIds.length);
};

// An offer is not shown once its code is off, out of date or used up.
const couponWorks = async (sequelize: Sequelize, code: string) => {
  const m = pod(sequelize);
  const coupon = await m.Coupon.findOne({ where: { ...live, code, ...runningNow() } });
  return Boolean(coupon) && (coupon.globalLimit == null || (await m.CouponRedemption.count({ where: { couponId: coupon.couponId } })) < coupon.globalLimit);
};

// GET /store/site: what every page's header and footer need.
router.get("/site", handle(async (req) => {
  const m = pod(req.sequelize);
  const [settings, announcement, nav, pages, faqs, collections, freeRules] = await Promise.all([
    getSettings(req.sequelize),
    m.Announcement.findOne({ where: { ...live, ...runningNow() }, order: [["announcementId", "DESC"]] }),
    m.NavItem.findAll({ where: live, order: [["sort", "ASC"], ["navItemId", "ASC"]], raw: true }),
    m.Page.findAll({ where: { ...live, published: true, body: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }] } }, attributes: ["slug", "title"], order: [["title", "ASC"]], raw: true }),
    m.Faq.count({ where: live }),
    openCollections(req.sequelize),
    m.ShippingRule.findAll({ where: { ...live, fee: 0 }, attributes: ["minOrder"], raw: true }),
  ]);
  const offer = announcement && (!announcement.couponCode || (await couponWorks(req.sequelize, announcement.couponCode))) ? announcement : null;
  const item = (n: any) => ({ navItemId: n.navItemId, label: n.label, link: n.linkUrl });
  return {
    data: {
      announcement: offer ? { text: offer.text, couponCode: offer.couponCode || null } : null,
      nav: nav.filter((n: any) => !n.parentNavItemId).map((n: any) => ({ ...item(n), children: nav.filter((c: any) => c.parentNavItemId === n.navItemId).map(item) })),
      pages,
      hasFaqs: faqs > 0,
      hasCollections: collections.length > 0,
      freeShippingFrom: freeRules.length ? Math.min(...freeRules.map((r: any) => Number(r.minOrder))) : null,
      returnDays: Number(settings.get("returns.windowDays")),
      cod: Boolean(settings.get("cod.enabled")),
      whatsapp: String(settings.get("store.whatsappNumber") || "") || null,
      maintenance: Boolean(settings.get("store.maintenanceMode")),
    },
  };
}));

// GET /store/pages/:slug
router.get("/pages/:slug", handle(async (req) => {
  const page = await pod(req.sequelize).Page.findOne({ where: { ...live, published: true, slug: String(req.params.slug) }, attributes: ["slug", "title", "body", "seoTitle", "seoDescription", "updatedAt"], raw: true });
  need(page, "Page not found", 404);
  return { data: page };
}));

// GET /store/faqs
router.get("/faqs", handle(async (req) => ({
  data: await pod(req.sequelize).Faq.findAll({ where: live, attributes: ["faqId", "question", "answer", "groupName"], order: [["groupName", "ASC"], ["sort", "ASC"], ["faqId", "ASC"]], raw: true }),
})));

// GET /store/collections, GET /store/collections/:slug: load the products with /store/products?ids=
router.get("/collections", handle(async (req) => ({ data: await openCollections(req.sequelize) })));
router.get("/collections/:slug", handle(async (req) => {
  const collection = (await openCollections(req.sequelize)).find((c) => c.slug === req.params.slug);
  need(collection, "Collection not found", 404);
  return { data: collection };
}));

// GET /store/home-sections: the blocks set in the admin, in order. config: { limit, collectionIds, listingIds, text, link }.
router.get("/home-sections", handle(async (req) => {
  const rows = await pod(req.sequelize).HomeSection.findAll({ where: live, order: [["sort", "ASC"], ["homeSectionId", "ASC"]], limit: 20 });
  if (!rows.length) return { data: [] };
  const collections = await openCollections(req.sequelize);
  return {
    data: rows.map((row: any) => {
      const config = json(row.config);
      const wanted = idList(config.collectionIds);
      const chosen = wanted.length ? collections.filter((c) => wanted.includes(c.collectionId)) : collections;
      const section: Record<string, any> = { homeSectionId: row.homeSectionId, type: row.type, title: row.title, limit: Math.min(Math.max(Number(config.limit) || 8, 1), 24) };
      if (row.type === "collections") section.collections = chosen;
      // featured: the products named, else those of the collections named, else null (the most popular ones).
      if (row.type === "featured") section.listingIds = idList(config.listingIds).length ? idList(config.listingIds) : wanted.length ? [...new Set(chosen.flatMap((c) => c.listingIds))] : null;
      if (row.type === "meet_artist") Object.assign(section, { text: config.text ? String(config.text) : null, link: config.link ? String(config.link) : null });
      return section;
    }),
  };
}));

export default router;
