import { z } from 'zod';
import { dateStr, idSchema, money, optDate, optDocument, optEmail, optNumber, optText, positive, reqText } from './common';

export const addressSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1, 'Identifique o endereço (ex.: Obra, Residência)').max(40),
  street: reqText('Logradouro', 120),
  number: optText(20),
  complement: optText(60),
  district: optText(60),
  city: reqText('Cidade', 80),
  state: optText(2),
  zip: optText(10),
  isDefault: z.boolean().default(false),
});
export type AddressInput = z.infer<typeof addressSchema>;

export const customerSchema = z.object({
  type: z.enum(['PF', 'PJ']),
  name: reqText('Nome', 120),
  tradeName: optText(120),
  document: optDocument,
  phone: optText(20),
  whatsapp: optText(20),
  email: optEmail,
  notes: optText(1000),
  addresses: z.array(addressSchema).default([]),
});
export type CustomerInput = z.infer<typeof customerSchema>;

export const orderItemSchema = z.object({
  productId: idSchema,
  description: optText(200),
  quantity: positive('Quantidade'),
  unitPrice: money,
  customHeightCm: optNumber,
  customWidthCm: optNumber,
});

export const salesOrderSchema = z.object({
  customerId: idSchema,
  sellerId: z.string().nullable().optional(),
  issueDate: dateStr,
  validUntil: optDate,
  discountType: z.enum(['VALOR', 'PERCENT']).default('VALOR'),
  discountValue: money.default(0),
  freight: money.default(0),
  hasDelivery: z.boolean().default(false),
  deliveryAddressId: z.string().nullable().optional(),
  hasInstallation: z.boolean().default(false),
  installationValue: money.default(0),
  paymentMethod: optText(40),
  installments: z.coerce.number().int().min(1).max(36).default(1),
  firstDueDays: z.coerce.number().int().min(0).max(365).default(0),
  intervalDays: z.coerce.number().int().min(0).max(120).default(30),
  notes: optText(2000),
  items: z.array(orderItemSchema).min(1, 'Adicione pelo menos um item'),
});
export type SalesOrderInput = z.infer<typeof salesOrderSchema>;

export const orderApproveSchema = z.object({
  /** Datas sugeridas para criação automática dos serviços (opcional). */
  deliveryDate: optDate,
  installationDate: optDate,
});
