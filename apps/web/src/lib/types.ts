import type { ModuleFlags, Role, TenantSettings, VerticalDefinition } from '@atlas/shared';

export interface Branding {
  slug: string;
  systemName: string;
  companyName: string;
  tagline: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  accentColor: string;
  themeMode: 'light' | 'dark' | 'system';
  showPoweredBy: boolean;
}

export interface TenantConfig extends Branding {
  id: string;
  vertical: VerticalDefinition;
  company: {
    companyName: string;
    cnpj: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
  };
  modules: ModuleFlags;
  settings: TenantSettings;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}
