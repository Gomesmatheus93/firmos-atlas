import { buildShades, ensureContrast, hexToHsl, hslStr, hslToHex, readableOn, SHADE_KEYS } from '@atlas/shared';

export type Mode = 'light' | 'dark';

/**
 * Aplica a marca do tenant como CSS variables (HSL) no <html>.
 * - Gera tons 50–900 da cor primária e da cor de destaque.
 * - Garante contraste AA (4.5:1) para --primary sobre o fundo do modo atual.
 * - Sidebar usa o tom 900 da marca (como a referência: marrom escuro) e o destaque no item ativo.
 */
export function applyBrandTheme(primary: string, accent: string, mode: Mode, target: HTMLElement = document.documentElement) {
  const p = buildShades(primary);
  const a = buildShades(accent);
  const vars: Record<string, string> = {};
  for (const k of SHADE_KEYS) vars[`--brand-${k}`] = hslStr(p[k]);

  const base = hexToHsl(primary);
  if (mode === 'light') {
    const prim = ensureContrast(primary, '#fbfaf8', 4.5);
    vars['--primary'] = hslStr(hexToHsl(prim));
    vars['--primary-foreground'] = hslStr(hexToHsl(readableOn(prim)));
    vars['--ring'] = hslStr(hexToHsl(prim));
    vars['--sidebar'] = hslStr({ h: base.h, s: Math.min(base.s, 45), l: 14 });
    vars['--chart-1'] = hslStr(p[600]);
  } else {
    const prim = ensureContrast(hslToHex(p[400]), '#121010', 4.5);
    vars['--primary'] = hslStr(hexToHsl(prim));
    vars['--primary-foreground'] = hslStr(hexToHsl(readableOn(prim)));
    vars['--ring'] = hslStr(hexToHsl(prim));
    vars['--sidebar'] = hslStr({ h: base.h, s: Math.min(base.s, 25), l: 8 });
    vars['--chart-1'] = hslStr(p[400]);
  }
  const acc = hexToHsl(accent);
  vars['--highlight'] = hslStr(acc);
  vars['--highlight-foreground'] = hslStr(hexToHsl(readableOn(accent)));
  vars['--sidebar-foreground'] = hslStr({ h: base.h, s: 25, l: 96 });
  vars['--sidebar-muted'] = hslStr({ h: base.h, s: 14, l: 72 });
  vars['--sidebar-border'] = hslStr({ h: base.h, s: 25, l: 96 });
  vars['--sidebar-active'] = hslStr(acc);
  vars['--sidebar-active-foreground'] = hslStr(hexToHsl(readableOn(accent)));
  vars['--chart-2'] = hslStr(mode === 'light' ? a[500] : a[400]);
  vars['--chart-3'] = hslStr(mode === 'light' ? p[300] : p[600]);
  for (const [k, v] of Object.entries(vars)) target.style.setProperty(k, v);
}

export function setFavicon(url: string | null | undefined, primary: string, accent: string) {
  const link = document.getElementById('app-favicon') as HTMLLinkElement | null;
  if (!link) return;
  if (url) {
    link.href = url;
    return;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${primary}"/><path d="M9 22 16 9l7 13" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
