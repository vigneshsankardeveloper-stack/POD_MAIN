import express from "express";
import { Op } from "sequelize";
import User from "../models/user";
import Role from "../models/roles";
import SwitchedUserLogs from "../models/switchedUserLogs";
import { loginUser, cookieOptions } from "../utils/loginFunctions";
import { writeSignInAudit } from "../services/platform";
import { authenticateToken } from "../middlewares/verification";
import { getInitialRoute } from "./auth";
import type { Req } from "../types";

const router = express.Router();

// The real person behind this session: the Super Admin who switched in, or the signed-in user. Null unless that person is a SUPER_ADMIN.
const superAdminBehind = async (req: Req) => {
  const originalUserId = req.user.orginalUser || req.user.userId;
  const original = await User(req.sequelize).findOne({ where: { userId: originalUserId, isActive: true, isRemoved: false } });
  const role = original && (await Role(req.sequelize).findByPk(original.roleId));
  return role?.roleCode === "SUPER_ADMIN" ? original : null;
};

// Users a Super Admin can switch into: every active user except Super Admins (their own actions stay their own).
router.get("/users", authenticateToken(), async (req, res) => {
  try {
    const original = await superAdminBehind(req);
    if (!original) return res.status(403).json({ status: 403, message: "Only a Super Admin can switch users" });
    const roles = await Role(req.sequelize).findAll({ where: { isRemoved: false }, raw: true });
    const roleById = Object.fromEntries(roles.map((role) => [role.roleId, role]));
    const superRoleIds = roles.filter((role) => role.roleCode === "SUPER_ADMIN").map((role) => role.roleId);
    const users = await User(req.sequelize).findAll({
      where: { isActive: true, isRemoved: false, ...(superRoleIds.length ? { roleId: { [Op.notIn]: superRoleIds } } : {}) },
      attributes: ["userId", "userName", "name", "email", "phone", "roleId", "photoKey", "isActive"],
      order: [["name", "ASC"]],
      raw: true,
    });
    const data = users.map((user) => ({
      ...user,
      roleCode: roleById[user.roleId]?.roleCode || null,
      roleName: roleById[user.roleId]?.roleName || null,
      isCurrent: user.userId === req.user.userId,
    }));
    return res.status(200).json({ status: 200, data });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// SUPER_ADMIN logs in as another POD user; the token keeps orginalUser so they can switch back.
// Switching to your own userId ends the switch. Another Super Admin cannot be switched into.
router.post("/switch-accounts", authenticateToken(), async (req, res) => {
  try {
    const original = await superAdminBehind(req);
    if (!original) return res.status(403).json({ status: 403, message: "Not allowed" });
    const originalUserId = original.userId;

    const target = await User(req.sequelize).findOne({ where: { userId: req.body?.userId, isActive: true, isRemoved: false } });
    if (!target) return res.status(404).json({ status: 404, message: "User not found" });
    const targetRole = await Role(req.sequelize).findByPk(target.roleId);
    const isSwitchingBack = target.userId === originalUserId;
    if (!isSwitchingBack && targetRole?.roleCode === "SUPER_ADMIN") {
      return res.status(403).json({ status: 403, message: "You cannot switch into another Super Admin" });
    }

    await SwitchedUserLogs(req.sequelize).create({
      originalUserId,
      switchedToUserId: target.userId,
      ip: req.ip,
      userAgent: req.headers["user-agent"],
    });

    await writeSignInAudit(req, isSwitchingBack ? "switch_account_back" : "switch_account", originalUserId, { switchedTo: target.userName });

    res.clearCookie(String(process.env.COOKIE), cookieOptions());
    await loginUser(req, res, target, targetRole, isSwitchingBack ? undefined : originalUserId);
    const initialRoute = await getInitialRoute(req.sequelize, target.roleId);
    return res.status(200).json({ status: 200, message: isSwitchingBack ? "Switched back to your account" : `Switched to ${target.name || target.userName}`, initialRoute });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

export default router;
