// Shopper sign-in: a one-time code to the phone, then a signed cookie. Separate from staff logins (own key, own cookie).
import crypto from "crypto";
import type { Response } from "express";
import type { Sequelize } from "sequelize";
import jwt from "jsonwebtoken";
import { Op } from "sequelize";
import type { Req } from "../types";
import { pod } from "../models/pod";
import { requiredEnv } from "../utils/env";
import { generateOtp } from "../utils/generateOtp";
import { getSettings, HttpError, need } from "./platform";
import { sendWhatsApp, whatsappBlocked } from "./whatsapp";

const COOKIE = "shunyaCustomer";
const SESSION_DAYS = 30;
const CODE_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const MAX_PER_HOUR = 5; // per phone
const MAX_PER_HOUR_IP = 20; // several shoppers can share one address

// Its own key: a shopper's token can never pass as a staff token, which is signed with SECRET_KEY itself.
const key = (use: string) => crypto.createHmac("sha256", requiredEnv("SECRET_KEY")).update(`customer:${use}`).digest("hex");
export const hashCode = (phone: string, code: string) => crypto.createHmac("sha256", key("otp")).update(`${phone}:${code}`).digest("hex");
export const signCustomer = (customerId: number) => jwt.sign({ customerId }, key("session"), { algorithm: "HS256", expiresIn: `${SESSION_DAYS}d` });
export const readCustomer = (token: unknown): number | null => {
  try {
    const claims = jwt.verify(String(token || ""), key("session"), { algorithms: ["HS256"] }) as { customerId?: number };
    return Number(claims.customerId) || null;
  } catch { return null; }
};

const cookie = () => ({ httpOnly: true, sameSite: "lax" as const, secure: process.env.SECURE === "true", path: "/" });
export const signIn = (res: Response, customerId: number) => res.cookie(COOKIE, signCustomer(customerId), { ...cookie(), maxAge: SESSION_DAYS * 86400000 });
export const signOut = (res: Response) => res.clearCookie(COOKIE, cookie());

/** The signed-in shopper, or null. Read from the database each time, so blocking someone works at once. */
export const customerOf = async (req: Req): Promise<any> => {
  const customerId = readCustomer(req.cookies?.[COOKIE]);
  if (!customerId) return null;
  return pod(req.sequelize).Customer.findOne({ where: { customerId, isRemoved: false, status: "active", anonymisedAt: null } });
};
export const requireCustomer = async (req: Req): Promise<any> => {
  const customer = await customerOf(req);
  need(customer, "Sign in to continue", 401);
  return customer;
};

// Sends a code. On a development server without WhatsApp the code comes back in the answer, so checkout can be tried out.
export const sendCode = async (sequelize: Sequelize, phone: string, ip: string | null) => {
  const m = pod(sequelize);
  const since = { [Op.gt]: new Date(Date.now() - 3600000) };
  const [byPhone, byIp] = await Promise.all([m.CustomerOtp.count({ where: { phone, createdAt: since } }), m.CustomerOtp.count({ where: { ip, createdAt: since } })]);
  need(byPhone < MAX_PER_HOUR && byIp < MAX_PER_HOUR_IP, "Too many codes requested. Please try again in an hour.", 429);
  const settings = await getSettings(sequelize);
  const blocked = whatsappBlocked(Boolean(settings.get("messaging.whatsappEnabled")));
  const testing = process.env.SERVER_NAME === "development";
  if (blocked && !testing) throw new HttpError(503, "Sign-in codes can't be sent right now. Please try again later.");
  const code = generateOtp(6);
  await m.CustomerOtp.update({ usedAt: new Date() }, { where: { phone, usedAt: null } }); // only the newest code works
  await m.CustomerOtp.create({ phone, codeHash: hashCode(phone, code), ip, expiresAt: new Date(Date.now() + CODE_MINUTES * 60000) });
  if (blocked) return { testCode: code };
  try {
    await sendWhatsApp({ to: phone, body: `${code} is your Shunya code. It works for ${CODE_MINUTES} minutes. Do not share it.` });
  } catch (error) {
    console.error("Sign-in code not sent:", error.message);
    throw new HttpError(502, "We couldn't send the code. Check the number and try again.");
  }
  return {};
};

/** Checks the code once; then the phone's customer record is found or made. */
export const verifyCode = async (sequelize: Sequelize, phone: string, code: string) => {
  const m = pod(sequelize);
  const row = await m.CustomerOtp.findOne({ where: { phone, usedAt: null, expiresAt: { [Op.gt]: new Date() } }, order: [["customerOtpId", "DESC"]] });
  need(row && row.attempts < MAX_ATTEMPTS, "That code has expired. Ask for a new one.", 401);
  // Counted before comparing and in one statement, so parallel guesses cannot share an attempt.
  const [counted] = await m.CustomerOtp.update({ attempts: sequelize.literal("attempts + 1") }, { where: { customerOtpId: row.customerOtpId, usedAt: null, attempts: { [Op.lt]: MAX_ATTEMPTS } } });
  need(counted, "That code has expired. Ask for a new one.", 401);
  need(crypto.timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(hashCode(phone, code))), "That code isn't right. Check it and try again.", 401);
  const [used] = await m.CustomerOtp.update({ usedAt: new Date() }, { where: { customerOtpId: row.customerOtpId, usedAt: null } });
  need(used, "That code has already been used. Ask for a new one.", 401);
  const [customer] = await m.Customer.findOrCreate({ where: { phone }, defaults: { phone, phoneVerifiedAt: new Date() } });
  need(customer.status === "active" && !customer.isRemoved && !customer.anonymisedAt, "This number can't be used here. Please contact us.", 403);
  if (!customer.phoneVerifiedAt) await customer.update({ phoneVerifiedAt: new Date() });
  return customer;
};
