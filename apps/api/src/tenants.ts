import type { Tenant } from '@prisma/client';
import {
  ALL_MODULES_ON,
  MODULE_KEYS,
  type ModuleFlags,
  type TenantSettings,
  type VerticalDefinition,
} from '@atlas/shared';
import { prisma } from './db';
import { env } from './env';
import { getVertical } from './verticals';

export const DEFAULT_SYSTEM_NAME = 'Firmus Atlas';

export function defaultSettings(v: VerticalDefinition): TenantSettings {
  return {
    productCategories: [...v.productCategories],
    units: [...v.units],
    paymentMethods: [...v.paymentMethods],
    numbering: {
      order: { prefix: 'PED-', padding: 5 },
      purchase: { prefix: 'CMP-', padding: 5 },
      production: { prefix: 'OP-', padding: 5 },
    },
    finance: { lateFeePercent: 2, interestMonthlyPercent: 1 },
  };
}

export function tenantModules(t: Tenant): ModuleFlags {
  const raw = (t.modules ?? {}) as Partial<ModuleFlags>;
  return Object.fromEntries(MODULE_KEYS.map((k) => [k, raw[k] ?? ALL_MODULES_ON[k]])) as ModuleFlags;
}

export function tenantSettings(t: Tenant): TenantSettings {
  const def = defaultSettings(getVertical(t.vertical));
  const raw = (t.settings ?? {}) as Partial<TenantSettings>;
  return {
    ...def,
    ...raw,
    numbering: { ...def.numbering, ...(raw.numbering ?? {}) },
    finance: { ...def.finance, ...(raw.finance ?? {}) },
  };
}

/** Dados de marca visíveis publicamente (tela de login, título da aba, favicon). */
export function publicBranding(t: Tenant) {
  return {
    slug: t.slug,
    systemName: t.systemName || DEFAULT_SYSTEM_NAME,
    companyName: t.companyName,
    tagline: t.tagline,
    logoUrl: t.logoUrl,
    faviconUrl: t.faviconUrl,
    primaryColor: t.primaryColor,
    accentColor: t.accentColor,
    themeMode: t.themeMode,
    showPoweredBy: t.showPoweredBy,
  };
}

/** Configuração completa do tenant para usuários autenticados. */
export function tenantConfig(t: Tenant) {
  return {
    id: t.id,
    ...publicBranding(t),
    vertical: getVertical(t.vertical),
    company: {
      companyName: t.companyName,
      cnpj: t.cnpj,
      phone: t.phone,
      email: t.email,
      address: t.address,
      city: t.city,
      state: t.state,
    },
    modules: tenantModules(t),
    settings: tenantSettings(t),
  };
}

const cache = new Map<string, { t: Tenant; exp: number }>();

export async function getTenantById(id: string): Promise<Tenant | null> {
  const hit = cache.get(id);
  if (hit && hit.exp > Date.now()) return hit.t;
  const t = await prisma.tenant.findUnique({ where: { id } });
  if (t) cache.set(id, { t, exp: Date.now() + 15_000 });
  return t;
}

export function invalidateTenant(id: string) {
  cache.delete(id);
}

/** Resolve o tenant por slug explícito, domínio da requisição ou o padrão configurado. */
/** Só por slug ou domínio próprio — sem cair no tenant padrão (usado no login SaaS). */
export async function findTenantExact(opts: { slug?: string | null; host?: string | null }): Promise<Tenant | null> {
  if (opts.slug) {
    const t = await prisma.tenant.findUnique({ where: { slug: opts.slug } });
    return t?.active ? t : null;
  }
  if (opts.host) {
    const host = opts.host.split(':')[0]!.toLowerCase();
    const t = await prisma.tenant.findUnique({ where: { domain: host } });
    if (t?.active) return t;
  }
  return null;
}

/** Marca padrão da plataforma (tela de login/cadastro sem empresa identificada). */
export const PLATFORM_BRANDING = {
  slug: null,
  systemName: DEFAULT_SYSTEM_NAME,
  companyName: 'Firmus Tech',
  tagline: 'Gestão empresarial que se adapta ao seu negócio',
  // arquivos servidos pelo web (apps/web/public/brand)
  logoUrl: '/brand/firmus-mark.png',
  faviconUrl: '/brand/favicon-64.png',
  primaryColor: '#2563eb',
  accentColor: '#0ea5e9',
  themeMode: 'light',
  showPoweredBy: false,
};

export async function resolveTenant(opts: { slug?: string | null; host?: string | null }): Promise<Tenant | null> {
  if (opts.slug) {
    const t = await prisma.tenant.findUnique({ where: { slug: opts.slug } });
    if (t?.active) return t;
  }
  if (opts.host) {
    const host = opts.host.split(':')[0]!.toLowerCase();
    const t = await prisma.tenant.findUnique({ where: { domain: host } });
    if (t?.active) return t;
  }
  const def = await prisma.tenant.findUnique({ where: { slug: env.DEFAULT_TENANT_SLUG } });
  if (def?.active) return def;
  return prisma.tenant.findFirst({ where: { active: true }, orderBy: { createdAt: 'asc' } });
}
