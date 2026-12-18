import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Undo2, Wallet } from 'lucide-react';
import { formatCurrency, formatDate } from '@atlas/shared';
import { del, get } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { DataTable } from '@/components/data/data-table';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { FINANCE_INVALIDATE } from './pay-dialog';
import type { Account } from './types';

interface Row { id: string; date: string; total: number; amount: number; interest: number; fine: number; discount: number; method: string | null; userName: string | null; account: { name: string }; title: { id: string; kind: 'RECEBER' | 'PAGAR'; description: string; category: { name: string } | null } }

export function StatementTab({ onOpen }: { onOpen: (id: string) => void }) {
  const { can } = useAuth();
  const confirm = useConfirm();
  const state = useListState();
  const { data, isLoading } = useList<Row>('finance', '/finance/statement', state);
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: () => get<Account[]>('/finance/accounts') });
  const reverse = useApiMutation((id: string) => del(`/payments/${id}`), { success: 'Pagamento estornado.', invalidate: FINANCE_INVALIDATE });
  const columns: ColumnDef<Row, unknown>[] = [
    { accessorKey: 'date', header: 'Data', enableSorting: false, size: 100, cell: ({ row }) => formatDate(row.original.date) },
    { id: 'desc', header: 'Descrição', enableSorting: false, cell: ({ row }) => <div className="max-w-[420px]"><p className="truncate font-medium">{row.original.title.description}</p><p className="truncate text-xs text-muted-foreground">{row.original.title.category?.name ?? 'Sem categoria'}{row.original.method && ` · ${row.original.method}`}{row.original.userName && ` · ${row.original.userName}`}</p></div> },
    { id: 'account', header: 'Conta', enableSorting: false, cell: ({ row }) => row.original.account.name },
    { id: 'value', header: 'Valor', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => { const r = row.original; const inflow = r.title.kind === 'RECEBER'; return <span className={`font-medium ${inflow ? 'text-success' : ''}`}>{inflow ? '+' : '−'} {formatCurrency(r.total)}</span>; } },
    { id: 'actions', header: '', size: 48, cell: ({ row }) => can('financeiro', 'write') && <Button size="icon-sm" variant="ghost" aria-label="Estornar" onClick={async (e) => { e.stopPropagation(); if (await confirm({ title: 'Estornar este pagamento?', description: `${formatCurrency(row.original.total)} de "${row.original.title.description}" volta a ficar em aberto.`, confirmText: 'Estornar' })) reverse.mutate(row.original.id); }}><Undo2 /></Button> },
  ];
  return (
    <DataTable
      columns={columns}
      data={data?.data}
      total={data?.total}
      loading={isLoading}
      state={state}
      searchPlaceholder="Buscar no extrato"
      filters={[
        { key: 'accountId', label: 'Conta', allLabel: 'todas', options: (accounts.data ?? []).map((a) => ({ value: a.id, label: a.name })) },
        { key: 'kind', label: 'Tipo', options: [{ value: 'RECEBER', label: 'Entradas' }, { value: 'PAGAR', label: 'Saídas' }] },
      ]}
      dateRange
      onRowClick={(r) => onOpen(r.title.id)}
      empty={{ icon: Wallet, title: 'Sem movimentações', description: 'Recebimentos e pagamentos registrados aparecem aqui.' }}
    />
  );
}
