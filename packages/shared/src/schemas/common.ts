import { z } from 'zod';
import { isValidDocument } from '../documents';

export const idSchema = z.string().min(1, 'Selecione uma opção');
export const optId = z.string().min(1).nullable().optional();
export const optText = (max = 500) => z.string().trim().max(max, `Máximo de ${max} caracteres`).nullable().optional();
export const reqText = (label: string, max = 200) =>
  z.string({ required_error: `${label} é obrigatório` }).trim().min(1, `${label} é obrigatório`).max(max, `Máximo de ${max} caracteres`);
export const money = z.coerce.number({ invalid_type_error: 'Informe um valor' }).min(0, 'Não pode ser negativo').max(999_999_999, 'Valor muito alto');
export const positive = (label = 'Quantidade') =>
  z.coerce.number({ invalid_type_error: `Informe ${label.toLowerCase()}` }).positive(`${label} deve ser maior que zero`);
export const optNumber = z.coerce.number().min(0, 'Não pode ser negativo').nullable().optional();
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Data inválida');
export const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Data inválida').nullable().optional().or(z.literal(''));
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida (use #RRGGBB)');
export const optDocument = z
  .string()
  .trim()
  .nullable()
  .optional()
  .refine((v) => !v || isValidDocument(v), 'CPF/CNPJ inválido');
export const optEmail = z.string().trim().email('E-mail inválido').nullable().optional().or(z.literal(''));

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(20),
  q: z.string().trim().optional(),
  sort: z.string().optional(),
  dir: z.enum(['asc', 'desc']).optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}
