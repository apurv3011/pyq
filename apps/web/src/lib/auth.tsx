import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import type { AuthUser } from '../types';

/** user: undefined while checking the session, null when logged out */
const Ctx = createContext<{ user: AuthUser | null | undefined; setUser: (u: AuthUser | null) => void; refresh: () => Promise<void>; logout: () => Promise<void> }>(
  { user: undefined, setUser: () => {}, refresh: async () => {}, logout: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null | undefined>(undefined);
  const refresh = useCallback(async () => {
    try { setUser((await api.me()).user); } catch { setUser(null); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener('auth-expired', out);
    return () => window.removeEventListener('auth-expired', out);
  }, []);
  const logout = useCallback(async () => { await api.logout().catch(() => {}); setUser(null); }, []);
  return <Ctx.Provider value={{ user, setUser, refresh, logout }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
