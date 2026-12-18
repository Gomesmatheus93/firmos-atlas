/**
 * Geração de paleta a partir da cor da marca (usado no frontend em runtime e
 * nos PDFs). Retorna tons 50–900 em HSL "h s% l%" (formato de CSS variable do shadcn)
 * e a cor de texto com contraste AA sobre a cor primária.
 */
export type Hsl = { h: number; s: number; l: number };
export const SHADE_KEYS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

export function hexToHsl(hex: string): Hsl {
  let c = hex.replace('#', '').trim();
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  const n = parseInt(c.slice(0, 6), 16);
  if (Number.isNaN(n)) return { h: 25, s: 45, l: 30 };
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex({ h, s, l }: Hsl): string {
  const sat = s / 100;
  const lig = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export const hslStr = (c: Hsl) => `${c.h} ${c.s}% ${c.l}%`;

function luminance(hex: string): number {
  const c = hex.replace('#', '');
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Texto (branco ou quase preto) com melhor contraste sobre a cor dada. */
export function readableOn(hex: string): string {
  return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#1c1917') ? '#ffffff' : '#1c1917';
}

const LIGHTNESS: Record<(typeof SHADE_KEYS)[number], number> = {
  50: 97,
  100: 93,
  200: 85,
  300: 74,
  400: 61,
  500: 49,
  600: 40,
  700: 32,
  800: 24,
  900: 17,
};

export function buildShades(hex: string): Record<(typeof SHADE_KEYS)[number], Hsl> {
  const base = hexToHsl(hex);
  const out = {} as Record<(typeof SHADE_KEYS)[number], Hsl>;
  for (const k of SHADE_KEYS) {
    // saturação ligeiramente menor nos extremos para tons mais elegantes
    const s = k <= 100 ? Math.min(base.s, 60) : k >= 800 ? Math.min(base.s, 55) : base.s;
    out[k] = { h: base.h, s, l: LIGHTNESS[k] };
  }
  return out;
}

/**
 * Ajusta a luminosidade da cor até atingir contraste mínimo (AA = 4.5) contra o fundo.
 * Usado para garantir que botões/links na cor da marca sejam legíveis.
 */
export function ensureContrast(hex: string, against: string, min = 4.5): string {
  let c = hexToHsl(hex);
  const darker = luminance(against) > 0.5;
  for (let i = 0; i < 40 && contrastRatio(hslToHex(c), against) < min; i++) {
    c = { ...c, l: Math.max(0, Math.min(100, c.l + (darker ? -2 : 2))) };
  }
  return hslToHex(c);
}
