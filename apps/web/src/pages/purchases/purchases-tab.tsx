import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, CheckCircle2, Eye, Pencil, Plus, ShoppingBasket, Trash2 } from 'lucide-react';
import {
  PURCHASE_STATUS,
  PURCHASE_STATUS_META,
  TITLE_STATUS_META,
  formatCurrency,
  formatDate,
  formatQty,
  formatDocument,
  type PurchaseStatus,
  type TitleStatus,
} from '@atlas/shared';
import { del, get, post } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { formatDims } from '@/lib/format-extra';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useOptions } from '@/hooks/use-options';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { useConfirm } from '@/components/ui/confirm';
import { PurchaseSheet } from './purchase-form';
import { SupplierSheet } from './suppliers';

interface PurchaseRow {
  id: string;
  number: number;
  date: string;
  invoiceNumber: string | null;
  total: number;
  status: PurchaseStatus;
  supplier: { id: string; name: string };
  items: { volume: number; material: { name: string; unit: string } | null; product: { name: string } | null }[];
}

export function PurchasesTab() {
  const t = useTenant();
  const anyDims = t.vertical.materialKinds.some((k) => k.usesDimensions) && t.modules.estoque_mp;
  const { can } = useAuth();
  const canWrite = can('compras', 'write');
  const [params, setParams] = useSearchParams();
  const state = useListState({ sort: 'date', dir: 'desc' });
  const { data, isLoading } = useList<PurchaseRow>('purchases', '/purchases', state);
  const suppliers = useOptions('/suppliers/options');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [newSupplier, setNewSupplier] = useState(false);
  const actions = usePurchaseActions();

  useEffect(() => {
    if (params.get('novo') === 'compra' && canWrite) {
      setEditId(null);
      setFormOpen(true);
      params.delete('novo');
      setParams(params, { replace: true });
    }
  }, [params, setParams, canWrite]);

  const columns: ColumnDef<PurchaseRow, unknown>[] = [
    { accessorKey: 'number', header: 'Nº', size: 110, cell: ({ row }) => <span className="font-mono text-xs font-medium">{docNumber(t, 'purchase', row.original.number)}</span> },
    { accessorKey: 'date', header: 'Data', size: 100, cell: ({ row }) => formatDate(row.original.date) },
    {
      id: 'supplier',
      header: 'Fornecedor',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[420px]">
          <p className="truncate font-medium">{row.original.supplier.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[...new Set(row.original.items.map((i) => i.material?.name ?? i.product?.name ?? ''))].join(', ')}
            {row.original.invoiceNumber && ` · NF ${row.original.invoiceNumber}`}
          </p>
        </div>
      ),
    },
    ...(anyDims ? [{
      id: 'volume',
      header: 'Volume',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const v = row.original.items.filter((i) => i.material?.unit === 'm3').reduce((s, i) => s + i.volume, 0);
        return v > 0 ? formatQty(v, 'm3') : '—';
      },
    } as ColumnDef<PurchaseRow, unknown>] : []),
    { accessorKey: 'total', header: 'Total', meta: { align: 'right' }, cell: ({ row }) => <span className="font-medium">{formatCurrency(row.original.total)}</span> },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge value={row.original.status} meta={PURCHASE_STATUS_META} /> },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) => {
        const p = row.original;
        return (
          <RowActions
            actions={[
              { label: 'Ver detalhes', icon: Eye, onSelect: () => setViewId(p.id) },
              { label: 'Marcar como recebido', icon: CheckCircle2, hidden: !canWrite || p.status !== 'PEDIDO', onSelect: () => actions.receive(p) },
              { label: 'Editar', icon: Pencil, hidden: !canWrite || p.status !== 'PEDIDO', onSelect: () => (setEditId(p.id), setFormOpen(true)) },
              { label: 'Cancelar compra', icon: Ban, hidden: !canWrite || p.status === 'CANCELADO', destructive: true, separatorBefore: true, onSelect: () => actions.cancel(p) },
              { label: 'Excluir', icon: Trash2, hidden: !canWrite || p.status === 'RECEBIDO', destructive: true, onSelect: () => actions.remove(p) },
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
        searchPlaceholder="Buscar por fornecedor, nº ou nota fiscal"
        filters={[
          { key: 'status', label: 'Status', options: PURCHASE_STATUS.map((s) => ({ value: s, label: PURCHASE_STATUS_META[s].label })) },
          { key: 'supplierId', label: 'Fornecedor', options: (suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
        ]}
        onRowClick={(r) => setViewId(r.id)}
        toolbar={canWrite && <Button onClick={() => (setEditId(null), setFormOpen(true))}><Plus /> Nova compra</Button>}
        empty={{ icon: ShoppingBasket, title: 'Nenhuma compra registrada', description: 'Registre suas compras. Ao receber, o estoque e as contas a pagar são gerados automaticamente.', action: canWrite && <Button onClick={() => setFormOpen(true)}><Plus /> Registrar compra</Button> }}
      />
      <PurchaseSheet open={formOpen} id={editId} onClose={() => setFormOpen(false)} onNewSupplier={() => setNewSupplier(true)} />
      <SupplierSheet value={newSupplier ? 'new' : null} onClose={() => setNewSupplier(false)} />
      <PurchaseDetailSheet id={viewId} onClose={() => setViewId(null)} onEdit={(id) => (setViewId(null), setEditId(id), setFormOpen(true))} />
    </>
  );
}

function usePurchaseActions() {
  const t = useTenant();
  const confirm = useConfirm();
  const inv = ['purchases', 'purchase', 'raw-stock', 'materials', 'options'];
  const receive = useApiMutation((id: string) => post(`/purchases/${id}/receive`), { success: 'Compra recebida: estoque atualizado e contas a pagar geradas.', invalidate: inv });
  const cancel = useApiMutation((id: string) => post(`/purchases/${id}/cancel`), { success: 'Compra cancelada.', invalidate: inv });
  const remove = useApiMutation((id: string) => del(`/purchases/${id}`), { success: 'Compra excluída.', invalidate: inv });
  return {
    pending: receive.isPending || cancel.isPending,
    receive: async (p: { id: string; number: number }) => {
      if (await confirm({ title: `Receber a compra ${docNumber(t, 'purchase', p.number)}?`, description: 'Os itens entram no estoque (com custo médio atualizado e frete rateado) e as parcelas viram contas a pagar.', confirmText: 'Confirmar recebimento' }))
        receive.mutate(p.id);
    },
    cancel: async (p: { id: string; number: number; status: PurchaseStatus }) => {
      if (
        await confirm({
          title: `Cancelar a compra ${docNumber(t, 'purchase', p.number)}?`,
          description: p.status === 'RECEBIDO' ? 'A entrada no estoque será estornada e as contas a pagar canceladas (só é permitido se nenhuma parcela foi paga).' : 'A compra ficará marcada como cancelada.',
          destructive: true,
          confirmText: 'Cancelar compra',
          cancelText: 'Voltar',
        })
      )
        cancel.mutate(p.id);
    },
    remove: async (p: { id: string; number: number }) => {
      if (await confirm({ title: `Excluir a compra ${docNumber(t, 'purchase', p.number)}?`, destructive: true, confirmText: 'Excluir' })) remove.mutate(p.id);
    },
  };
}

interface PurchaseFull {
  id: string;
  number: number;
  date: string;
  status: PurchaseStatus;
  invoiceNumber: string | null;
  freight: number;
  itemsTotal: number;
  total: number;
  paymentMethod: string | null;
  installments: number;
  receivedAt: string | null;
  notes: string | null;
  supplier: { name: string; document: string | null; city: string | null };
  items: { id: string; form: string | null; thicknessCm: number | null; widthCm: number | null; lengthM: number | null; quantity: number; volume: number; unitPrice: number; total: number; material: { name: string; unit: string; kind: string } | null; product: { sku: string; name: string } | null }[];
  titles: { id: string; installment: number; installmentsTotal: number; dueDate: string; amount: number; paidAmount: number; status: TitleStatus }[];
}

function PurchaseDetailSheet({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (id: string) => void }) {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('compras', 'write');
  const { data: p } = useQuery({ queryKey: ['purchase', id], queryFn: () => get<PurchaseFull>(`/purchases/${id}`), enabled: !!id });
  const actions = usePurchaseActions();
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        size="lg"
        title={p ? `Compra ${docNumber(t, 'purchase', p.number)}` : 'Compra'}
        description={p ? `${p.supplier.name} · ${formatDate(p.date)}` : undefined}
        footer={
          p &&
          canWrite && (
            <>
              {p.status !== 'CANCELADO' && <Button variant="outline" onClick={() => actions.cancel(p)}><Ban /> Cancelar</Button>}
              {p.status === 'PEDIDO' && <Button variant="outline" onClick={() => onEdit(p.id)}><Pencil /> Editar</Button>}
              {p.status === 'PEDIDO' && <Button onClick={() => actions.receive(p)} loading={actions.pending}><CheckCircle2 /> Marcar como recebido</Button>}
            </>
          )
        }
      >
        {!p ? (
          <div className="space-y-3 p-5"><Skeleton className="h-20" /><Skeleton className="h-40" /></div>
        ) : (
          <div className="space-y-6 p-5">
            <div className="grid grid-cols-2 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">Status</p><StatusBadge value={p.status} meta={PURCHASE_STATUS_META} /></div>
              <div><p className="text-xs text-muted-foreground">Nota fiscal</p><p className="font-medium">{p.invoiceNumber ?? '—'}</p></div>
              <div><p className="text-xs text-muted-foreground">Pagamento</p><p className="font-medium">{p.paymentMethod ?? '—'} · {p.installments}×</p></div>
              <div><p className="text-xs text-muted-foreground">Recebida em</p><p className="font-medium">{formatDate(p.receivedAt)}</p></div>
              <div className="col-span-2"><p className="text-xs text-muted-foreground">Fornecedor</p><p className="font-medium">{p.supplier.name}</p><p className="text-xs text-muted-foreground">{formatDocument(p.supplier.document)} {p.supplier.city}</p></div>
            </div>
            <div>
              <h4 className="mb-2 text-sm font-semibold">Itens</h4>
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <THead><TR><TH>Material</TH><TH>Peça</TH><TH className="text-right">Qtd.</TH><TH className="text-right">Volume</TH><TH className="text-right">Preço</TH><TH className="text-right">Total</TH></TR></THead>
                  <TBody>
                    {p.items.map((i) => (
                      <TR key={i.id}>
                        <TD className="font-medium">{i.material?.name ?? `${i.product?.name} (revenda)`}</TD>
                        <TD className="text-muted-foreground">{i.material && t.vertical.materialKinds.find((k) => k.value === i.material!.kind)?.usesDimensions ? formatDims(t.vertical, i) : '—'}</TD>
                        <TD className="text-right">{i.material && t.vertical.materialKinds.find((k) => k.value === i.material!.kind)?.usesDimensions ? `${i.quantity} pç` : formatQty(i.quantity, i.material?.unit ?? 'un')}</TD>
                        <TD className="text-right">{formatQty(i.volume, i.material?.unit ?? 'un')}</TD>
                        <TD className="text-right">{formatCurrency(i.unitPrice)}</TD>
                        <TD className="text-right font-medium">{formatCurrency(i.total)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
              <div className="mt-3 ml-auto w-full max-w-xs space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Itens</span><span className="tabular-nums">{formatCurrency(p.itemsTotal)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Frete</span><span className="tabular-nums">{formatCurrency(p.freight)}</span></div>
                <div className="flex justify-between border-t pt-1 text-base font-semibold"><span>Total</span><span className="tabular-nums">{formatCurrency(p.total)}</span></div>
              </div>
            </div>
            <div>
              <h4 className="mb-2 text-sm font-semibold">Contas a pagar</h4>
              {p.titles.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">As parcelas serão geradas quando a compra for marcada como recebida.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <THead><TR><TH>Parcela</TH><TH>Vencimento</TH><TH className="text-right">Valor</TH><TH className="text-right">Pago</TH><TH>Status</TH></TR></THead>
                    <TBody>
                      {p.titles.map((ti) => (
                        <TR key={ti.id}>
                          <TD>{ti.installment}/{ti.installmentsTotal}</TD>
                          <TD>{formatDate(ti.dueDate)}</TD>
                          <TD className="text-right">{formatCurrency(ti.amount)}</TD>
                          <TD className="text-right">{formatCurrency(ti.paidAmount)}</TD>
                          <TD><StatusBadge value={ti.status} meta={TITLE_STATUS_META} /></TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>
              )}
            </div>
            {p.notes && <div><h4 className="mb-1 text-sm font-semibold">Observações</h4><p className="whitespace-pre-wrap text-sm text-muted-foreground">{p.notes}</p></div>}
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}
