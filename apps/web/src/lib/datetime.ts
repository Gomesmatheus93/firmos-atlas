import { format } from 'date-fns';

/** Separa um ISO em data (aaaa-mm-dd) e hora (HH:mm) no fuso local, para inputs. */
export function splitDateTime(iso: string | null | undefined): { date: string; time: string } {
  if (!iso) return { date: '', time: '08:00' };
  const d = new Date(iso);
  return { date: format(d, 'yyyy-MM-dd'), time: format(d, 'HH:mm') };
}

/** Junta data e hora locais em ISO (com fuso), ou null. */
export function joinDateTime(date: string, time: string): string | null {
  if (!date) return null;
  return new Date(`${date}T${time || '08:00'}:00`).toISOString();
}

export const mapsLink = (address: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
