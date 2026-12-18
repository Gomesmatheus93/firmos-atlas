import { z } from 'zod';
import { DELIVERY_STATUS, EMPLOYEE_ROLES, INSTALLATION_STATUS } from '../status';
import { idSchema, optText, reqText } from './common';

export const employeeSchema = z.object({
  name: reqText('Nome', 120),
  role: z.enum(EMPLOYEE_ROLES),
  phone: optText(20),
  active: z.boolean().default(true),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const deliverySchema = z.object({
  salesOrderId: idSchema,
  address: reqText('Endereço', 300),
  scheduledAt: z.string().nullable().optional(),
  driverId: z.string().nullable().optional(),
  vehicle: optText(60),
  notes: optText(1000),
});
export type DeliveryInput = z.infer<typeof deliverySchema>;

export const deliveryStatusSchema = z
  .object({
    status: z.enum(DELIVERY_STATUS),
    scheduledAt: z.string().nullable().optional(),
    receivedBy: optText(120),
    proofPhotoUrl: z.string().nullable().optional(),
    notes: optText(1000),
  })
  .refine((v) => v.status !== 'ENTREGUE' || (v.receivedBy && v.receivedBy.length > 1), {
    message: 'Informe quem recebeu',
    path: ['receivedBy'],
  });

const checklistItem = z.object({ label: z.string().min(1), done: z.boolean() });

export const installationSchema = z.object({
  salesOrderId: idSchema,
  address: reqText('Endereço da obra', 300),
  scheduledAt: z.string().nullable().optional(),
  durationHours: z.coerce.number().min(0.5).max(72).default(4),
  installerIds: z.array(z.string()).default([]),
  notes: optText(1000),
  checklist: z.array(checklistItem).optional(),
  /** Ignora o aviso de conflito de agenda. */
  ignoreConflicts: z.boolean().optional(),
});
export type InstallationInput = z.infer<typeof installationSchema>;

export const installationUpdateSchema = z.object({
  status: z.enum(INSTALLATION_STATUS).optional(),
  checklist: z.array(checklistItem).optional(),
  photosBefore: z.array(z.string()).optional(),
  photosAfter: z.array(z.string()).optional(),
  customerAccepted: z.boolean().optional(),
  acceptedByName: optText(120),
  notes: optText(1000),
});
