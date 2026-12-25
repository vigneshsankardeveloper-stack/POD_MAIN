// Shared admin types. Money from the API is in paise, rates in basis points.
import type { ReactNode } from "react";

/** A record from the API whose fields are not described one by one yet. */
export type Row = Record<string, any>;

/** The signed-in user (GET /auth/me). */
export interface SessionUser {
  userId: number;
  userName: string;
  name: string;
  roleId: number;
  roleCode: string;
  email?: string | null;
  phone?: string | null;
  photoKey?: string | null;
  [claim: string]: any;
}

/** A sidebar menu with the role's rights on it (GET /layout/get-menu). */
export interface Menu {
  menuId: number;
  menuName: string;
  route: string;
  icon: string | null;
  parentMenuId: number | null;
  sortOrder: number;
  isReadable: boolean;
  isWritable: boolean;
  isDeletable: boolean;
}

export interface Role { roleId: number; roleCode: string; roleName: string; [field: string]: any }

/** An admin user in User Management (GET /users). */
export interface User {
  userId: number;
  userName: string;
  name: string;
  email: string | null;
  phone: string | null;
  roleId: number;
  roleCode: string | null;
  roleName: string | null;
  photoKey: string | null;
  isActive: boolean | number;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
  updatedByName: string | null;
}

export interface Option { value: string | number; label: string }

/** Print area on the product photo, as fractions (0-1) of the photo. */
export interface Box { x: number; y: number; w: number; h: number }

/** The same box while it is being typed: a field can be empty or text. */
export type BoxInput = Record<keyof Box, number | string>;

export type ChartRow = Record<string, string | undefined>;

// ---- Tables ----
export interface Column {
  key: string;
  label: string;
  render?: (row: any) => ReactNode;
  sortValue?: (row: any) => any;
  sortable?: boolean;
  align?: "right";
  className?: string;
  icon?: string | false; // header icon; left out, one is picked from the key/label (see columnIcon), false for none
}
export interface Filter {
  key: string;
  label: string;
  options: Option[];
  getValue: (row: any) => string | number;
}
export interface Sort { key: string; direction: "asc" | "desc" }
export type SearchKey = string | ((row: any) => unknown);

// ---- Record drawer ----
export type FieldType = "text" | "number" | "select" | "textarea" | "upload" | "money" | "percent" | "boolean" | "date" | "datetime" | "json";
export interface Field {
  key: string;
  label: string;
  icon?: string;
  type?: FieldType;
  /** For select: the choices, or a function of the table's rows and this record. */
  options?: Option[] | ((rows: any[], record: any) => Option[]);
  required?: boolean;
  /** Set when creating, fixed afterwards. */
  readOnly?: boolean;
  hint?: string;
  maxLength?: number;
  rows?: number;
  /** Takes the full width of the form. */
  wide?: boolean;
  /** values: everything typed in the form so far. */
  validate?: (value: string, values: any) => string | null | undefined;
  /** For upload: where to send the file (null = not ready yet) and how to show it. */
  uploadPath?: (values: any) => string | null;
  viewPath?: (key: string) => string;
}
export interface DrawerConfig {
  noun: string;
  icon: string;
  titleKey: string;
  subtitle: (record: any) => ReactNode;
  fields: Field[];
  hideStatus?: boolean;
  /** A reason when Active/Inactive must not change. */
  statusLock?: (record: any) => string | null | undefined | false;
  /** A reason when the row cannot be removed. */
  deleteLock?: (row: any, user: SessionUser | null) => string | null | undefined | false;
  extra?: (context: { record: any; editing: boolean; canEdit: boolean }) => ReactNode;
  newRecord?: Row;
  /** Wording while creating, when "Add <noun>" does not say it. */
  createText?: { title: string; subtitle: string; button: string };
  onCreated?: (record: any) => void;
}
export type DrawerMode = "view" | "edit" | "create";
