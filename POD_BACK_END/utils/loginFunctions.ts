import type { Response } from "express";
import type { Req } from "../types";
import { requiredEnv } from "./env";
import jwt from "jsonwebtoken";
import UserSession from "../models/userSession";

const cookieOptions = () => ({
  httpOnly: process.env.HTTPONLY === "true",
  secure: process.env.SECURE === "true",
});

const expiryInSeconds = () =>
  Math.floor(Date.now() / 1000) + (Number(process.env.SESSION_EXPIRE_HOURS) || 5) * 60 * 60;

// Claims carried in every POD token.
const buildPayload = (user: any, role: any, req: Req, orginalUser?: number) => ({
  userId: user.userId,
  userName: user.userName,
  name: user.name,
  roleId: role ? role.roleId : null,
  roleCode: role ? role.roleCode : null,
  ip: req.ip,
  userAgent: req.headers["user-agent"],
  appCode: process.env.APPLICATION_NAME,
  ...(orginalUser ? { orginalUser } : {}),
});

const signToken = (claims: Record<string, any>): string => {
  const { exp, iat, ...rest } = claims;
  return jwt.sign({ ...rest, exp: expiryInSeconds() }, requiredEnv("SECRET_KEY"), {
    algorithm: "HS256",
  });
};

// Signs a JWT, records the session and sets the auth cookie.
const loginUser = async (req: Req, res: Response, user: any, role: any, orginalUser?: number) => {
  const token = signToken(buildPayload(user, role, req, orginalUser));
  await UserSession(req.sequelize).create({
    userId: user.userId,
    token,
    device: req.ip,
    userAgent: req.headers["user-agent"],
    createdBy: orginalUser || user.userId,
    updatedBy: orginalUser || user.userId,
  });
  res.cookie(String(process.env.COOKIE), token, cookieOptions());
  return token;
};

export { cookieOptions, buildPayload, signToken, loginUser };
