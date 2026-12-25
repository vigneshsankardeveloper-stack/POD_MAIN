import type { Response } from "express";
import type { PodModels } from "../models/pod";
import type { Sequelize } from "sequelize";
import express from "express";
import { requiredEnv } from "../utils/env";
import crypto from "crypto";
import dayjs from "dayjs";
import jwt from "jsonwebtoken";
import User from "../models/user";
import Role from "../models/roles";
import Menu from "../models/menus";
import MenuRoleAssociation from "../models/menu_roles_association";
import { hashPassword } from "../utils/hashings";
import { generateOtp } from "../utils/generateOtp";
import { sendEmail } from "../utils/sendEmail";
import { loginUser, cookieOptions } from "../utils/loginFunctions";
import { authenticateToken } from "../middlewares/verification";
import { runAsUser } from "../utils/audit";
import { writeSignInAudit } from "../services/platform";

const router = express.Router();

// First menu the role can read; the frontend redirects there after login.
const getInitialRoute = async (sequelize: Sequelize, roleId: number) => {
  const allowed = await MenuRoleAssociation(sequelize).findAll({
    where: { roleId, isReadable: true, isActive: true, isRemoved: false },
    attributes: ["menuId"],
    raw: true,
  });
  if (!allowed.length) return "/";
  // First page in sidebar order: groups by their own position, then the pages inside them.
  // Parent menus (groups with submenus) are skipped: they have no page of their own.
  const menus = await Menu(sequelize).findAll({ where: { isActive: true, isRemoved: false }, raw: true });
  const byId = Object.fromEntries(menus.map((m) => [m.menuId, m]));
  const parentIds = new Set(menus.map((m) => m.parentMenuId).filter(Boolean));
  const allowedIds = new Set(allowed.map((row) => row.menuId));
  const position = (m: any): number => (byId[m.parentMenuId] || m).sortOrder;
  const [menu] = menus
    .filter((m) => allowedIds.has(m.menuId) && !parentIds.has(m.menuId))
    .sort((a, b) => position(a) - position(b) || a.sortOrder - b.sortOrder || a.menuId - b.menuId);
  return menu ? menu.route : "/";
};

// ---------------------------------------------------------------------------
// Two-step login: password, then a 6-digit code emailed to the user.
//   1. POST /auth/login       { userName, password } -> emails the code
//   2. POST /auth/verify-otp  { userName, otp }      -> sets the auth cookie
// The code is valid for 5 minutes and can be used once.
// ---------------------------------------------------------------------------
const LOGIN_OTP_MINUTES = 5;
const OTP_PATTERN = /^\d{6}$/;

const isNonEmptyString = (value: any) => typeof value === "string" && value.trim().length > 0;

// Time the code was sent, shown in the email so the newest one is easy to spot.
const sentAtLabel = () => new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata" });

const maskEmail = (email: string) => {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(local.length - 2, 1))}@${domain}`;
};

router.post("/login", async (req, res) => {
  try {
    const { userName, password } = req.body || {};
    const errors = [];
    if (!isNonEmptyString(userName)) errors.push("userName is required");
    else if (userName.trim().length > 100) errors.push("userName must be at most 100 characters");
    if (!isNonEmptyString(password)) errors.push("password is required");
    if (errors.length) return res.status(400).json({ status: 400, message: errors.join(", "), errors });

    // Exact reason for each failure (note: this tells anyone whether a username exists).
    const user = await User(req.sequelize).findOne({ where: { userName: userName.trim() } });
    if (!user) {
      return res.status(404).json({ status: 404, code: "USER_NOT_FOUND", message: `No user with username "${userName.trim()}"` });
    }
    if (user.isRemoved) {
      return res.status(403).json({ status: 403, code: "USER_REMOVED", message: "This user has been removed. Contact an administrator." });
    }
    if (!user.isActive) {
      return res.status(403).json({ status: 403, code: "USER_INACTIVE", message: "This user is inactive. Contact an administrator." });
    }
    if ((await hashPassword(password)) !== user.password) {
      await writeSignInAudit(req, "login_failed", user.userId, { reason: "Wrong password" });
      return res.status(401).json({ status: 401, code: "WRONG_PASSWORD", message: "Wrong password. Passwords are case-sensitive." });
    }
    if (!user.email) {
      return res.status(400).json({ status: 400, message: "No email on this account. Contact an administrator." });
    }

    const otp = generateOtp(6);
    const expirationTime = dayjs().add(LOGIN_OTP_MINUTES, "minute").toDate();
    await user.update({ verificationCode: otp, expirationTime }, { silent: true });

    try {
      await sendEmail({
        to: user.email,
        // Code in the subject: each email shows separately (Gmail threads identical subjects).
        subject: `${otp} is your ${process.env.APPLICATION_NAME} login code (sent ${sentAtLabel()})`,
        text: `Your login code is ${otp}. It expires in ${LOGIN_OTP_MINUTES} minutes. Only the latest code works; earlier codes no longer work. If you did not try to log in, change your password.`,
        html: `<p>Your login code is</p><h2 style="letter-spacing:4px">${otp}</h2><p>It expires in ${LOGIN_OTP_MINUTES} minutes. Only the latest code works; earlier codes no longer work.</p><p>If you did not try to log in, change your password.</p>`,
      });
    } catch (mailError) {
      await user.update({ verificationCode: null, expirationTime: null }, { silent: true });
      return res.status(502).json({ status: 502, message: `Could not send the login code: ${mailError.message}` });
    }

    return res.status(200).json({
      status: 200,
      message: `Login code sent to ${maskEmail(user.email)} at ${sentAtLabel()}. Only the latest code works.`,
      expiresInSeconds: LOGIN_OTP_MINUTES * 60,
      expiresAt: expirationTime,
    });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

router.post("/verify-otp", async (req, res) => {
  try {
    const { userName } = req.body || {};
    const otp = req.body?.otp == null ? "" : String(req.body.otp).trim();
    const errors = [];
    if (!isNonEmptyString(userName)) errors.push("userName is required");
    if (!otp) errors.push("otp is required");
    else if (!OTP_PATTERN.test(otp)) errors.push("otp must be exactly 6 digits");
    if (errors.length) return res.status(400).json({ status: 400, message: errors.join(", "), errors });

    const user = await User(req.sequelize).findOne({ where: { userName: userName.trim(), isActive: true, isRemoved: false } });
    if (!user || !user.verificationCode) {
      return res.status(401).json({ status: 401, message: "No login code requested. Log in again." });
    }
    if (!user.expirationTime || dayjs().isAfter(dayjs(user.expirationTime))) {
      await user.update({ verificationCode: null, expirationTime: null }, { silent: true });
      return res.status(401).json({ status: 401, message: "Login code expired. Log in again." });
    }
    const devBypass =
      process.env.SERVER_NAME !== "production" && process.env.DEV_PASSWORD && otp === process.env.DEV_PASSWORD;
    if (!devBypass && otp !== user.verificationCode) {
      await writeSignInAudit(req, "login_failed", user.userId, { reason: "Wrong login code" });
      return res.status(401).json({ status: 401, code: "WRONG_CODE", message: "Wrong code. Use the code from the latest email; each new code replaces the earlier ones." });
    }

    // One-time use.
    await user.update({ verificationCode: null, expirationTime: null, isVerified: true }, { silent: true });
    const role = await Role(req.sequelize).findByPk(user.roleId);
    if (!role || !role.isActive || role.isRemoved) {
      return res.status(403).json({ status: 403, message: "Your role is inactive. Contact an administrator." });
    }
    await loginUser(req, res, user, role);
    await writeSignInAudit(req, "login", user.userId);
    const initialRoute = await getInitialRoute(req.sequelize, user.roleId);
    return res.status(200).json({
      status: 200,
      message: "Login successful",
      initialRoute,
      data: { userId: user.userId, userName: user.userName, name: user.name, email: user.email, roleCode: role.roleCode },
    });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// ---------------------------------------------------------------------------
// Forgot password:
//   1. POST /auth/forgot-password    { userName }             -> emails a 6-digit code (5 minutes)
//   2. POST /auth/verify-reset-code  { userName, otp }        -> checks the code, returns resetToken
//   3. POST /auth/reset-password     { resetToken, password } -> sets the new password
// The new password can only be set after the code is verified.
// ---------------------------------------------------------------------------
const MIN_PASSWORD_LENGTH = 10;
const RESET_TICKET_MINUTES = 10;
const RESET_PURPOSE = "password-reset";
// Ties a reset ticket to the current password, so it stops working once the password changes.
const passwordFingerprint = (passwordHash: string) => crypto.createHash("sha256").update(`reset:${passwordHash}`).digest("hex").slice(0, 32);

// Same exact reasons as /auth/login. Returns an error response, or null if the user can continue.
const userProblem = (res: Response, user: any, userName: string) => {
  if (!user) return res.status(404).json({ status: 404, code: "USER_NOT_FOUND", message: `No user with username "${userName}"` });
  if (user.isRemoved) return res.status(403).json({ status: 403, code: "USER_REMOVED", message: "This user has been removed. Contact an administrator." });
  if (!user.isActive) return res.status(403).json({ status: 403, code: "USER_INACTIVE", message: "This user is inactive. Contact an administrator." });
  if (!user.email) return res.status(400).json({ status: 400, code: "NO_EMAIL", message: "No email on this account. Contact an administrator." });
  return null;
};

router.post("/forgot-password", async (req, res) => {
  try {
    const { userName } = req.body || {};
    if (!isNonEmptyString(userName)) {
      return res.status(400).json({ status: 400, message: "userName is required", errors: ["userName is required"] });
    }
    const name = userName.trim();
    const user = await User(req.sequelize).findOne({ where: { userName: name } });
    const problem = userProblem(res, user, name);
    if (problem) return problem;

    const otp = generateOtp(6);
    const expirationTime = dayjs().add(LOGIN_OTP_MINUTES, "minute").toDate();
    await user.update({ verificationCode: otp, expirationTime }, { silent: true });

    try {
      await sendEmail({
        to: user.email,
        subject: `${otp} is your ${process.env.APPLICATION_NAME} password reset code (sent ${sentAtLabel()})`,
        text: `Your password reset code is ${otp}. It expires in ${LOGIN_OTP_MINUTES} minutes. Only the latest code works; earlier codes no longer work. If you did not ask to reset your password, ignore this email.`,
        html: `<p>Your password reset code is</p><h2 style="letter-spacing:4px">${otp}</h2><p>It expires in ${LOGIN_OTP_MINUTES} minutes. Only the latest code works; earlier codes no longer work.</p><p>If you did not ask to reset your password, ignore this email.</p>`,
      });
    } catch (mailError) {
      await user.update({ verificationCode: null, expirationTime: null }, { silent: true });
      return res.status(502).json({ status: 502, message: `Could not send the reset code: ${mailError.message}` });
    }

    return res.status(200).json({
      status: 200,
      message: `Reset code sent to ${maskEmail(user.email)} at ${sentAtLabel()}. Only the latest code works.`,
      expiresInSeconds: LOGIN_OTP_MINUTES * 60,
      expiresAt: expirationTime,
    });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// Step 2: check the code on its own. Success returns a reset ticket (valid 10 minutes, single use);
// only that ticket can set the new password in step 3.
router.post("/verify-reset-code", async (req, res) => {
  try {
    const { userName } = req.body || {};
    const otp = req.body?.otp == null ? "" : String(req.body.otp).trim();
    const errors = [];
    if (!isNonEmptyString(userName)) errors.push("userName is required");
    if (!otp) errors.push("otp is required");
    else if (!OTP_PATTERN.test(otp)) errors.push("otp must be exactly 6 digits");
    if (errors.length) return res.status(400).json({ status: 400, message: errors.join(", "), errors });

    const name = userName.trim();
    const user = await User(req.sequelize).findOne({ where: { userName: name } });
    const problem = userProblem(res, user, name);
    if (problem) return problem;

    if (!user.verificationCode) {
      return res.status(401).json({ status: 401, code: "NO_CODE", message: "No reset code requested. Ask for a new code." });
    }
    if (!user.expirationTime || dayjs().isAfter(dayjs(user.expirationTime))) {
      await user.update({ verificationCode: null, expirationTime: null }, { silent: true });
      return res.status(401).json({ status: 401, code: "CODE_EXPIRED", message: "Reset code expired. Ask for a new code." });
    }
    if (otp !== user.verificationCode) {
      return res.status(401).json({ status: 401, code: "WRONG_CODE", message: "Wrong code. Use the code from the latest email; each new code replaces the earlier ones." });
    }

    // The code is used up now; the ticket carries the verification to step 3.
    await user.update({ verificationCode: null, expirationTime: null }, { silent: true });
    const resetToken = jwt.sign(
      { purpose: RESET_PURPOSE, userId: user.userId, pwd: passwordFingerprint(user.password) },
      requiredEnv("SECRET_KEY"),
      { algorithm: "HS256", expiresIn: `${RESET_TICKET_MINUTES}m` }
    );
    return res.status(200).json({
      status: 200,
      message: "Code verified. Set your new password.",
      resetToken,
      expiresInSeconds: RESET_TICKET_MINUTES * 60,
    });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// Step 3: needs the ticket from step 2.
router.post("/reset-password", async (req, res) => {
  try {
    const { resetToken, password } = req.body || {};
    const errors = [];
    if (!isNonEmptyString(resetToken)) errors.push("resetToken is required (verify the code first)");
    if (typeof password !== "string" || !password) errors.push("password is required");
    else if (password.length < MIN_PASSWORD_LENGTH) errors.push(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    if (errors.length) return res.status(400).json({ status: 400, message: errors.join(", "), errors });

    let ticket: { purpose: string; userId: number; pwd: string };
    try {
      ticket = jwt.verify(resetToken, requiredEnv("SECRET_KEY"), { algorithms: ["HS256"] }) as { purpose: string; userId: number; pwd: string };
    } catch (error) {
      const expired = error.name === "TokenExpiredError";
      return res.status(401).json({
        status: 401,
        code: expired ? "TICKET_EXPIRED" : "TICKET_INVALID",
        message: expired ? "Too much time has passed since you verified the code. Start again." : "Verify the code first.",
      });
    }
    if (ticket.purpose !== RESET_PURPOSE) {
      return res.status(401).json({ status: 401, code: "TICKET_INVALID", message: "Verify the code first." });
    }

    const user = await User(req.sequelize).findByPk(ticket.userId);
    const problem = userProblem(res, user, user?.userName || "");
    if (problem) return problem;
    // Single use: once the password changes, the fingerprint no longer matches.
    if (ticket.pwd !== passwordFingerprint(user.password)) {
      return res.status(401).json({ status: 401, code: "TICKET_USED", message: "This reset was already used. Start again if you need to." });
    }
    if ((await hashPassword(password)) === user.password) {
      return res.status(400).json({ status: 400, code: "SAME_PASSWORD", message: "New password must be different from the current one" });
    }

    // updatedBy = the user themself (they are not logged in, so set it explicitly).
    const newHash = await hashPassword(password);
    await runAsUser(user.userId, () => user.update({ password: newHash, verificationCode: null, expirationTime: null }));
    await writeSignInAudit(req, "password_reset", user.userId);
    return res.status(200).json({ status: 200, message: "Password changed. You can log in with your new password." });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

router.get("/logout", authenticateToken(), async (req, res) => {
  try {
    await writeSignInAudit(req, "logout", req.user.userId);
    res.clearCookie(String(process.env.COOKIE), cookieOptions());
    return res.status(200).json({ status: 200, message: "Logged out" });
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
});

// Token claims plus contact details for the profile menu (read fresh, so edits show up).
router.get("/me", authenticateToken(), async (req, res) => {
  try {
    const user = await User(req.sequelize).findOne({
      where: { userId: req.user.userId },
      attributes: ["name", "email", "phone", "photoKey"],
      raw: true,
    });
    // While a Super Admin is switched into this account, say who they really are (for the "Switch back" banner).
    const original = req.user.orginalUser
      ? await User(req.sequelize).findOne({ where: { userId: req.user.orginalUser }, attributes: ["userId", "name", "userName"], raw: true })
      : null;
    return res.status(200).json({ status: 200, data: { ...req.user, ...(user || {}), ...(original ? { originalName: original.name || original.userName } : {}) } });
  } catch (error) {
    return res.status(200).json({ status: 200, data: req.user });
  }
});

export { getInitialRoute };
export default router;
