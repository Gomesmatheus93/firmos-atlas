import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { applyBrandTheme, type Mode } from './theme';

type Pref = 'light' | 'dark' | 'system';
interface ThemeState {
  pref: Pref | null;
  mode: Mode;
  setPref: (p: Pref | null) => void;
  setBrand: (b: { primary: string; accent: string; defaultMode?: Pref }) => void;
}
const Ctx = createContext<ThemeState | null>(null);
const KEY = 'atlas.theme';

function systemMode(): Mode {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Modo claro/escuro: preferência do usuário (localStorage) > padrão do tenant > sistema. */
export function ThemeModeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<Pref | null>(() => (localStorage.getItem(KEY) as Pref | null) ?? null);
  const [brand, setBrand] = useState<{ primary: string; accent: string; defaultMode?: Pref }>({
    primary: '#5b3a1e',
    accent: '#d4a24c',
  });
  const [sys, setSys] = useState<Mode>(systemMode);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = () => setSys(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);

  const effective = pref ?? brand.defaultMode ?? 'light';
  const mode: Mode = effective === 'system' ? sys : effective;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', mode === 'dark');
    document.documentElement.style.colorScheme = mode;
    applyBrandTheme(brand.primary, brand.accent, mode);
  }, [mode, brand.primary, brand.accent]);

  const setPref = (p: Pref | null) => {
    if (p) localStorage.setItem(KEY, p);
    else localStorage.removeItem(KEY);
    setPrefState(p);
  };

  return <Ctx.Provider value={{ pref, mode, setPref, setBrand }}>{children}</Ctx.Provider>;
}

export function useThemeMode() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useThemeMode fora do provider');
  return c;
}
