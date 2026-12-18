import type { Prisma } from '@prisma/client';
import { listQuerySchema, type ListQuery } from '@atlas/shared';

export type ListParams = ListQuery & { f: Record<string, string | undefined> };

/** Paginação/ordenação padronizadas + filtros livres em `f` (strings vazias viram undefined). */
export function parseList(query: unknown): ListParams {
  const base = listQuerySchema.parse(query);
  const f: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries((query ?? {}) as Record<string, unknown>)) {
    if (typeof v === 'string' && v !== '') f[k] = v;
  }
  return { ...base, f };
}

export function pageArgs(q: ListQuery) {
  return { skip: (q.page - 1) * q.pageSize, take: q.pageSize };
}

export function orderBy<T extends string>(
  q: ListQuery,
  allowed: readonly T[],
  fallback: Record<string, 'asc' | 'desc'>,
): Record<string, 'asc' | 'desc'> {
  if (q.sort && (allowed as readonly string[]).includes(q.sort)) return { [q.sort]: q.dir ?? 'asc' };
  return fallback;
}

export const contains = (q?: string): Prisma.StringFilter | undefined =>
  q ? { contains: q, mode: 'insensitive' } : undefined;

/** Converte "aaaa-mm-dd" em Date ao meio-dia UTC (evita deslocamento de fuso em colunas @db.Date). */
export function toDateOnly(v: string | Date | null | undefined): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  return new Date(`${v.slice(0, 10)}T12:00:00.000Z`);
}

export function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setUTCDate(r.getUTCDate() + days);
  return r;
}

export function todayDateOnly(): Date {
  const now = new Date();
  const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return toDateOnly(local)!;
}

export const emptyToNull = <T>(v: T | '' | undefined): T | null => (v === '' || v === undefined ? null : v);
