/** Formatadores pt-BR (moeda, números, datas). Sem dependências externas. */
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brlCompact = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function toNumber(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function formatCurrency(v: unknown): string {
  return brl.format(toNumber(v));
}

export function formatCurrencyCompact(v: unknown): string {
  return brlCompact.format(toNumber(v));
}

export function formatNumber(v: unknown, digits = 0): string {
  return toNumber(v).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatVolume(v: unknown): string {
  return `${formatNumber(v, 3)} m³`;
}

export function formatQty(v: unknown, unit = 'un'): string {
  const n = toNumber(v);
  if (unit === 'm3' || unit === 'm³') return formatVolume(n);
  const digits = Number.isInteger(n) ? 0 : 2;
  return `${formatNumber(n, digits)} ${unitLabel(unit)}`;
}

export function unitLabel(unit: string): string {
  return unit === 'm3' ? 'm³' : unit === 'm2' ? 'm²' : unit;
}

export function formatPercent(v: unknown, digits = 1): string {
  return `${formatNumber(v, digits)}%`;
}

function toDate(v: string | Date | null | undefined): Date | null {
  if (!v) return null;
  const d = typeof v === 'string' ? new Date(v.length === 10 ? `${v}T12:00:00` : v) : v;
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Campos só-data (@db.Date) chegam como meia-noite UTC: lê o dia sem converter fuso. */
const DATE_ONLY = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/;

export function formatDate(v: string | Date | null | undefined): string {
  const m = typeof v === 'string' ? DATE_ONLY.exec(v) : null;
  const d = toDate(m ? m[1] : v);
  return d ? d.toLocaleDateString('pt-BR') : '—';
}

export function formatDateTime(v: string | Date | null | undefined): string {
  const d = toDate(v);
  return d ? `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : '—';
}

/** Data ISO (aaaa-mm-dd) no fuso local, para inputs type=date. */
export function isoDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function onlyDigits(v: string | null | undefined): string {
  return (v ?? '').replace(/\D/g, '');
}

export function formatPhone(v: string | null | undefined): string {
  const d = onlyDigits(v);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return v ?? '';
}

export const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const MONTHS_LONG = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

/** Volume de madeira em m³ a partir de espessura (cm) × largura (cm) × comprimento (m) × quantidade. */
export function woodVolume(thicknessCm: number, widthCm: number, lengthM: number, qty: number): number {
  const v = (thicknessCm / 100) * (widthCm / 100) * lengthM * qty;
  return Math.round(v * 1000) / 1000;
}

/** Arredonda para 2 casas (moeda) evitando erros de ponto flutuante na UI. */
export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}
