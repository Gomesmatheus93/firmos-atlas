import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, CheckCircle2, Eye, PackageCheck, Pencil, Plus, Printer, ReceiptText, Trash2 } from 'lucide-react';
import { ORDER_STATUS, ORDER_STATUS_META, formatCurrency, formatDate, isoDate, type OrderStatus } from '@atlas/shared';
import { get } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { useList, useListState } from '@/hooks/use-list';
import { useOptions } from '@/hooks/use-options';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { OrderSheet, type OrderEditable } from './order-form';
import { ApproveDialog, useOrderActions } from './shared';

export interface OrderRow {
  id: string;
  number: number;
  issueDate: string;
  validUntil: string | null;
  status: OrderStatus;
  total: number;
  sellerName: string | null;
  hasDelivery: boolean;
  hasInstallation: boolean;
  customer: { id: string; name: string };
  items: { id: string; description: string; quantity: number }[];
}

export function OrdersTab({ quotes }: { quotes: boolean }) {
  const t = useTenant();
  const navigate = useNavigate();
  const { can } = useAuth();
  const canWrite = can('vendas', 'write');
  const [params, setParams] = useSearchParams();
  const state = useListState({ sort: 'number', dir: 'desc', filters: quotes ? { status: 'ORCAMENTO' } : { status: 'PEDIDOS' } });
  const { data, isLoading } = useList<OrderRow>('sales-orders', '/sales-orders', state);
  const sellers = useOptions<{ id: string; name: string }>('/users/options');
  const [form, setForm] = useState<{ open: boolean; initial?: OrderEditable | null; customerId?: string | null }>({ open: false });
  const actions = useOrderActions();

  useEffect(() => {
    if (params.get('novo') === 'pedido' && canWrite) {
      setForm({ open: true, customerId: params.get('cliente') });
      params.delete('novo');
      params.delete('cliente');
      params.set('aba', 'orcamentos');
      setParams(params, { replace: true });
    }
  }, [params, setParams, canWrite]);

  const edit = async (id: string) => setForm({ open: true, initial: await get<OrderEditable>(`/sales-orders/${id}`) });
  const label = (r: OrderRow) => `${r.status === 'ORCAMENTO' ? 'orçamento' : 'pedido'} ${docNumber(t, 'order', r.number)}`;

  const columns: ColumnDef<OrderRow, unknown>[] = [
    { accessorKey: 'number', header: 'Nº', size: 100, cell: ({ row }) => <span className="font-mono text-xs font-medium">{docNumber(t, 'order', row.original.number)}</span> },
    { accessorKey: 'issueDate', header: 'Data', size: 100, cell: ({ row }) => formatDate(row.original.issueDate) },
    {
      id: 'customer',
      header: 'Cliente',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[380px]">
          <p className="truncate font-medium">{row.original.customer.name}</p>
          <p className="truncate text-xs text-muted-foreground">{row.original.items.map((i) => `${i.quantity}× ${i.description}`).join(', ')}</p>
        </div>
      ),
    },
    { id: 'seller', header: 'Vendedor', enableSorting: false, cell: ({ row }) => row.original.sellerName ?? '—' },
    ...(quotes
      ? [{ accessorKey: 'validUntil', header: 'Validade', enableSorting: false, cell: ({ row }: { row: { original: OrderRow } }) => {
          const v = row.original.validUntil;
          const expired = v && v.slice(0, 10) < isoDate();
          return <span className={expired ? 'text-destructive' : ''}>{formatDate(v)}{expired && ' (vencido)'}</span>;
        } } as ColumnDef<OrderRow, unknown>]
      : []),
    { accessorKey: 'total', header: 'Total', meta: { align: 'right' }, cell: ({ row }) => <span className="font-medium tabular-nums">{formatCurrency(row.original.total)}</span> },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge value={row.original.status} meta={ORDER_STATUS_META} /> },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <RowActions
            actions={[
              { label: 'Abrir', icon: Eye, onSelect: () => navigate(`/vendas/pedidos/${r.id}`) },
              { label: 'Imprimir / PDF', icon: Printer, onSelect: () => window.open(`/imprimir/pedido/${r.id}`, '_blank') },
              { label: 'Editar', icon: Pencil, hidden: !canWrite || r.status !== 'ORCAMENTO', onSelect: () => edit(r.id) },
              { label: 'Aprovar', icon: CheckCircle2, hidden: !canWrite || r.status !== 'ORCAMENTO', onSelect: () => actions.approve({ id: r.id, number: docNumber(t, 'order', r.number), hasDelivery: r.hasDelivery, hasInstallation: r.hasInstallation }) },
              { label: 'Registrar retirada', icon: PackageCheck, hidden: !canWrite || r.status !== 'PRONTO' || r.hasDelivery, onSelect: () => actions.pickup(r.id, label(r)) },
              { label: 'Cancelar', icon: Ban, destructive: true, hidden: !canWrite || ['CANCELADO', 'CONCLUIDO', 'ENTREGUE'].includes(r.status), onSelect: () => actions.cancel(r.id, label(r)) },
              { label: 'Excluir', icon: Trash2, destructive: true, hidden: !canWrite || !['ORCAMENTO', 'CANCELADO'].includes(r.status), onSelect: () => actions.remove(r.id, label(r)) },
            ]}
          />
        );
      },
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={data?.data}
        total={data?.total}
        loading={isLoading}
        state={state}
        searchPlaceholder="Buscar por nº, cliente ou produto"
        filters={[
          ...(quotes
            ? [{ key: 'expired', label: 'Validade', allLabel: 'Todos', options: [{ value: '1', label: 'Vencidos' }] }]
            : [{ key: 'status', label: 'Status', allLabel: 'Todos os pedidos', allValue: 'PEDIDOS', options: [{ value: 'ABERTOS', label: 'Em andamento' }, ...ORDER_STATUS.filter((s) => s !== 'ORCAMENTO').map((s) => ({ value: s, label: ORDER_STATUS_META[s].label }))] }]),
          { key: 'sellerId', label: 'Vendedor', options: (sellers.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
        ]}
        dateRange
        onRowClick={(r) => navigate(`/vendas/pedidos/${r.id}`)}
        footer={data && data.total > 0 && <span>Total filtrado: <strong className="text-foreground tabular-nums">{formatCurrency((data as { sumTotal?: number }).sumTotal ?? 0)}</strong></span>}
        toolbar={canWrite && <Button onClick={() => setForm({ open: true })}><Plus /> Novo orçamento</Button>}
        empty={{
          icon: ReceiptText,
          title: quotes ? 'Nenhum orçamento' : 'Nenhum pedido',
          description: quotes ? 'Crie um orçamento com produtos do catálogo; ao aprovar, ele vira pedido.' : 'Pedidos aparecem aqui quando um orçamento é aprovado.',
          action: canWrite && <Button onClick={() => setForm({ open: true })}><Plus /> Novo orçamento</Button>,
        }}
      />
      <OrderSheet open={form.open} initial={form.initial} customerId={form.customerId} onClose={() => setForm({ open: false })} />
      <ApproveDialog order={actions.approving} onClose={actions.closeApprove} />
    </>
  );
}
