import { createContext, useContext, useEffect, useState } from 'react';

/** pages such as the timed exam hide the sidebar / tab bar for focus */
const Ctx = createContext<{ hidden: boolean; setHidden: (b: boolean) => void }>({ hidden: false, setHidden: () => {} });

export function ChromeProvider({ children }: { children: React.ReactNode }) {
  const [hidden, setHidden] = useState(false);
  return <Ctx.Provider value={{ hidden, setHidden }}>{children}</Ctx.Provider>;
}
export const useChrome = () => useContext(Ctx);
export function useHideChrome(flag: boolean) {
  const { setHidden } = useChrome();
  useEffect(() => { setHidden(flag); return () => setHidden(false); }, [flag, setHidden]);
}
