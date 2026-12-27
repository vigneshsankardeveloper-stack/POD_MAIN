import express from "express";
import authRoutes from "./auth";
import usersRoutes from "./users";
import layoutRoutes from "./layout";
import staticDataRoutes from "./static-data";
import notificationsRoutes from "./notifications";
import utilsRoutes from "./utils";
import sudoRoutes from "./sudo";
import rolesRoutes from "./roles";
import menusRoutes from "./menus";
import storeRoutes from "./store";
import storeTrackingRoutes from "./store-tracking";
import storeContentRoutes from "./store-content";
import storeCustomerRoutes from "./store-customer";
import storeOwnDesignRoutes from "./store-own-designs";
import adminCatalogRoutes from "./admin/catalog";
import adminDesignsRoutes from "./admin/designs";
import adminOrdersRoutes from "./admin/orders";
import adminStoreRoutes from "./admin/store";
import adminReportsRoutes from "./admin/reports";
import adminTrackingRoutes from "./admin/tracking";
import adminInsightsRoutes from "./admin/insights";
import adminApiKeysRoutes from "./admin/apiKeys";
import adminAnnouncementSendsRoutes from "./admin/announcementSends";

const router = express.Router();

// No /api prefix.
router.use("/auth", authRoutes);
router.use("/users", usersRoutes);
router.use("/layout", layoutRoutes);
router.use("/static-data", staticDataRoutes);
router.use("/notifications", notificationsRoutes);
router.use("/utils", utilsRoutes);
router.use("/sudo", sudoRoutes);
router.use("/roles", rolesRoutes);
router.use("/menus", menusRoutes);

// Public storefront (no login): the catalogue is read-only; tracking takes the visitor's cart, wishlist and page views
router.use("/store", storeTrackingRoutes);
router.use("/store", storeRoutes);
router.use("/store", storeContentRoutes);
router.use("/store", storeOwnDesignRoutes);
// Signed-in shoppers: cart totals, checkout, account, returns and tracking
router.use("/store", storeCustomerRoutes);

// POD admin console (each route is guarded by its menu's role flags)
router.use("/admin", adminCatalogRoutes);
router.use("/admin/designs", adminDesignsRoutes);
router.use("/admin", adminOrdersRoutes);
// Before the store routes: their Announcements CRUD guard would demand write access for the preview.
router.use("/admin", adminAnnouncementSendsRoutes);
router.use("/admin", adminStoreRoutes);
router.use("/admin", adminReportsRoutes);
router.use("/admin", adminTrackingRoutes);
router.use("/admin", adminInsightsRoutes);
router.use("/admin", adminApiKeysRoutes);

export default router;
