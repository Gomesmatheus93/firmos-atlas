import type { InstallationStatus, OrderStatus } from '@atlas/shared';

export interface InstallationRow {
  id: string;
  number: number;
  status: InstallationStatus;
  address: string;
  scheduledAt: string | null;
  durationHours: number;
  checklist: { label: string; done: boolean }[];
  photosBefore: string[];
  photosAfter: string[];
  customerAccepted: boolean;
  acceptedByName: string | null;
  acceptedAt: string | null;
  completedAt: string | null;
  notes: string | null;
  installers: { id: string; name: string; role: string }[];
  salesOrder: {
    id: string;
    number: number;
    status: OrderStatus;
    hasDelivery: boolean;
    customer: { id: string; name: string; phone: string | null; whatsapp: string | null };
    items: { id: string; description: string; quantity: number }[];
  };
}

export interface Conflict { id: string; number: number; scheduledAt: string; durationHours: number; installers: string[]; customer: string }
