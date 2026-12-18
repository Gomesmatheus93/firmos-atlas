import { z } from 'zod';
import { dateStr, money, optText, positive, reqText } from './common';

export const accountSchema = z.object({
  name: reqText('Nome', 60),
  type: z.enum(['BANCO', 'CAIXA']),
  bankName: optText(60),
  initialBalance: z.coerce.number().default(0),
  active: z.boolean().default(true),
});

export const categorySchema = z.object({
  name: reqText('Nome', 60),
  type: z.enum(['RECEITA', 'DESPESA']),
});

export const titleSchema = z.object({
  kind: z.enum(['RECEBER', 'PAGAR']),
  description: reqText('Descrição', 200),
  customerId: z.string().nullable().optional(),
  supplierId: z.string().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  costCenter: optText(60),
  documentNumber: optText(40),
  issueDate: dateStr.optional(),
  dueDate: dateStr,
  amount: positive('Valor'),
  paymentMethod: optText(40),
  notes: optText(1000),
  /** Lançamento recorrente: repete mensalmente por N meses (despesas fixas). */
  repeatMonths: z.coerce.number().int().min(1).max(60).default(1),
  /** Já lançar como pago (lançamento avulso à vista). */
  payNow: z.object({ accountId: z.string().min(1, 'Selecione a conta'), date: dateStr }).nullable().optional(),
});
export type TitleInput = z.infer<typeof titleSchema>;

export const titleUpdateSchema = z.object({
  description: reqText('Descrição', 200),
  categoryId: z.string().nullable().optional(),
  costCenter: optText(60),
  documentNumber: optText(40),
  dueDate: dateStr,
  amount: positive('Valor'),
  paymentMethod: optText(40),
  notes: optText(1000),
});

export const paymentSchema = z.object({
  date: dateStr,
  accountId: z.string().min(1, 'Selecione a conta/caixa'),
  amount: positive('Valor'),
  interest: money.default(0),
  fine: money.default(0),
  discount: money.default(0),
  method: optText(40),
  notes: optText(300),
});
export type PaymentInput = z.infer<typeof paymentSchema>;
