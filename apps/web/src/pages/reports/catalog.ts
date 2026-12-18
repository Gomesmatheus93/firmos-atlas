import { format, startOfMonth, subMonths } from 'date-fns';
import { BarChart3, Boxes, Factory, LineChart, Percent, ReceiptText, ScrollText, ShoppingBasket, Trees, Truck, UserRound, Users, type LucideIcon } from 'lucide-react';

export interface ReportMeta { key: string; label: string; icon: LucideIcon; group: string; period: boolean }

export const REPORTS: ReportMeta[] = [
  { key: 'vendas-periodo', label: 'Faturamento por período', icon: BarChart3, group: 'Vendas', period: true },
  { key: 'vendas-produto', label: 'Vendas por produto', icon: Boxes, group: 'Vendas', period: true },
  { key: 'vendas-cliente', label: 'Vendas por cliente', icon: Users, group: 'Vendas', period: true },
  { key: 'vendas-vendedor', label: 'Vendas por vendedor', icon: UserRound, group: 'Vendas', period: true },
  { key: 'curva-abc', label: 'Curva ABC de produtos', icon: LineChart, group: 'Vendas', period: true },
  { key: 'margem-produto', label: 'Margem por produto', icon: Percent, group: 'Vendas', period: false },
  { key: 'compras-fornecedor', label: 'Compras por fornecedor', icon: Truck, group: 'Compras e estoque', period: true },
  { key: 'compras-especie', label: 'Compras por espécie', icon: Trees, group: 'Compras e estoque', period: true },
  { key: 'custo-madeira', label: 'Custo médio da madeira', icon: ShoppingBasket, group: 'Compras e estoque', period: true },
  { key: 'estoque-valorizado', label: 'Estoque valorizado', icon: Boxes, group: 'Compras e estoque', period: false },
  { key: 'producao', label: 'Produção, perdas e rendimento', icon: Factory, group: 'Produção', period: true },
  { key: 'aging', label: 'Aging de contas', icon: ReceiptText, group: 'Financeiro', period: false },
  { key: 'dre', label: 'DRE simplificada', icon: ScrollText, group: 'Financeiro', period: true },
];
export const reportMeta = (k: string) => REPORTS.find((r) => r.key === k) ?? REPORTS[0]!;

/** Período padrão: 12 meses fechando hoje (início no 1º dia do mês). */
export const defaultRange = (): [string, string] => [format(startOfMonth(subMonths(new Date(), 11)), 'yyyy-MM-dd'), format(new Date(), 'yyyy-MM-dd')];
