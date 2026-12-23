import express from "express";
import User from "../models/user";
import Role from "../models/roles";
import SwitchedUserLogs from "../models/switchedUserLogs";
import { loginUser, cookieOptions } from "../utils/loginFunctions";
import { writeSignInAudit } from "../services/platform";
import { authenticateToken } from "../middlewares/verification";

const router = express.Router();

// SUPER_ADMIN logs in as another POD user; the token keeps orginalUser so they can switch back.
router.post("/switch-accounts", authenticateToken(), async (req, res) => {
  try {
    const originalUserId = req.user.orginalUser || req.user.userId;
    const original = await User(req.sequelize).findByPk(originalUserId);
    const originalRole = original && (await Role(req.sequelize).findByPk(original.roleId));
    if (!originalRole || originalRole.roleCode !== "SUPER_ADMIN") {
      return res.status(403).json({ status: 403, message: "Not allowed" });
    }

    const target = await User(req.sequelize).findOne({ where: { userId: req.body.userId, isActive: true, isRemoved: false } });
    if (!target) return res.status(404).json({ status: 404, message: "User not found" });
    const targetRole = await Role(req.sequelize).findByPk(target.roleId);

    await SwitchedUserLogs(req.sequelize).create({
      originalUserId,
      switchedToUserId: target.userId,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    await writeSignInAudit(req, "switch_account", originalUserId, { switchedTo: target.userName });

    res.clearCookie(String(process.env.COOKIE), cookieOptions());
    const isSwitchingBack = target.userId === originalUserId;
    await loginUser(req, res, target, targetRole, isSwitchingBack ? undefined : originalUserId);
    return res.status(200).json({ status: 200, message: `Switched to ${target.userName}` });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

export default router;
