import { buildShades, ensureContrast, hexToHsl, hslStr, hslToHex, readableOn, SHADE_KEYS } from '@atlas/shared';

export type Mode = 'light' | 'dark';

/**
 * Aplica a marca do tenant como CSS variables (HSL) no <html>.
 * - Gera tons 50–900 da cor primária e da cor de destaque.
 * - Garante contraste AA (4.5:1) para --primary sobre o fundo do modo atual.
 * - Sidebar clara (estilo SaaS): fundo neutro, item ativo com fundo levemente tingido
 *   pela cor primária (bg-sidebar-active/10) e texto na cor primária com contraste garantido.
 */
export function applyBrandTheme(primary: string, accent: string, mode: Mode, target: HTMLElement = document.documentElement) {
  const p = buildShades(primary);
  const a = buildShades(accent);
  const vars: Record<string, string> = {};
  for (const k of SHADE_KEYS) vars[`--brand-${k}`] = hslStr(p[k]);

  if (mode === 'light') {
    const prim = ensureContrast(primary, '#f8fafc', 4.5);
    vars['--primary'] = hslStr(hexToHsl(prim));
    vars['--primary-foreground'] = hslStr(hexToHsl(readableOn(prim)));
    vars['--ring'] = hslStr(hexToHsl(prim));
    vars['--sidebar'] = '0 0% 100%';
    vars['--sidebar-foreground'] = '217 33% 17%';
    vars['--sidebar-muted'] = '215 16% 47%';
    vars['--sidebar-border'] = '214 32% 91%';
    vars['--sidebar-active'] = hslStr(hexToHsl(prim));
    // texto do item ativo sobre o fundo tingido (≈ brand-50)
    vars['--sidebar-active-foreground'] = hslStr(hexToHsl(ensureContrast(prim, hslToHex(p[50]), 4.5)));
    vars['--chart-1'] = hslStr(p[600]);
  } else {
    const prim = ensureContrast(hslToHex(p[400]), '#0b1120', 4.5);
    vars['--primary'] = hslStr(hexToHsl(prim));
    vars['--primary-foreground'] = hslStr(hexToHsl(readableOn(prim)));
    vars['--ring'] = hslStr(hexToHsl(prim));
    vars['--sidebar'] = '222 41% 7%';
    vars['--sidebar-foreground'] = '210 40% 92%';
    vars['--sidebar-muted'] = '215 20% 62%';
    vars['--sidebar-border'] = '217 30% 16%';
    vars['--sidebar-active'] = hslStr(hexToHsl(prim));
    vars['--sidebar-active-foreground'] = hslStr(hexToHsl(ensureContrast(hslToHex(p[300]), '#0f1a33', 4.5)));
    vars['--chart-1'] = hslStr(p[400]);
  }
  const acc = hexToHsl(accent);
  vars['--highlight'] = hslStr(acc);
  vars['--highlight-foreground'] = hslStr(hexToHsl(readableOn(accent)));
  // destaque claro para textos sobre fundos escuros da marca (ex.: painel do login)
  vars['--highlight-soft'] = hslStr(a[300]);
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
