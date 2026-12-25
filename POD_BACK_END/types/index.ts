// Shared back-end types.
import type { Request } from "express";
import type { ModelStatic } from "sequelize";

/**
 * A Sequelize model whose rows are not described field by field yet: columns are read as `any`.
 * Model names and everything around the rows (settings, money, requests, services) are checked.
 */
export type AnyModel = ModelStatic<any>;

/** Express request with free-form params, body and query (each route validates what it uses). */
export type Req = Request<any, any, any, any>;

/** The signed-in user: the claims inside the login token (see utils/loginFunctions.ts). */
export interface SessionUser {
  userId: number;
  userName: string;
  name: string;
  roleId: number;
  roleCode: string;
  roleName?: string;
  [claim: string]: any;
}

export type MenuAction = "read" | "write" | "delete";

/** Who made a change, for unit events and refunds. */
export interface Actor {
  type: string;
  id?: number | null;
  /** Set for fulfilment logins: they may only touch their own print jobs. */
  printPartnerId?: number | null;
}
