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
  { path: '/estoque/materia-prima', resource: 'estoque_mp', Component: lazy(() => import('./pages/stock/raw')) },
  { path: '/configuracoes', resource: 'configuracoes', Component: lazy(() => import('./pages/settings')) },
];
