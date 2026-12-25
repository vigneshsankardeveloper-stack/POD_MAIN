"use client";

import { useState } from "react";
import type { SessionUser } from "@/lib/types";
import { switchToUser } from "@/lib/switchUser";
import Icon from "@/components/Icon";
import { useToast } from "@/components/ToastProvider";

// Shown on every admin page while a Super Admin is switched into another account (the token's orginalUser claim).
// "Switch back" ends the switch; the switched-to user has no Switch User menu, so this is the way home.
export default function SwitchUserBanner({ user }: { user: SessionUser | null }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!user?.orginalUser) return null;

  const switchBack = async () => {
    setBusy(true);
    try {
      await switchToUser(user.orginalUser, "/switch-user");
    } catch (err) {
      toast.error("Could not switch back", err.message);
      setBusy(false);
    }
  };

  return (
    <div className="switch-banner" role="status">
      <span className="switch-banner-icon"><Icon name="eye" size={16} strokeWidth={1.8} /></span>
      <p>
        You are using the admin as <strong>{user.name || user.userName}</strong>
        {user.roleCode ? <span className="switch-banner-role">{String(user.roleCode).replace(/_/g, " ").toLowerCase()}</span> : null}
        {user.originalName ? <span className="switch-banner-by"> · signed in as {user.originalName}</span> : null}
      </p>
      <button type="button" className="btn btn-pill btn-sm switch-banner-btn" onClick={switchBack} disabled={busy}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="logout" size={14} strokeWidth={2} />}
        {busy ? "Switching back…" : "Switch back"}
      </button>
    </div>
  );
}
