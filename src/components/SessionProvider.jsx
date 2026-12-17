"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import Loader from "@/components/Loader";

const SessionContext = createContext(null);

// Loads the logged-in user and the menus their role can open (from the backend).
export function SessionProvider({ children }) {
  const router = useRouter();
  const [session, setSession] = useState({ loading: true, user: null, menus: [] });

  useEffect(() => {
    let cancelled = false;
    Promise.all([api("/auth/me"), api("/layout/get-menu")])
      .then(([me, menus]) => !cancelled && setSession({ loading: false, user: me.data, menus: menus.data }))
      .catch(() => {
        if (!cancelled) router.replace("/login");
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout");
    } finally {
      router.replace("/login");
    }
  }, [router]);

  // Reloads the sidebar menus (after a menu is renamed, reordered or switched off).
  const refresh = useCallback(async () => {
    try {
      const menus = await api("/layout/get-menu");
      setSession((current) => ({ ...current, menus: menus.data }));
    } catch {
      // keep the current menus
    }
  }, []);

  // Exact route first; detail pages (/orders/12) fall back to the longest menu route that prefixes them.
  const menuFor = useCallback(
    (route) =>
      session.menus.find((menu) => menu.route === route) ||
      session.menus
        .filter((menu) => menu.route && menu.route !== "/" && route.startsWith(`${menu.route}/`))
        .sort((a, b) => b.route.length - a.route.length)[0],
    [session.menus]
  );

  return <SessionContext.Provider value={{ ...session, logout, menuFor, refresh }}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>");
  return value;
}

// Renders the page only if the user's role has this route in its menus.
export function RequireMenu({ children }) {
  const pathname = usePathname();
  const { loading, user, menus, menuFor } = useSession();
  if (loading || !user) return <div className="page-loading"><Loader size={56} /></div>;
  if (!menuFor(pathname)) {
    return (
      <section>
        <header className="page-header">
          <div>
            <h1>No access</h1>
            <p className="muted">Your role cannot open this page.{menus[0] ? " Pick a page from the menu." : ""}</p>
          </div>
        </header>
      </section>
    );
  }
  return children;
}
