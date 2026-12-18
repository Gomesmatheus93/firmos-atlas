import type { ColumnDef } from '@tanstack/react-table';
import { Banknote, Eye, HandCoins, Pencil, Plus, ReceiptText } from 'lucide-react';
import { TITLE_STATUS_META, formatCurrency, formatDate } from '@atlas/shared';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { useList, useListState } from '@/hooks/use-list';
import { useOptions } from '@/hooks/use-options';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { useCategories } from './categories';
import { displayStatus, type Kind, type TitleRow } from './types';

export function TitlesTab({ kind, initialStatus, onOpen, onPay, onEdit, onNew }: { kind: Kind; initialStatus?: string; onOpen: (id: string) => void; onPay: (t: TitleRow) => void; onEdit: (t: TitleRow) => void; onNew: () => void }) {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('financeiro', 'write');
  const state = useListState({ sort: 'dueDate', dir: 'asc', filters: { kind, status: initialStatus ?? 'EM_ABERTO' } });
  const { data, isLoading } = useList<TitleRow>('titles', '/titles', state);
  const sums = (data as { sums?: { amount: number; paid: number; open: number } } | undefined)?.sums;
  const cats = useCategories();
  const parties = useOptions<{ id: string; name: string }>(kind === 'RECEBER' ? '/customers/options' : '/suppliers/options');
  const rec = kind === 'RECEBER';

  const columns: ColumnDef<TitleRow, unknown>[] = [
    { accessorKey: 'dueDate', header: 'Vencimento', size: 110, cell: ({ row }) => <span className={row.original.overdue ? 'font-medium text-destructive' : ''}>{formatDate(row.original.dueDate)}</span> },
    {
      accessorKey: 'description',
      header: 'Descrição',
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="min-w-0 max-w-[400px]">
            <p className="truncate font-medium">{r.description}</p>
            <p className="truncate text-xs text-muted-foreground">
              {r.customer?.name ?? r.supplier?.name ?? r.category?.name ?? '—'}
              {r.installmentsTotal > 1 && ` · parcela ${r.installment}/${r.installmentsTotal}`}
              {r.salesOrder && ` · pedido ${docNumber(t, 'order', r.salesOrder.number)}`}
              {r.purchase && ` · compra ${docNumber(t, 'purchase', r.purchase.number)}`}
            </p>
          </div>
        );
      },
    },
    { id: 'category', header: 'Categoria', enableSorting: false, cell: ({ row }) => row.original.category?.name ?? '—' },
    { accessorKey: 'amount', header: 'Valor', meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.amount) },
    { id: 'open', header: 'Saldo', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => { const o = row.original.amount - row.original.paidAmount; return o > 0.004 && row.original.status !== 'CANCELADO' ? <span className="font-medium">{formatCurrency(o)}</span> : '—'; } },
    { accessorKey: 'status', header: 'Status', enableSorting: false, cell: ({ row }) => <StatusBadge value={displayStatus(row.original)} meta={TITLE_STATUS_META} /> },
    {
      id: 'actions',
      header: '',
      size: 120,
      cell: ({ row }) => {
        const r = row.original;
        const open = r.status === 'ABERTO' || r.status === 'PARCIAL';
        return (
          <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            {canWrite && open && <Button size="sm" variant="outline" onClick={() => onPay(r)}><Banknote /> {rec ? 'Receber' : 'Pagar'}</Button>}
            <RowActions actions={[{ label: 'Detalhes', icon: Eye, onSelect: () => onOpen(r.id) }, { label: 'Editar', icon: Pencil, hidden: !canWrite || !open, onSelect: () => onEdit(r) }]} />
          </div>
        );
      },
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={data?.data}
      total={data?.total}
      loading={isLoading}
      state={state}
      searchPlaceholder={`Buscar descrição, ${rec ? 'cliente' : 'fornecedor'}, documento ou nº do ${rec ? 'pedido' : 'compra'}`}
      filters={[
        { key: 'status', label: 'Situação', allLabel: 'todas', options: [{ value: 'EM_ABERTO', label: 'Em aberto' }, { value: 'VENCIDO', label: 'Vencidas' }, { value: 'A_VENCER', label: 'A vencer' }, { value: 'PARCIAL', label: 'Parciais' }, { value: 'PAGO', label: rec ? 'Recebidas' : 'Pagas' }, { value: 'CANCELADO', label: 'Canceladas' }] },
        { key: rec ? 'customerId' : 'supplierId', label: rec ? 'Cliente' : 'Fornecedor', options: (parties.data ?? []).map((p) => ({ value: p.id, label: p.name })) },
        { key: 'categoryId', label: 'Categoria', options: (cats.data ?? []).filter((c) => c.type === (rec ? 'RECEITA' : 'DESPESA')).map((c) => ({ value: c.id, label: c.name })) },
      ]}
      dateRange
      onRowClick={(r) => onOpen(r.id)}
      footer={sums && <span>Total {formatCurrency(sums.amount)} · em aberto <strong className="text-foreground tabular-nums">{formatCurrency(sums.open)}</strong></span>}
      toolbar={canWrite && <Button onClick={onNew}><Plus /> Novo lançamento</Button>}
      empty={{ icon: rec ? HandCoins : ReceiptText, title: rec ? 'Nada a receber neste filtro' : 'Nada a pagar neste filtro', description: rec ? 'Recebíveis são gerados pela aprovação de pedidos ou por lançamentos avulsos.' : 'Contas a pagar vêm do recebimento de compras ou de lançamentos avulsos.' }}
    />
  );
}
