import type { TitleStatus } from '@atlas/shared';

export type Kind = 'RECEBER' | 'PAGAR';

export interface TitleRow {
  id: string;
  kind: Kind;
  description: string;
  status: Exclude<TitleStatus, 'VENCIDO'>;
  overdue: boolean;
  issueDate: string;
  dueDate: string;
  paidAt: string | null;
  amount: number;
  paidAmount: number;
  installment: number;
  installmentsTotal: number;
  paymentMethod: string | null;
  documentNumber: string | null;
  costCenter: string | null;
  notes: string | null;
  categoryId: string | null;
  customer: { id: string; name: string; whatsapp: string | null; phone: string | null } | null;
  supplier: { id: string; name: string } | null;
  category: { id: string; name: string } | null;
  salesOrder: { id: string; number: number } | null;
  purchase: { id: string; number: number } | null;
}

export interface PaymentRow { id: string; date: string; amount: number; interest: number; fine: number; discount: number; total: number; method: string | null; notes: string | null; userName: string | null; account: { id: string; name: string } }

export interface TitleDetail extends TitleRow {
  payments: PaymentRow[];
  suggestion: { days: number; fine: number; interest: number };
}

export interface Account { id: string; name: string; type: 'BANCO' | 'CAIXA'; bankName: string | null; initialBalance: number; active: boolean; inflow: number; outflow: number; balance: number }

export const displayStatus = (t: Pick<TitleRow, 'status' | 'overdue'>) => (t.overdue ? 'VENCIDO' : t.status);
export const kindLabel = (k: Kind) => (k === 'RECEBER' ? 'a receber' : 'a pagar');
