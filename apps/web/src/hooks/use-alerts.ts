import { useQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export interface AlertItem {
  id: string;
  type: 'estoque_mp' | 'estoque_acabados' | 'financeiro' | 'entregas' | 'instalacoes' | 'producao';
  severity: 'warning' | 'danger' | 'info';
  title: string;
  description: string;
  href: string;
}
export interface AlertsResponse {
  counts: Record<string, number>;
  items: AlertItem[];
}

export function useAlerts() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ['alerts'],
    queryFn: () => get<AlertsResponse>('/alerts'),
    enabled: status === 'authenticated',
    refetchInterval: 60_000,
    staleTime: 20_000,
  });
}
