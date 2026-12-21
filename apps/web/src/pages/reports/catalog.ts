import { format, startOfMonth, subMonths } from 'date-fns';
import { BarChart3, Boxes, Factory, LineChart, Percent, ReceiptText, ScrollText, ShoppingBasket, Trees, Truck, UserRound, Users, type LucideIcon } from 'lucide-react';

import type { ModuleKey, VerticalDefinition } from '@atlas/shared';

export interface ReportMeta {
  key: string;
  label: string;
  icon: LucideIcon;
  group: string;
  period: boolean;
  /** só aparece com estes módulos ligados */
  modules?: ModuleKey[];
  /** só para nichos com material medido em m³ (ex.: madeira serrada) */
  dims?: boolean;
}

export const REPORTS: ReportMeta[] = [
  { key: 'vendas-periodo', label: 'Faturamento por período', icon: BarChart3, group: 'Vendas', period: true },
  { key: 'vendas-produto', label: 'Vendas por produto', icon: Boxes, group: 'Vendas', period: true },
  { key: 'vendas-cliente', label: 'Vendas por cliente', icon: Users, group: 'Vendas', period: true },
  { key: 'vendas-vendedor', label: 'Vendas por vendedor', icon: UserRound, group: 'Vendas', period: true },
  { key: 'curva-abc', label: 'Curva ABC de produtos', icon: LineChart, group: 'Vendas', period: true },
  { key: 'margem-produto', label: 'Margem por produto', icon: Percent, group: 'Vendas', period: false },
  { key: 'compras-fornecedor', label: 'Compras por fornecedor', icon: Truck, group: 'Compras e estoque', period: true, modules: ['compras'] },
  { key: 'compras-especie', label: 'Compras por material', icon: Trees, group: 'Compras e estoque', period: true, modules: ['compras'] },
  { key: 'custo-madeira', label: 'Custo médio do material principal', icon: ShoppingBasket, group: 'Compras e estoque', period: true, modules: ['compras', 'estoque_mp'], dims: true },
  { key: 'estoque-valorizado', label: 'Estoque valorizado', icon: Boxes, group: 'Compras e estoque', period: false },
  { key: 'producao', label: 'Produção, perdas e rendimento', icon: Factory, group: 'Produção', period: true, modules: ['producao'] },
  { key: 'aging', label: 'Aging de contas', icon: ReceiptText, group: 'Financeiro', period: false, modules: ['financeiro'] },
  { key: 'dre', label: 'DRE simplificada', icon: ScrollText, group: 'Financeiro', period: true, modules: ['financeiro'] },
];
export const reportMeta = (k: string) => REPORTS.find((r) => r.key === k) ?? REPORTS[0]!;

/** Relatórios que fazem sentido para o nicho e os módulos ligados da empresa. */
export function availableReports(modules: Record<ModuleKey, boolean>, vertical: VerticalDefinition) {
  const dims = vertical.materialKinds.some((k) => k.usesDimensions);
  return REPORTS.filter((r) => (r.modules ?? []).every((m) => modules[m]) && (!r.dims || dims));
}

/** Período padrão: 12 meses fechando hoje (início no 1º dia do mês). */
export const defaultRange = (): [string, string] => [format(startOfMonth(subMonths(new Date(), 11)), 'yyyy-MM-dd'), format(new Date(), 'yyyy-MM-dd')];
