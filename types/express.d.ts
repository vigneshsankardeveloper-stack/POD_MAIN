import type { Sequelize } from "sequelize";
import type { SessionUser } from "./index";

declare global {
  namespace Express {
    interface Request {
      /** Database connection, set for every request in app.ts. */
      sequelize: Sequelize;
      /** Set by authenticateToken(). */
      user: SessionUser;
      token?: string;
      /** The admin menu this request belongs to, set by requireMenu(); the audit log records it. */
      menuRoute?: string;
    }
  }
}
