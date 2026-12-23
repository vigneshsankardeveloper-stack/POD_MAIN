import express from "express";
import Notification from "../models/notifications";
import { authenticateToken } from "../middlewares/verification";

const router = express.Router();

router.get("/", authenticateToken(), async (req, res) => {
  try {
    const data = await Notification(req.sequelize).findAll({
      where: { userId: req.user.userId, isRemoved: false },
      order: [["notificationId", "DESC"]],
      limit: 50,
    });
    return res.status(200).json({ status: 200, data });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

router.put("/:id/read", authenticateToken(), async (req, res) => {
  try {
    await Notification(req.sequelize).update(
      { isRead: true },
      { where: { notificationId: req.params.id, userId: req.user.userId } }
    );
    return res.status(200).json({ status: 200, message: "Marked as read" });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

export default router;
