import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { clearCache, keep, peek } from './cache';
import type { AuthUser } from '../types';

/** user: undefined while checking the session, null when logged out */
const Ctx = createContext<{ user: AuthUser | null | undefined; setUser: (u: AuthUser | null) => void; refresh: () => Promise<void>; logout: () => Promise<void> }>(
  { user: undefined, setUser: () => {}, refresh: async () => {}, logout: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // the account this device was signed in to last time, so the app can draw before the session check returns;
  // the check still runs, and a 401 signs it out
  const [user, setUserState] = useState<AuthUser | null | undefined>(() => peek<AuthUser>('auth-user'));
  const setUser = useCallback((u: AuthUser | null) => {
    setUserState(u);
    if (u) keep('auth-user', u); else clearCache();
  }, []);
  const refresh = useCallback(async () => {
    try { setUser((await api.me()).user); } catch (e) {
      // signed out, or no network: a known account stays usable offline, an unknown one goes to log-in
      if ((e instanceof ApiError && e.status === 401) || !peek('auth-user')) setUser(null);
    }
  }, [setUser]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener('auth-expired', out);
    return () => window.removeEventListener('auth-expired', out);
  }, [setUser]);
  const logout = useCallback(async () => { await api.logout().catch(() => {}); setUser(null); }, [setUser]);
  return <Ctx.Provider value={{ user, setUser, refresh, logout }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
