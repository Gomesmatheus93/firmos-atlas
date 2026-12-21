import {
  BarChart3,
  Boxes,
  Factory,
  Hammer,
  LayoutDashboard,
  LockKeyhole,
  Package,
  Settings,
  ShoppingBasket,
  ShoppingCart,
  Tag,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { hasPrivateNotes, type ModuleKey, type Resource } from '@atlas/shared';
import type { SessionUser, TenantConfig } from './types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** sem `resource`: visível a qualquer perfil (respeitando `onlyIf`) */
  resource?: Resource;
  module?: ModuleKey;
  onlyIf?: (u: SessionUser | null) => boolean;
  badgeKey?: string;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Menu na ordem da referência. Rótulos dos módulos vêm do SETOR do tenant. */
export function buildNav(t: TenantConfig): NavGroup[] {
  const L = t.vertical.labels.modules;
  return [
    { label: 'Menu principal', items: [{ to: '/', label: 'Visão geral', icon: LayoutDashboard, resource: 'dashboard' }] },
    {
      label: 'Operação',
      items: [
        { to: '/compras', label: L.compras, icon: ShoppingBasket, resource: 'compras', module: 'compras' },
        { to: '/catalogo', label: L.catalogo, icon: Tag, resource: 'catalogo', module: 'catalogo' },
        { to: '/producao', label: L.producao, icon: Factory, resource: 'producao', module: 'producao', badgeKey: 'producao' },
        { to: '/estoque/materia-prima', label: L.estoque_mp, icon: Boxes, resource: 'estoque_mp', module: 'estoque_mp', badgeKey: 'estoque_mp' },
        { to: '/estoque/acabados', label: L.estoque_acabados, icon: Package, resource: 'estoque_acabados', module: 'estoque_acabados', badgeKey: 'estoque_acabados' },
        { to: '/vendas', label: L.vendas, icon: ShoppingCart, resource: 'vendas', module: 'vendas', badgeKey: 'vendas' },
      ],
    },
    {
      label: 'Serviços',
      items: [
        { to: '/entregas', label: L.entregas, icon: Truck, resource: 'entregas', module: 'entregas', badgeKey: 'entregas' },
        { to: '/instalacoes', label: L.instalacoes, icon: Hammer, resource: 'instalacoes', module: 'instalacoes', badgeKey: 'instalacoes' },
      ],
    },
    {
      label: 'Administração',
      items: [
        { to: '/financeiro', label: L.financeiro, icon: Wallet, resource: 'financeiro', module: 'financeiro', badgeKey: 'financeiro' },
        { to: '/relatorios', label: L.relatorios, icon: BarChart3, resource: 'relatorios', module: 'relatorios' },
        { to: '/configuracoes', label: 'Configurações', icon: Settings, resource: 'configuracoes' },
      ],
    },
    {
      label: 'Pessoal',
      items: [{ to: '/notas', label: 'Bloco de notas', icon: LockKeyhole, onlyIf: (u) => hasPrivateNotes(u?.role) }],
    },
  ];
}

export function visibleNav(t: TenantConfig, can: (r: Resource) => boolean, user: SessionUser | null): NavGroup[] {
  return buildNav(t)
    .map((g) => ({ ...g, items: g.items.filter((i) => (!i.resource || can(i.resource)) && (!i.onlyIf || i.onlyIf(user))) }))
    .filter((g) => g.items.length > 0);
}

/** Formata número de documento conforme a numeração configurada (ex.: PED-00042). */
const SERVICE_PREFIX = { delivery: 'ENT-', installation: 'INS-' } as const;

export function docNumber(t: TenantConfig | null, kind: 'order' | 'purchase' | 'production' | 'delivery' | 'installation', n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  const cfg = kind === 'delivery' || kind === 'installation' ? { prefix: SERVICE_PREFIX[kind], padding: 4 } : (t?.settings.numbering[kind] ?? { prefix: '', padding: 5 });
  return `${cfg.prefix}${String(n).padStart(cfg.padding, '0')}`;
}
