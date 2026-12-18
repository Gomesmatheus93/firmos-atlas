import type { ColumnDef } from '@tanstack/react-table';
import { History } from 'lucide-react';
import { formatDateTime } from '@atlas/shared';
import { useList, useListState } from '@/hooks/use-list';
import { DataTable } from '@/components/data/data-table';
import { Badge } from '@/components/ui/badge';

interface AuditRow {
  id: string;
  action: string;
  entity: string;
  summary: string;
  userName: string | null;
  createdAt: string;
}

const ACTIONS: Record<string, { label: string; tone: 'success' | 'info' | 'danger' | 'warning' | 'neutral' | 'violet' }> = {
  create: { label: 'Criação', tone: 'success' },
  update: { label: 'Alteração', tone: 'info' },
  delete: { label: 'Exclusão', tone: 'danger' },
  status: { label: 'Status', tone: 'violet' },
  login: { label: 'Acesso', tone: 'neutral' },
};

const ENTITIES: Record<string, string> = {
  Tenant: 'Empresa',
  User: 'Usuário',
  Supplier: 'Fornecedor',
  Material: 'Material',
  Purchase: 'Compra',
  RawMaterialStock: 'Estoque MP',
  Product: 'Produto',
  ProductionOrder: 'Ordem de produção',
  FinishedGoodStock: 'Estoque acabados',
  Customer: 'Cliente',
  SalesOrder: 'Pedido',
  Delivery: 'Entrega',
  Installation: 'Instalação',
  Employee: 'Funcionário',
  FinancialTitle: 'Título financeiro',
  Payment: 'Baixa',
  FinancialAccount: 'Conta/caixa',
  FinancialCategory: 'Categoria',
};

export function AuditSettings() {
  const state = useListState({ pageSize: 50 });
  const { data, isLoading } = useList<AuditRow>('audit', '/audit', state);
  const columns: ColumnDef<AuditRow, unknown>[] = [
    { accessorKey: 'createdAt', header: 'Data', enableSorting: false, size: 150, cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.original.createdAt)}</span> },
    { accessorKey: 'userName', header: 'Usuário', enableSorting: false, cell: ({ row }) => row.original.userName ?? 'Sistema' },
    {
      accessorKey: 'action',
      header: 'Ação',
      enableSorting: false,
      cell: ({ row }) => {
        const a = ACTIONS[row.original.action] ?? { label: row.original.action, tone: 'neutral' as const };
        return <Badge tone={a.tone}>{a.label}</Badge>;
      },
    },
    { accessorKey: 'entity', header: 'Registro', enableSorting: false, cell: ({ row }) => ENTITIES[row.original.entity] ?? row.original.entity },
    { accessorKey: 'summary', header: 'Descrição', enableSorting: false },
  ];
  return (
    <DataTable
      columns={columns}
      data={data?.data}
      total={data?.total}
      loading={isLoading}
      state={state}
      searchPlaceholder="Buscar na auditoria"
      filters={[{ key: 'entity', label: 'Registro', options: Object.entries(ENTITIES).map(([value, label]) => ({ value, label })) }]}
      empty={{ icon: History, title: 'Sem registros de auditoria' }}
    />
  );
}
