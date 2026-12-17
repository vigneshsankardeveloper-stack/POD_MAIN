const jwt = require("jsonwebtoken");
const UserSession = require("../models/userSession");

const cookieOptions = () => ({
  httpOnly: process.env.HTTPONLY === "true",
  secure: process.env.SECURE === "true",
});

const expiryInSeconds = () =>
  Math.floor(Date.now() / 1000) + (Number(process.env.SESSION_EXPIRE_HOURS) || 5) * 60 * 60;

// Claims carried in every POD token.
const buildPayload = (user, role, req, orginalUser) => ({
  userId: user.id,
  userName: user.userName,
  name: user.name,
  roleId: role ? role.id : null,
  roleCode: role ? role.roleCode : null,
  ip: req.ip,
  userAgent: req.headers["user-agent"],
  appCode: process.env.APPLICATION_NAME,
  ...(orginalUser ? { orginalUser } : {}),
});

const signToken = (claims) => {
  const { exp, iat, ...rest } = claims;
  return jwt.sign({ ...rest, exp: expiryInSeconds() }, process.env.SECRET_KEY, {
    algorithm: "HS256",
  });
};

// Signs a JWT, records the session and sets the auth cookie.
const loginUser = async (req, res, user, role, orginalUser) => {
  const token = signToken(buildPayload(user, role, req, orginalUser));
  await UserSession(req.sequelize).create({
    userId: user.id,
    token,
    device: req.ip,
    userAgent: req.headers["user-agent"],
    createdBy: orginalUser || user.id,
    updatedBy: orginalUser || user.id,
  });
  res.cookie(process.env.COOKIE, token, cookieOptions());
  return token;
};

module.exports = { cookieOptions, buildPayload, signToken, loginUser };
