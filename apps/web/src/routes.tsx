import { lazy, type ComponentType } from 'react';
import type { Resource } from '@atlas/shared';

export interface AppRoute {
  path: string;
  resource?: Resource;
  Component: ComponentType;
  /** Fora do layout (ex.: páginas de impressão). */
  bare?: boolean;
}

export const ROUTES: AppRoute[] = [
  { path: '/', resource: 'dashboard', Component: lazy(() => import('./pages/dashboard')) },
  { path: '/compras', resource: 'compras', Component: lazy(() => import('./pages/purchases')) },
  { path: '/catalogo', resource: 'catalogo', Component: lazy(() => import('./pages/catalog')) },
  { path: '/producao', resource: 'producao', Component: lazy(() => import('./pages/production')) },
  { path: '/estoque/materia-prima', resource: 'estoque_mp', Component: lazy(() => import('./pages/stock/raw')) },
  { path: '/estoque/acabados', resource: 'estoque_acabados', Component: lazy(() => import('./pages/stock/finished')) },
  { path: '/vendas', resource: 'vendas', Component: lazy(() => import('./pages/sales')) },
  { path: '/vendas/pedidos/:id', resource: 'vendas', Component: lazy(() => import('./pages/sales/order-detail')) },
  { path: '/imprimir/pedido/:id', resource: 'vendas', bare: true, Component: lazy(() => import('./pages/print/order')) },
  { path: '/entregas', resource: 'entregas', Component: lazy(() => import('./pages/deliveries')) },
  { path: '/instalacoes', resource: 'instalacoes', Component: lazy(() => import('./pages/installations')) },
  { path: '/financeiro', resource: 'financeiro', Component: lazy(() => import('./pages/finance')) },
  { path: '/relatorios', resource: 'relatorios', Component: lazy(() => import('./pages/reports')) },
  { path: '/imprimir/relatorio/:key', resource: 'relatorios', bare: true, Component: lazy(() => import('./pages/print/report')) },
  // sem `resource`: qualquer perfil; a liberação é por usuário (privateNotesEnabled) e conferida pela API
  { path: '/notas', Component: lazy(() => import('./pages/notes')) },
  { path: '/configuracoes', resource: 'configuracoes', Component: lazy(() => import('./pages/settings')) },
];
