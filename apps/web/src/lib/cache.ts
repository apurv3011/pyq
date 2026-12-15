import { useEffect, useState } from 'react';
import { useAuth } from './auth';

/**
 * Last-seen API answers kept on this device, so a screen can draw at once and refresh in the background
 * (stale-while-revalidate). Entries belong to one account: they are keyed by user id and cleared on log-out.
 */
const PREFIX = 'qh-cache:';
const MAX_AGE = 7 * 864e5;

export function peek<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return undefined;
    const { at, data } = JSON.parse(raw) as { at: number; data: T };
    return Date.now() - at < MAX_AGE ? data : undefined;
  } catch { return undefined; }
}

export function keep(key: string, data: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), data })); } catch { /* full or private mode: just skip */ }
}

export function clearCache() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k); } catch { /* ignore */ }
}

/**
 * Like useAsync, but starts with the answer this device saw last time for the same key and user,
 * then replaces it with a fresh one. `stale` is true until the fresh answer arrives.
 */
export function useCachedAsync<T>(key: string, fn: () => Promise<T>, deps: unknown[]) {
  const { user } = useAuth();
  const full = `${user?.id ?? 'anon'}:${key}`;
  const [state, set] = useState<{ data?: T; error?: string; loading: boolean; stale: boolean; key: string }>(() => {
    const data = peek<T>(full);
    return { data, loading: true, stale: data !== undefined, key: full };
  });
  useEffect(() => {
    let live = true;
    const cached = peek<T>(full);
    set((s) => ({ data: s.key === full ? s.data ?? cached : cached, loading: true, stale: true, key: full }));
    fn().then(
      (data) => { if (!live) return; keep(full, data); set({ data, loading: false, stale: false, key: full }); },
      (e) => live && set((s) => ({ ...s, error: s.data === undefined ? String(e.message ?? e) : undefined, loading: false })),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full, ...deps]);
  return state;
}
