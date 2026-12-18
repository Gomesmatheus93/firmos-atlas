import type { DeliveryStatus, OrderStatus } from '@atlas/shared';

export interface DeliveryRow {
  id: string;
  number: number;
  status: DeliveryStatus;
  address: string;
  scheduledAt: string | null;
  deliveredAt: string | null;
  receivedBy: string | null;
  proofPhotoUrl: string | null;
  vehicle: string | null;
  notes: string | null;
  driver: { id: string; name: string; phone?: string | null } | null;
  salesOrder: {
    id: string;
    number: number;
    status: OrderStatus;
    hasInstallation: boolean;
    customer: { id: string; name: string; phone: string | null; whatsapp: string | null };
    items: { id: string; description: string; quantity: number }[];
  };
}
