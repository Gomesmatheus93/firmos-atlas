import bcrypt from 'bcryptjs';
import type { Role } from '@atlas/shared';
import { forTenant, prisma } from '../db';
import { defaultSettings } from '../tenants';
import { getVertical } from '../verticals';

export interface CreateTenantInput {
  slug: string;
  companyName: string;
  systemName?: string | null;
  tagline?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  showPoweredBy?: boolean;
  vertical?: string;
  primaryColor?: string;
  accentColor?: string;
  domain?: string | null;
  cnpj?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  admin: { name: string; email: string; password: string };
  extraUsers?: { name: string; email: string; password: string; role: Role }[];
  withSuggestedMaterials?: boolean;
}

/** Cria um tenant com marca, módulos/preferências do setor, usuário admin, categorias e contas financeiras padrão. */
export async function createTenant(input: CreateTenantInput) {
  const v = getVertical(input.vertical ?? 'serraria');
  const tenant = await prisma.tenant.create({
    data: {
      slug: input.slug,
      domain: input.domain ?? null,
      vertical: v.id,
      companyName: input.companyName,
      systemName: input.systemName ?? null,
      tagline: input.tagline ?? 'Gestão empresarial',
      logoUrl: input.logoUrl ?? null,
      faviconUrl: input.faviconUrl ?? null,
      showPoweredBy: input.showPoweredBy ?? true,
      // azul Firmus como padrão; cada empresa pode trocar em Configurações → Marca
      primaryColor: input.primaryColor ?? '#2563eb',
      accentColor: input.accentColor ?? '#0ea5e9',
      cnpj: input.cnpj ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      city: input.city ?? null,
      state: input.state ?? null,
      address: input.address ?? null,
      modules: v.defaultModules,
      settings: defaultSettings(v),
    },
  });
  const db = forTenant(tenant.id);
  const users = [{ ...input.admin, role: 'ADMIN' as Role }, ...(input.extraUsers ?? [])];
  for (const u of users) {
    await db.user.create({
      data: { tenantId: tenant.id, name: u.name, email: u.email.toLowerCase(), role: u.role, passwordHash: await bcrypt.hash(u.password, 10) },
    });
  }
  await db.financialCategory.createMany({
    data: v.financialCategories.map((c) => ({ tenantId: tenant.id, name: c.name, type: c.type, key: c.key ?? null })),
  });
  await db.financialAccount.createMany({
    data: [
      { tenantId: tenant.id, name: 'Caixa da loja', type: 'CAIXA', initialBalance: 0 },
      { tenantId: tenant.id, name: 'Conta corrente', type: 'BANCO', bankName: 'Banco do Brasil', initialBalance: 0 },
    ],
  });
  if (input.withSuggestedMaterials) {
    await db.material.createMany({
      data: v.suggestedMaterials.map((m) => ({ tenantId: tenant.id, name: m.name, kind: m.kind, unit: m.unit, scientificName: m.scientificName ?? null })),
    });
  }
  return tenant;
}
