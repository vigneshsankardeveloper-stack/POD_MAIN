import { api } from "@/lib/api";

// Switch the session to another user (Super Admin only; the backend checks), then reload into their first page.
// Pass the Super Admin's own userId to switch back. A full reload: menus, rights and cached pages belong to the new user.
export async function switchToUser(userId: number, after?: string) {
  const result = await api("/sudo/switch-accounts", { method: "POST", body: { userId } });
  window.location.assign(after || (result.initialRoute && result.initialRoute !== "/" ? result.initialRoute : "/dashboard"));
}
