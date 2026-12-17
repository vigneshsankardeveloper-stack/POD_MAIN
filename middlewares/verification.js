const jwt = require("jsonwebtoken");
const { cookieOptions, signToken } = require("../utils/loginFunctions");
const { runAsUser } = require("../utils/audit");

// validateOrigin=true reads ?token= from the Referer URL (embedded/origin mode).
const authenticateToken = (validateOrigin = false) => (req, res, next) => {
  if (!req.sequelize) {
    return res.status(400).json({ status: 400, message: "Database connection missing" });
  }

  const cookieName = process.env.COOKIE;

  if (validateOrigin) {
    try {
      const referer = req.headers.referer || req.headers.referrer;
      const token = referer ? new URL(referer).searchParams.get("token") : null;
      if (!token) return res.sendStatus(401);
      req.user = jwt.verify(token, process.env.ORGIN_SCERETE_KEY, { algorithms: ["HS256"] });
      req.token = token;
      // Audit columns (createdBy/updatedBy/removedBy) use this user for the rest of the request.
      return runAsUser(req.user.userId, next);
    } catch (error) {
      return res.sendStatus(401);
    }
  }

  try {
    const token = req.cookies[cookieName];
    if (!token) return res.sendStatus(401);

    const { exp, iat, ...claims } = jwt.verify(token, process.env.SECRET_KEY, {
      algorithms: ["HS256"],
    });

    // Sliding session: mint a fresh token on every authenticated request.
    const newToken = signToken(claims);
    req.user = claims;
    req.token = newToken;
    res.cookie(cookieName, newToken, { httpOnly: true });
    return runAsUser(claims.userId, next);
  } catch (error) {
    res.clearCookie(cookieName, cookieOptions());
    return res.sendStatus(401);
  }
};

// Use after authenticateToken(): allows only the given role codes.
const requireRole = (...roleCodes) => (req, res, next) => {
  if (!req.user || !roleCodes.includes(req.user.roleCode)) {
    return res.status(403).json({ status: 403, message: "You do not have access to this action" });
  }
  return next();
};

// Use after authenticateToken(): allows the request when the user's role has the flag on the menu with this route.
// action: "read" (isReadable), "write" (isWritable: add and edit) or "delete" (isDeletable). SUPER_ADMIN always passes.
const ACTION_FLAG = { read: "isReadable", write: "isWritable", delete: "isDeletable" };
const requireMenu = (route, action) => async (req, res, next) => {
  try {
    if (!req.user) return res.sendStatus(401);
    if (req.user.roleCode === "SUPER_ADMIN") return next();
    const Menu = require("../models/menus");
    const MenuRoleAssociation = require("../models/menu_roles_association");
    const menu = await Menu(req.sequelize).findOne({ where: { route, isActive: true, isRemoved: false }, attributes: ["id"] });
    const grant = menu && (await MenuRoleAssociation(req.sequelize).findOne({
      where: { menuId: menu.id, roleId: req.user.roleId, isActive: true, isRemoved: false },
    }));
    if (!grant || !grant.isReadable || !grant[ACTION_FLAG[action]]) {
      return res.status(403).json({ status: 403, message: "You do not have access to this action" });
    }
    return next();
  } catch (error) {
    return res.status(500).json({ status: 500, message: error.message });
  }
};

// Applies requireMenu by HTTP method: GET reads, POST/PUT/PATCH write, DELETE deletes.
const requireMenuByMethod = (route) => (req, res, next) => {
  const action = req.method === "GET" ? "read" : req.method === "DELETE" ? "delete" : "write";
  return requireMenu(route, action)(req, res, next);
};

const isSuperAdmin = (req) => req.user?.roleCode === "SUPER_ADMIN";

module.exports = { authenticateToken, requireRole, requireMenu, requireMenuByMethod, isSuperAdmin };
