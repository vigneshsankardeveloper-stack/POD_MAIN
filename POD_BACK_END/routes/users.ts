import type { Response } from "express";
import type { Req } from "../types";
import express from "express";
import User from "../models/user";
import Role from "../models/roles";
import { hashPassword } from "../utils/hashings";
import { cookieOptions, signToken } from "../utils/loginFunctions";
import { authenticateToken, requireMenu, isSuperAdmin } from "../middlewares/verification";
import { DEPARTMENTS } from "./static-data";
import { handle, plain, writeAudit } from "../services/platform";
import { isPhotoKey, savePhoto, sendPhoto } from "../utils/userPhotos";
import { Op } from "sequelize";

const router = express.Router();
const ROUTE = "/user-management";

// Only SUPER_ADMIN sees, edits or creates Super Admin users. Everyone else gets their ids treated as not found.
const superAdminRoleId = async (req: Req) =>
  (await Role(req.sequelize).findOne({ where: { roleCode: "SUPER_ADMIN" }, attributes: ["roleId"], raw: true }))?.roleId;
const hiddenRoleWhere = async (req: Req) => {
  if (isSuperAdmin(req)) return {};
  const id = await superAdminRoleId(req);
  return id ? { roleId: { [Op.ne]: id } } : {};
};
const refuseSuperAdminRole = async (req: Req, res: Response, roleId: number) => {
  if (isSuperAdmin(req) || Number(roleId) !== (await superAdminRoleId(req))) return false;
  res.status(403).json({ status: 403, message: "Only a Super Admin can give the Super Admin role", errors: { roleId: "Choose another role" } });
  return true;
};
const SAFE_ATTRIBUTES = { exclude: ["password", "verificationCode", "expirationTime"] };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[6-9]\d{9}$/; // 10-digit Indian mobile
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,100}$/;

const trimmed = (value: any) => (typeof value === "string" ? value.trim() : value);

// Username for a new user when none is sent: the email's local part ("priya.raman@x.com" -> "priya.raman"),
// with 2, 3, ... added if it is taken. Removed users keep their usernames (unique key), so they count as taken.
const generateUserName = async (req: Req, email: string) => {
  const clean = (value: any) => value.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 90);
  let base = clean(email.split("@")[0]);
  if (base.length < 3) base = `user.${base || "new"}`;
  for (let n = 1; n < 1000; n += 1) {
    const candidate = n === 1 ? base : `${base}${n}`;
    if (!(await User(req.sequelize).findOne({ where: { userName: candidate }, attributes: ["userId"] }))) return candidate;
  }
  throw new Error("Could not pick a free username; send one in userName");
};

// Returns { field: message } for every invalid field. isNew requires a password; userName is optional
// (generated from the email when left out).
const validateUser = (body: any, isNew: any) => {
  const errors: Record<string, string> = {};
  const userName = trimmed(body.userName);
  const name = trimmed(body.name);
  const email = trimmed(body.email);
  const phone = trimmed(body.phone);
  const department = trimmed(body.department);

  if (isNew) {
    if (userName && !USERNAME_PATTERN.test(userName)) {
      errors.userName = "3-100 characters: letters, numbers, dot, dash or underscore";
    }
    if (!body.password) errors.password = "Password is required";
    else if (String(body.password).length < 10) errors.password = "Password must be at least 10 characters";
  }
  if (!name) errors.name = "Name is required";
  else if (name.length > 150) errors.name = "Name must be at most 150 characters";
  if (!email) errors.email = "Email is required (login codes are sent there)";
  else if (!EMAIL_PATTERN.test(email) || email.length > 150) errors.email = "Enter a valid email";
  if (!phone) errors.phone = "Phone number is required";
  else if (!PHONE_PATTERN.test(phone)) errors.phone = "Enter a 10-digit mobile number";
  if (department && !DEPARTMENTS.includes(department)) errors.department = "Choose a department from the list";
  if (!body.roleId || !Number.isInteger(Number(body.roleId))) errors.roleId = "Role is required";
  if (body.dateOfBirth && Number.isNaN(Date.parse(body.dateOfBirth))) errors.dateOfBirth = "Enter a valid date";
  if (body.photoKey && !isPhotoKey(body.photoKey)) errors.photoKey = "Upload the photo again";
  return errors;
};

const badRequest = (res: Response, errors: any) =>
  res.status(400).json({ status: 400, message: Object.values(errors)[0], errors });

// Checks the role exists and userName/email are not taken by another (non-removed) user.
const checkConflicts = async (req: Req, { userName, email, roleId }: { userName?: string; email: string; roleId: number }, excludeId?: number) => {
  const errors: Record<string, string> = {};
  const role = await Role(req.sequelize).findOne({ where: { roleId: roleId, isActive: true, isRemoved: false } });
  if (!role) errors.roleId = "Selected role does not exist";
  const notSelf = excludeId ? { userId: { [Op.ne]: excludeId } } : {};
  if (userName && (await User(req.sequelize).findOne({ where: { userName, ...notSelf } }))) {
    errors.userName = "This username is already taken";
  }
  if (email && (await User(req.sequelize).findOne({ where: { email, isRemoved: false, ...notSelf } }))) {
    errors.email = "Another user already has this email";
  }
  return errors;
};

// Profile photo: raw image body, returns { key } to save as the user's photoKey.
router.post("/photo", authenticateToken(), requireMenu(ROUTE, "write"), express.raw({ type: () => true, limit: "10mb" }), handle(async (req) =>
  ({ status: 201, message: "Photo uploaded", data: { key: await savePhoto(req.body) } })));
router.get("/photos/:file", authenticateToken(), handle((req, res) => sendPhoto(res, req.params.file)));

// List users that are not removed, with their role.
router.get("/", authenticateToken(), requireMenu(ROUTE, "read"), async (req, res) => {
  try {
    const users = await User(req.sequelize).findAll({
      where: { isRemoved: false, ...(await hiddenRoleWhere(req)) },
      attributes: SAFE_ATTRIBUTES,
      order: [["userId", "DESC"]],
      raw: true,
    });
    const roles = await Role(req.sequelize).findAll({ raw: true });
    const roleById = Object.fromEntries(roles.map((role) => [role.roleId, role]));
    // Names of the users who created/updated these rows (they may since have been removed).
    const auditorIds = [...new Set(users.flatMap((user) => [user.createdBy, user.updatedBy]).filter(Boolean))];
    const auditors = auditorIds.length
      ? await User(req.sequelize).findAll({ where: { userId: auditorIds }, attributes: ["userId", "name"], raw: true })
      : [];
    const nameById = Object.fromEntries(auditors.map((auditor) => [auditor.userId, auditor.name]));
    const data = users.map((user) => ({
      ...user,
      roleCode: roleById[user.roleId]?.roleCode || null,
      roleName: roleById[user.roleId]?.roleName || null,
      createdByName: nameById[user.createdBy] || null,
      updatedByName: nameById[user.updatedBy] || null,
    }));
    return res.status(200).json({ status: 200, data });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

router.post("/", authenticateToken(), requireMenu(ROUTE, "write"), async (req, res) => {
  try {
    const errors = validateUser(req.body, true);
    if (Object.keys(errors).length) return badRequest(res, errors);

    const values = {
      userName: trimmed(req.body.userName),
      department: trimmed(req.body.department) || null,
      name: trimmed(req.body.name),
      email: trimmed(req.body.email).toLowerCase(),
      phone: trimmed(req.body.phone),
      dateOfBirth: req.body.dateOfBirth || null,
      photoKey: req.body.photoKey || null,
      roleId: Number(req.body.roleId),
      isActive: req.body.isActive === undefined ? true : Boolean(req.body.isActive),
    };
    if (await refuseSuperAdminRole(req, res, values.roleId)) return;
    const conflicts = await checkConflicts(req, values);
    if (Object.keys(conflicts).length) return res.status(409).json({ status: 409, message: Object.values(conflicts)[0], errors: conflicts });
    if (!values.userName) values.userName = await generateUserName(req, values.email);

    const user = await User(req.sequelize).create({
      ...values,
      password: await hashPassword(req.body.password),
      isRemoved: false,
    });
    await writeAudit(req, "create", "User", user.userId, null, plain(user));
    return res.status(201).json({ status: 201, message: "User created", data: { userId: user.userId, userName: user.userName } });
  } catch (error) {
    return res.status(400).json({ status: 400, message: error.message });
  }
});

router.put("/:id", authenticateToken(), requireMenu(ROUTE, "write"), async (req, res) => {
  try {
    const user = await User(req.sequelize).findOne({ where: { userId: req.params.id, isRemoved: false, ...(await hiddenRoleWhere(req)) } });
    if (!user) return res.status(404).json({ status: 404, message: "User not found" });

    const errors = validateUser(req.body, false);
    // A Super Admin can also change anyone's username (their own too) and set a new password.
    const superAdmin = isSuperAdmin(req);
    const newUserName = superAdmin && req.body.userName !== undefined ? trimmed(req.body.userName) : undefined;
    const newPassword = superAdmin && req.body.password ? String(req.body.password) : "";
    if (newUserName !== undefined && newUserName !== user.userName && !USERNAME_PATTERN.test(newUserName || "")) {
      errors.userName = "3-100 characters: letters, numbers, dot, dash or underscore";
    }
    if (newPassword && newPassword.length < 10) errors.password = "Password must be at least 10 characters";
    if (Object.keys(errors).length) return badRequest(res, errors);

    const values = {
      ...("department" in req.body ? { department: trimmed(req.body.department) || null } : {}), // optional; the UI no longer sends it
      name: trimmed(req.body.name),
      email: trimmed(req.body.email).toLowerCase(),
      phone: trimmed(req.body.phone),
      // Not on every form: keep the stored value when it is not sent.
      dateOfBirth: "dateOfBirth" in req.body ? req.body.dateOfBirth || null : user.dateOfBirth,
      photoKey: "photoKey" in req.body ? req.body.photoKey || null : user.photoKey,
      roleId: Number(req.body.roleId),
      isActive: req.body.isActive === undefined ? user.isActive : Boolean(req.body.isActive),
      ...(newUserName !== undefined && newUserName !== user.userName ? { userName: newUserName } : {}),
    };
    if (user.userId === req.user.userId && (!values.isActive || values.roleId !== user.roleId)) {
      return res.status(400).json({ status: 400, message: "You cannot deactivate yourself or change your own role" });
    }
    if (await refuseSuperAdminRole(req, res, values.roleId)) return;
    const conflicts = await checkConflicts(req, values, user.userId);
    if (Object.keys(conflicts).length) return res.status(409).json({ status: 409, message: Object.values(conflicts)[0], errors: conflicts });

    const before = plain(user);
    await user.update({ ...values, ...(newPassword ? { password: await hashPassword(newPassword) } : {}) });
    await writeAudit(req, newPassword ? "update_with_password" : "update", "User", user.userId, before, plain(user));
    // Your own new username: put it in your session too, so the top bar and audit entries show it right away.
    if (user.userId === req.user.userId && values.userName) {
      res.cookie(String(process.env.COOKIE), signToken({ ...req.user, userName: values.userName }), cookieOptions());
    }
    return res.status(200).json({ status: 200, message: "User updated" });
  } catch (error) {
    return res.status(400).json({ status: 400, message: error.message });
  }
});

// Soft delete: the row stays. The audit hook sets isActive = 0, removedAt and removedBy.
router.delete("/:id", authenticateToken(), requireMenu(ROUTE, "delete"), async (req, res) => {
  try {
    const user = await User(req.sequelize).findOne({ where: { userId: req.params.id, isRemoved: false, ...(await hiddenRoleWhere(req)) } });
    if (!user) return res.status(404).json({ status: 404, message: "User not found" });
    if (user.userId === req.user.userId) {
      return res.status(400).json({ status: 400, message: "You cannot remove yourself" });
    }
    const before = plain(user);
    await user.update({ isRemoved: true, verificationCode: null, expirationTime: null });
    await writeAudit(req, "remove", "User", user.userId, before, null);
    return res.status(200).json({ status: 200, message: "User removed" });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

export default router;
