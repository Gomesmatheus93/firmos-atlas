/**
 * Perfis e permissões. Os perfis são fixos (definidos em código) e o mapa abaixo
 * é a fonte única usada tanto pelos guards da API quanto pelo menu do frontend.
 */
export const ROLES = ['ADMIN', 'GERENTE', 'PRODUCAO', 'VENDEDOR', 'FINANCEIRO'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  GERENTE: 'Gerente',
  PRODUCAO: 'Produção',
  VENDEDOR: 'Vendedor',
  FINANCEIRO: 'Financeiro',
};

/** Módulos de negócio que podem ser ligados/desligados por tenant. */
export const MODULE_KEYS = [
  'compras',
  'catalogo',
  'producao',
  'estoque_mp',
  'estoque_acabados',
  'vendas',
  'entregas',
  'instalacoes',
  'financeiro',
  'relatorios',
] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];
export type ModuleFlags = Record<ModuleKey, boolean>;

export type Resource = 'dashboard' | ModuleKey | 'configuracoes' | 'usuarios' | 'auditoria';
export type Access = 'read' | 'write';

const ALL_WRITE: Partial<Record<Resource, Access>> = {
  dashboard: 'read',
  compras: 'write',
  catalogo: 'write',
  producao: 'write',
  estoque_mp: 'write',
  estoque_acabados: 'write',
  vendas: 'write',
  entregas: 'write',
  instalacoes: 'write',
  financeiro: 'write',
  relatorios: 'read',
  configuracoes: 'write',
  auditoria: 'read',
};

export const PERMISSIONS: Record<Role, Partial<Record<Resource, Access>>> = {
  ADMIN: { ...ALL_WRITE, usuarios: 'write' },
  GERENTE: { ...ALL_WRITE },
  PRODUCAO: {
    dashboard: 'read',
    producao: 'write',
    estoque_mp: 'write',
    estoque_acabados: 'write',
    compras: 'read',
    catalogo: 'read',
  },
  VENDEDOR: {
    dashboard: 'read',
    vendas: 'write',
    catalogo: 'read',
    estoque_acabados: 'read',
    entregas: 'read',
    instalacoes: 'read',
  },
  FINANCEIRO: {
    dashboard: 'read',
    financeiro: 'write',
    relatorios: 'read',
    compras: 'read',
    vendas: 'read',
  },
};

export function can(role: Role | undefined | null, resource: Resource, access: Access = 'read'): boolean {
  if (!role) return false;
  const granted = PERMISSIONS[role]?.[resource];
  if (!granted) return false;
  return access === 'read' ? true : granted === 'write';
}

export const ALL_MODULES_ON: ModuleFlags = Object.fromEntries(MODULE_KEYS.map((k) => [k, true])) as ModuleFlags;

/** Bloco de notas privado: exclusivo do perfil Administrador (cada um com o próprio cofre, sem compartilhar). */
export const hasPrivateNotes = (role: Role | null | undefined): boolean => role === 'ADMIN';
