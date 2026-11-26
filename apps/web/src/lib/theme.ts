import { useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';
const KEY = 'prashnasetu-theme';

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}
export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(KEY, t); } catch { /* private mode: keep it for this session only */ }
  window.dispatchEvent(new Event('theme-change'));
}
export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, set] = useState<Theme>(getTheme);
  useEffect(() => {
    const on = () => set(getTheme());
    window.addEventListener('theme-change', on);
    return () => window.removeEventListener('theme-change', on);
  }, []);
  return [t, setTheme];
}
