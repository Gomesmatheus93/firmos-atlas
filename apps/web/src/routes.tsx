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
  { path: '/configuracoes', resource: 'configuracoes', Component: lazy(() => import('./pages/settings')) },
];
