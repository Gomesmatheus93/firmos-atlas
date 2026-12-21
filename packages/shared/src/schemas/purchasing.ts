import { z } from 'zod';
import { dateStr, idSchema, money, optDocument, optEmail, optNumber, optText, positive, reqText } from './common';

export const supplierSchema = z.object({
  name: reqText('Nome', 120),
  document: optDocument,
  contactName: optText(80),
  phone: optText(20),
  email: optEmail,
  city: optText(80),
  state: optText(2),
  notes: optText(1000),
});
export type SupplierInput = z.infer<typeof supplierSchema>;

export const materialSchema = z.object({
  name: reqText('Nome', 80),
  kind: z.string().min(1, 'Selecione o tipo'),
  unit: z.string().min(1, 'Selecione a unidade'),
  scientificName: optText(120),
  density: optNumber,
  notes: optText(500),
  active: z.boolean().default(true),
});
export type MaterialInput = z.infer<typeof materialSchema>;

export const purchaseItemBaseSchema = z.object({
  /** matéria-prima (estoque de MP) … */
  materialId: z.string().min(1).nullable().optional(),
  /** … ou mercadoria para revenda (estoque de produtos). Exatamente um dos dois. */
  productId: z.string().min(1).nullable().optional(),
  form: z.string().nullable().optional(),
  thicknessCm: optNumber,
  widthCm: optNumber,
  lengthM: optNumber,
  quantity: positive('Quantidade'),
  volume: positive('Volume/quantidade'),
  unitPrice: money,
});
export const purchaseItemSchema = purchaseItemBaseSchema.refine((i) => !!i.materialId !== !!i.productId, {
  message: 'Escolha o material ou a mercadoria do item',
  path: ['materialId'],
});

export const purchaseSchema = z.object({
  supplierId: idSchema,
  date: dateStr,
  invoiceNumber: optText(40),
  freight: money.default(0),
  paymentMethod: optText(40),
  installments: z.coerce.number().int().min(1, 'Mínimo 1 parcela').max(36, 'Máximo 36 parcelas').default(1),
  firstDueDate: dateStr,
  intervalDays: z.coerce.number().int().min(0).max(120).default(30),
  notes: optText(1000),
  items: z.array(purchaseItemSchema).min(1, 'Adicione pelo menos um item'),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;

export const purchaseReceiveSchema = z.object({ receivedAt: dateStr.optional() });

export const rawAdjustSchema = z
  .object({
    stockId: z.string().optional().nullable(),
    materialId: z.string().optional().nullable(),
    form: z.string().optional().nullable(),
    thicknessCm: optNumber,
    widthCm: optNumber,
    lengthM: optNumber,
    type: z.enum(['AJUSTE', 'INVENTARIO', 'PERDA']),
    /** AJUSTE: variação (+/-); INVENTARIO: saldo contado; PERDA: quantidade perdida (positiva). */
    quantity: z.coerce.number({ invalid_type_error: 'Informe a quantidade' }),
    unitCost: optNumber,
    reason: reqText('Motivo', 300),
  })
  .refine((v) => v.stockId || v.materialId, { message: 'Selecione o material', path: ['materialId'] });
export type RawAdjustInput = z.infer<typeof rawAdjustSchema>;

export const rawStockSettingsSchema = z.object({
  minQuantity: z.coerce.number().min(0, 'Não pode ser negativo'),
  location: optText(80),
});
