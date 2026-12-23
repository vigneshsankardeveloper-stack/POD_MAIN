"use client";

import type { Menu, SessionUser } from "@/lib/types";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import Loader from "@/components/Loader";

interface SessionState { loading: boolean; user: SessionUser | null; menus: Menu[] }
interface Session extends SessionState {
  logout: () => Promise<void>;
  menuFor: (route: string) => Menu | undefined;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

// Loads the logged-in user and the menus their role can open (from the backend).
export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<SessionState>({ loading: true, user: null, menus: [] });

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

  // Reloads the sidebar menus and your own details (after a menu, or your name or photo, is changed).
  const refresh = useCallback(async () => {
    try {
      const [me, menus] = await Promise.all([api("/auth/me"), api("/layout/get-menu")]);
      setSession((current) => ({ ...current, user: me.data, menus: menus.data }));
    } catch {
      // keep what is shown now
    }
  }, []);

  // Exact route first; detail pages (/orders/12) fall back to the longest menu route that prefixes them.
  const menuFor = useCallback(
    (route: string) =>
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

/** The signed-in user, for pages inside <RequireMenu> (which only renders once the user is loaded). */
export function useCurrentUser(): SessionUser {
  const { user } = useSession();
  if (!user) throw new Error("useCurrentUser must be used inside <RequireMenu>");
  return user;
}

// Renders the page only if the user's role has this route in its menus.
export function RequireMenu({ children }: { children: ReactNode }) {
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
