import { redirect } from "next/navigation";

// Audit Log is a sidebar group; its old address opens the first page in it.
export default function AuditLogPage() {
  redirect("/audit-log/admin");
}
