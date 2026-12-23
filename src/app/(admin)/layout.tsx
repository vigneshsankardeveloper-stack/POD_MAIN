import type { ReactNode } from "react";
import { SessionProvider, RequireMenu } from "@/components/SessionProvider";
import { ToastProvider } from "@/components/ToastProvider";
import AdminShell from "@/components/AdminShell";

// Every page in (admin) needs a logged-in user and a menu entry for its route.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <ToastProvider>
        <AdminShell>
          <RequireMenu>{children}</RequireMenu>
        </AdminShell>
      </ToastProvider>
    </SessionProvider>
  );
}
