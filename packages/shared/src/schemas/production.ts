import { z } from 'zod';
import { PRIORITIES, PRODUCTION_STATUS } from '../status';
import { idSchema, optDate, optNumber, optText, positive, reqText } from './common';

export const productionOrderSchema = z.object({
  productId: idSchema,
  quantity: z.coerce.number().int('Use números inteiros').min(1, 'Mínimo 1 unidade'),
  salesOrderId: z.string().nullable().optional(),
  dueDate: optDate,
  priority: z.enum(PRIORITIES).default('NORMAL'),
  responsibleId: z.string().nullable().optional(),
  notes: optText(1000),
  customHeightCm: optNumber,
  customWidthCm: optNumber,
});
export type ProductionOrderInput = z.infer<typeof productionOrderSchema>;

export const productionMoveSchema = z.object({
  status: z.enum(PRODUCTION_STATUS),
  /** Permite iniciar mesmo com falta de matéria-prima (saldo fica negativo e é registrado). */
  force: z.boolean().optional(),
});

export const productionStepSchema = z.object({ done: z.boolean() });

export const productionLossSchema = z.object({
  materialId: idSchema,
  quantity: positive('Quantidade'),
  reason: reqText('Motivo', 200),
  deductStock: z.boolean().default(true),
});

export const fgAdjustSchema = z.object({
  productId: idSchema,
  type: z.enum(['AJUSTE', 'DEVOLUCAO', 'AVARIA']),
  quantity: z.coerce.number({ invalid_type_error: 'Informe a quantidade' }).int('Use números inteiros'),
  reason: reqText('Motivo', 300),
});

export const fgSettingsSchema = z.object({
  minQuantity: z.coerce.number().int().min(0),
  location: optText(80),
});
