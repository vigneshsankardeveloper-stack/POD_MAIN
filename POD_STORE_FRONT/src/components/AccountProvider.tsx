"use client";
// The signed-in shopper. The sign-in itself is a cookie the page cannot read; this holds who it belongs to.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { storeApi } from "@/lib/store";
import type { Shopper } from "@/lib/types";

interface Account { shopper: Shopper | null; /** false until known */ ready: boolean; setShopper: (shopper: Shopper | null) => void }
const AccountContext = createContext<Account | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [shopper, setShopper] = useState<Shopper | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { storeApi<Shopper | null>("/auth/me").then(setShopper).catch(() => {}).finally(() => setReady(true)); }, []);
  return <AccountContext.Provider value={{ shopper, ready, setShopper }}>{children}</AccountContext.Provider>;
}
export const useAccount = () => {
  const account = useContext(AccountContext);
  if (!account) throw new Error("useAccount must be used inside <AccountProvider>");
  return account;
};
