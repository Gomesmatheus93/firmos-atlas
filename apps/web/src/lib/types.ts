import type { ModuleFlags, Role, TenantSettings, VerticalDefinition } from '@atlas/shared';

export interface Branding {
  /** null = marca da plataforma (login/cadastro sem empresa identificada) */
  slug: string | null;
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
  slug: string;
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
  /** bloco de notas privado liberado pelo administrador */
  privateNotesEnabled?: boolean;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}
