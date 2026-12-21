import { z } from 'zod';
import { idSchema, money, optNumber, optText, positive, reqText } from './common';

export const bomItemSchema = z.object({
  materialId: idSchema,
  quantity: positive('Consumo'),
  notes: optText(120),
});

export const productSchema = z.object({
  sku: reqText('Código/SKU', 30),
  name: reqText('Nome', 120),
  category: z.string().min(1, 'Selecione a categoria'),
  model: optText(60),
  heightCm: optNumber,
  widthCm: optNumber,
  thicknessCm: optNumber,
  mainMaterialId: z.string().nullable().optional(),
  finish: optText(40),
  photoUrl: z.string().nullable().optional(),
  salePrice: money,
  laborCost: money.default(0),
  isCustom: z.boolean().default(false),
  isService: z.boolean().default(false),
  description: optText(1000),
  active: z.boolean().default(true),
  minStock: z.coerce.number().int().min(0).default(0),
  location: optText(80),
  bom: z.array(bomItemSchema).default([]),
});
export type ProductInput = z.infer<typeof productSchema>;
