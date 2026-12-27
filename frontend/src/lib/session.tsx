import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, SIGNED_OUT, type User } from "../api";

type Session = { user: User | null | undefined; refresh: () => Promise<void> };
const SessionContext = createContext<Session>({ user: undefined, refresh: async () => {} });
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const refresh = async () => {
    try { setUser(await api<User | null>("/me")); }
    catch { setUser(u => u ?? null); }      // a dropped connection doesn't mean they signed out
  };
  useEffect(() => {
    refresh();
    addEventListener(SIGNED_OUT, refresh);
    return () => removeEventListener(SIGNED_OUT, refresh);
  }, []);
  return <SessionContext value={{ user, refresh }}>{children}</SessionContext>;
}
