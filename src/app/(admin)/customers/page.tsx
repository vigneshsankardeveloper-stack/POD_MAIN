"use client";

import type { DrawerConfig } from "@/lib/types";
import { usePathname } from "next/navigation";
import ListPage from "@/components/ListPage";
import Icon from "@/components/Icon";
import { api } from "@/lib/api";
import { useSession } from "@/components/SessionProvider";
import { useToast } from "@/components/ToastProvider";
import { filterOn, rupees, percent, when, StatusChip } from "@/lib/format";

// Customers (doc 02 D9): edit name/email, block the account, block COD by hand (doc 03 F-33),
// and anonymise on an account-deletion request (F-75; orders stay for tax records).
const drawer: DrawerConfig = {
  noun: "Customer",
  icon: "user",
  titleKey: "label",
  subtitle: (c) => c.phone,
  hideStatus: true,
  fields: [
    { key: "name", label: "Name", icon: "user", maxLength: 120 },
    { key: "email", label: "Email", icon: "mail", maxLength: 160, validate: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? "" : "Enter a valid email") },
    { key: "status", label: "Account", icon: "shield", type: "select", options: [{ value: "active", label: "Active" }, { value: "blocked", label: "Blocked" }] },
    { key: "codBlocked", label: "COD blocked", icon: "lock", type: "boolean" },
    { key: "codBlockReason", label: "COD block reason", icon: "info", maxLength: 200 },
  ],
};

export default function CustomersPage() {
  const pathname = usePathname();
  const toast = useToast();
  const { menuFor } = useSession();
  const canDelete = Boolean(menuFor(pathname)?.isDeletable);
  const anonymise = async (row: any, reload: () => Promise<void>) => {
    const sure = await toast.confirm({ title: `Anonymise ${row.label}?`, message: "Name, email, phone and addresses are erased. Orders stay for tax records. This cannot be undone.", confirmLabel: "Anonymise", tone: "danger" });
    if (!sure) return;
    try {
      const result = await api(`/admin/customers/${row.customerId}/anonymise`, { method: "POST" });
      toast.success("Customer anonymised", result.message);
      await reload();
    } catch (err) {
      toast.error("Could not anonymise", err.message);
    }
  };
  return (
    <ListPage
      title="Customers"
      description="Shoppers, their orders and RTO history. Customers sign up at checkout, so they are not added here."
      tableTitle="Customers"
      filterTitle="Customer Filter"
      path="/admin/customers"
      idKey="customerId"
      searchKeys={["name", "phone", "email"]}
      searchPlaceholder="Search by name, phone or email..."
      filters={[filterOn("status", "Account", ["active", "blocked"]), { key: "cod", label: "COD", options: [{ value: "1", label: "COD blocked" }], getValue: (row) => (row.codBlocked ? "1" : "") }]}
      noCreate
      noDelete
      drawer={drawer}
      rowsTransform={(rows) => rows.map((c) => ({ ...c, label: c.name || c.phone }))}
      rowActions={(row, reload) =>
        canDelete && !row.anonymisedAt ? (
          <button type="button" className="icon-action danger" onClick={() => anonymise(row, reload)} aria-label={`Anonymise ${row.label}`} title="Anonymise (account deletion)">
            <Icon name="trash" size={16} strokeWidth={1.7} />
          </button>
        ) : null
      }
      columns={[
        { key: "label", label: "Name" },
        { key: "phone", label: "Phone", render: (row) => <span className="mono">{row.phone}</span> },
        { key: "orders", label: "Orders" },
        { key: "spent", label: "Spent", align: "right", render: (row) => rupees(row.spent) },
        { key: "rtoRateBp", label: "RTO", render: (row) => (row.rto ? `${row.rto} (${percent(row.rtoRateBp)})` : "—") },
        { key: "createdAt", label: "Joined", render: (row) => when(row.createdAt) },
        { key: "status", label: "Account", render: (row) => <>{row.codBlocked && <span className="badge">COD blocked</span>} <StatusChip value={row.anonymisedAt ? "anonymised" : row.status} /></> },
      ]}
    />
  );
}
