import { z } from 'zod';
import { MODULE_KEYS } from '../permissions';
import { hexColor, optEmail, optText } from './common';

export const brandingSchema = z.object({
  systemName: z.string().trim().min(2, 'Informe o nome do sistema').max(40),
  tagline: optText(60),
  primaryColor: hexColor,
  accentColor: hexColor,
  themeMode: z.enum(['light', 'dark', 'system']),
  showPoweredBy: z.boolean(),
  logoUrl: z.string().nullable().optional(),
  faviconUrl: z.string().nullable().optional(),
});
export type BrandingInput = z.infer<typeof brandingSchema>;

export const companySchema = z.object({
  companyName: z.string().trim().min(2, 'Informe a razão social / nome da empresa').max(120),
  cnpj: optText(20),
  phone: optText(20),
  email: optEmail,
  address: optText(200),
  city: optText(80),
  state: optText(2),
});
export type CompanyInput = z.infer<typeof companySchema>;

export const modulesSchema = z.object(
  Object.fromEntries(MODULE_KEYS.map((k) => [k, z.boolean()])) as Record<(typeof MODULE_KEYS)[number], z.ZodBoolean>,
);

const numbering = z.object({ prefix: z.string().max(8), padding: z.coerce.number().int().min(1).max(10) });
export const tenantSettingsSchema = z.object({
  productCategories: z.array(z.string().trim().min(1)).min(1, 'Mantenha ao menos uma categoria'),
  units: z.array(z.object({ code: z.string().trim().min(1), name: z.string().trim().min(1) })),
  paymentMethods: z.array(z.string().trim().min(1)).min(1, 'Mantenha ao menos uma forma de pagamento'),
  numbering: z.object({ order: numbering, purchase: numbering, production: numbering }),
  finance: z.object({
    lateFeePercent: z.coerce.number().min(0).max(20),
    interestMonthlyPercent: z.coerce.number().min(0).max(20),
  }),
});
export type TenantSettings = z.infer<typeof tenantSettingsSchema>;
