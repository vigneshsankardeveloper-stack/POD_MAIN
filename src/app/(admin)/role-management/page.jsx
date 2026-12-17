"use client";

import ListPage, { activeColumn } from "@/components/ListPage";
import RolePermissions from "@/components/RolePermissions";

// View / edit / add drawer. The code is set once when the role is added (the app checks codes like SUPER_ADMIN),
// then read-only. The Menu Access grid sets which menus the role opens and what it can do there.
const roleDrawer = {
  noun: "Role",
  icon: "shieldCheck",
  titleKey: "roleName",
  subtitle: (role) => role.roleCode,
  fields: [
    {
      key: "roleCode",
      label: "Role Code",
      icon: "idCard",
      readOnly: true,
      required: true,
      maxLength: 50,
      hint: "Capitals and underscores, e.g. STORE_OWNER",
      validate: (value) => (/^[A-Z][A-Z0-9_]{1,49}$/.test(value) ? "" : "Use capitals, numbers and underscores, e.g. STORE_OWNER"),
    },
    { key: "roleName", label: "Role Name", icon: "shield", required: true, maxLength: 100 },
  ],
  statusLock: (role) => (role.roleCode === "SUPER_ADMIN" ? "The Super Admin role is always active." : ""),
  deleteLock: (role, user) =>
    role.roleCode === "SUPER_ADMIN" ? "The Super Admin role cannot be removed" : role.roleCode === user?.roleCode ? "You cannot remove your own role" : "",
  extra: ({ record, canEdit }) => <RolePermissions role={record} canEdit={canEdit} />,
};

export default function RoleManagementPage() {
  return (
    <ListPage
      title="Role Management"
      description="Add roles and choose which menus each one can view, add & edit, or delete."
      tableTitle="Roles"
      filterTitle="Role Filter"
      path="/roles"
      searchKeys={["roleCode", "roleName"]}
      searchPlaceholder="Search by role code or name..."
      initialSort={{ key: "id", direction: "asc" }}
      drawer={roleDrawer}
      columns={[
        { key: "id", label: "ID" },
        { key: "roleCode", label: "Code", render: (row) => <span className="mono">{row.roleCode}</span> },
        { key: "roleName", label: "Name" },
        activeColumn,
      ]}
    />
  );
}
