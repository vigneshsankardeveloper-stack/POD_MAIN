const express = require("express");

const router = express.Router();

// No /api prefix.
router.use("/auth", require("./auth"));
router.use("/users", require("./users"));
router.use("/layout", require("./layout"));
router.use("/static-data", require("./static-data"));
router.use("/notifications", require("./notifications"));
router.use("/utils", require("./utils"));
router.use("/sudo", require("./sudo"));
router.use("/roles", require("./roles"));
router.use("/menus", require("./menus"));

// Public storefront (read-only, no login)
router.use("/store", require("./store"));

// POD admin console (each route is guarded by its menu's role flags)
router.use("/admin", require("./admin/catalog"));
router.use("/admin/designs", require("./admin/designs"));
router.use("/admin", require("./admin/orders"));
router.use("/admin", require("./admin/store"));
router.use("/admin", require("./admin/reports"));

module.exports = router;
