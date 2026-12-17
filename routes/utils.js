const express = require("express");

const router = express.Router();

// Public health check (also confirms the DB connection).
router.get("/health", async (req, res) => {
  try {
    await req.sequelize.authenticate();
    return res.status(200).json({ status: 200, message: "ok" });
  } catch (error) {
    return res.status(503).json({ status: 503, message: error.message });
  }
});

module.exports = router;
