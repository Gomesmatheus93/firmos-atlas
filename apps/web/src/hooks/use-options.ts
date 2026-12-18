import { useQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';

/** Listas para selects (carregadas uma vez e cacheadas). */
export function useOptions<T = { id: string; name: string }>(path: string, key = path, enabled = true) {
  return useQuery({ queryKey: ['options', key], queryFn: () => get<T[]>(path), staleTime: 60_000, enabled });
}
