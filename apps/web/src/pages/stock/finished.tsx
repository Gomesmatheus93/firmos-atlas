import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { z } from 'zod';
import { AlertTriangle, ArrowRightLeft, Coins, Factory, History, Lock, Package, PackageMinus, Settings2, SlidersHorizontal, Undo2 } from 'lucide-react';
import { FG_MOVEMENT_META, FG_MOVEMENT_TYPES, fgAdjustSchema, fgSettingsSchema, formatCurrency, formatDateTime, type FgMovementType } from '@atlas/shared';
import { post, put } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useOptions } from '@/hooks/use-options';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Stat } from '@/components/data/stat';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { useNavigate } from 'react-router-dom';

interface FgRow {
  id: string;
  productId: string;
  quantity: number;
  reserved: number;
  available: number;
  minQuantity: number;
  location: string | null;
  status: 'OK' | 'BAIXO' | 'ZERADO';
  unitCost: number;
  value: number;
  saleValue: number;
  product: { id: string; sku: string; name: string; category: string; salePrice: number; isCustom: boolean };
}
interface FgSummary { units: number; reserved: number; value: number; saleValue: number; lowCount: number }

const STOCK_STATUS = {
  OK: { label: 'Normal', tone: 'success' as const },
  BAIXO: { label: 'Estoque baixo', tone: 'warning' as const },
  ZERADO: { label: 'Sem saldo', tone: 'danger' as const },
};

export default function FinishedStockPage() {
  const t = useTenant();
  const { can } = useAuth();
  const navigate = useNavigate();
  const canWrite = can('estoque_acabados', 'write');
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'saldos';
  const state = useListState({ filters: params.get('status') ? { status: params.get('status')! } : {} });
  const { data, isLoading } = useList<FgRow>('fg-stock', '/fg-stock', state);
  const summary = (data as unknown as { summary?: FgSummary } | undefined)?.summary;
  const [adjust, setAdjust] = useState<{ productId: string | null; type: 'AJUSTE' | 'DEVOLUCAO' | 'AVARIA' } | null>(null);
  const [settings, setSettings] = useState<FgRow | null>(null);
  const [history, setHistory] = useState<FgRow | null>(null);

  const columns: ColumnDef<FgRow, unknown>[] = [
    { id: 'product', header: 'Produto', enableSorting: false, cell: ({ row }) => <div><p className="font-medium">{row.original.product.name}</p><p className="text-xs text-muted-foreground"><span className="font-mono">{row.original.product.sku}</span> · {row.original.product.category}{row.original.location && ` · ${row.original.location}`}</p></div> },
    { accessorKey: 'quantity', header: 'Em estoque', meta: { align: 'right' }, cell: ({ row }) => <span className="font-medium">{row.original.quantity} un</span> },
    { accessorKey: 'reserved', header: 'Reservado', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.reserved > 0 ? <span className="inline-flex items-center gap-1 text-brand-700 dark:text-brand-300"><Lock className="h-3 w-3" />{row.original.reserved} un</span> : '—') },
    { accessorKey: 'available', header: 'Disponível', meta: { align: 'right' }, cell: ({ row }) => <span className="font-semibold">{row.original.available} un</span> },
    { accessorKey: 'minQuantity', header: 'Mínimo', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.minQuantity ? `${row.original.minQuantity} un` : '—') },
    { accessorKey: 'value', header: 'Valor (custo)', meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.value) },
    { accessorKey: 'status', header: 'Situação', enableSorting: false, cell: ({ row }) => <StatusBadge value={row.original.status} meta={STOCK_STATUS} /> },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) => (
        <RowActions
          actions={[
            { label: 'Ver movimentações', icon: History, onSelect: () => setHistory(row.original) },
            { label: 'Produzir mais (nova OP)', icon: Factory, hidden: !can('producao', 'write'), onSelect: () => navigate('/producao?novo=op') },
            { label: 'Ajuste manual', icon: SlidersHorizontal, hidden: !canWrite, onSelect: () => setAdjust({ productId: row.original.productId, type: 'AJUSTE' }), separatorBefore: true },
            { label: 'Registrar devolução', icon: Undo2, hidden: !canWrite, onSelect: () => setAdjust({ productId: row.original.productId, type: 'DEVOLUCAO' }) },
            { label: 'Registrar avaria', icon: PackageMinus, hidden: !canWrite, onSelect: () => setAdjust({ productId: row.original.productId, type: 'AVARIA' }) },
            { label: 'Estoque mínimo e local', icon: Settings2, hidden: !canWrite, onSelect: () => setSettings(row.original) },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t.vertical.labels.modules.estoque_acabados}
        description="Produtos prontos. Reservado = vinculado a pedidos aprovados; disponível = livre para venda."
        breadcrumbs={[{ label: 'Operação' }, { label: t.vertical.labels.modules.estoque_acabados }]}
        actions={canWrite && <Button onClick={() => setAdjust({ productId: null, type: 'AJUSTE' })}><SlidersHorizontal /> Ajuste de estoque</Button>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Package} label="Unidades em estoque" value={`${summary?.units ?? 0} un`} loading={!summary} hint={`${summary?.reserved ?? 0} reservada(s) para pedidos`} />
        <Stat icon={Coins} label="Valor a custo" value={formatCurrency(summary?.value)} loading={!summary} />
        <Stat icon={Coins} tone="success" label="Valor de venda" value={formatCurrency(summary?.saleValue)} loading={!summary} />
        <Stat icon={AlertTriangle} tone={summary?.lowCount ? 'warning' : 'success'} label="Em alerta" value={summary?.lowCount ?? 0} loading={!summary} hint="Disponível abaixo do mínimo" onClick={() => state.setFilter('status', 'ALERTA')} />
      </div>
      <Tabs value={tab} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="saldos"><Package /> Saldos</TabsTrigger>
          <TabsTrigger value="movimentacoes"><ArrowRightLeft /> Movimentações</TabsTrigger>
        </TabsList>
        <TabsContent value="saldos">
          <DataTable
            columns={columns}
            data={data?.data}
            total={data?.total}
            loading={isLoading}
            state={state}
            searchPlaceholder="Buscar produto ou código"
            filters={[
              { key: 'status', label: 'Situação', options: [{ value: 'ALERTA', label: 'Em alerta' }, { value: 'BAIXO', label: 'Estoque baixo' }, { value: 'ZERADO', label: 'Sem saldo' }, { value: 'OK', label: 'Normal' }] },
              { key: 'category', label: 'Categoria', options: t.settings.productCategories.map((c) => ({ value: c, label: c })) },
              { key: 'only', label: 'Exibir', allLabel: 'com movimento', options: [{ value: 'all', label: 'inclusive zerados' }] },
            ]}
            onRowClick={(r) => setHistory(r)}
            empty={{ icon: Package, title: 'Nenhum produto acabado em estoque', description: 'O estoque é alimentado pela conclusão das ordens de produção.' }}
          />
        </TabsContent>
        <TabsContent value="movimentacoes"><FgMovements /></TabsContent>
      </Tabs>
      <AdjustDialog value={adjust} onClose={() => setAdjust(null)} />
      <SettingsDialog row={settings} onClose={() => setSettings(null)} />
      <Dialog open={!!history} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent size="xl" title={`Movimentações — ${history?.product.name ?? ''}`}>
          <div className="p-4">{history && <FgMovements productId={history.productId} />}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}

interface FgMov { id: string; type: FgMovementType; quantity: number; reservedDelta: number; balanceAfter: number; reason: string | null; userName: string | null; createdAt: string; product: { name: string; sku: string } }

function FgMovements({ productId }: { productId?: string }) {
  const state = useListState();
  const { data, isLoading } = useList<FgMov>('fg-movements', '/fg-stock/movements', state, { productId });
  const columns: ColumnDef<FgMov, unknown>[] = [
    { accessorKey: 'createdAt', header: 'Data', enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{formatDateTime(row.original.createdAt)}</span> },
    { accessorKey: 'type', header: 'Tipo', enableSorting: false, cell: ({ row }) => <StatusBadge value={row.original.type} meta={FG_MOVEMENT_META} /> },
    { id: 'product', header: 'Produto', enableSorting: false, cell: ({ row }) => row.original.product.name },
    { accessorKey: 'quantity', header: 'Físico', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.quantity ? <span className={row.original.quantity > 0 ? 'text-success' : 'text-destructive'}>{row.original.quantity > 0 ? '+' : ''}{row.original.quantity}</span> : '—') },
    { accessorKey: 'reservedDelta', header: 'Reserva', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.reservedDelta ? `${row.original.reservedDelta > 0 ? '+' : ''}${row.original.reservedDelta}` : '—') },
    { accessorKey: 'balanceAfter', header: 'Saldo após', enableSorting: false, meta: { align: 'right' } },
    { accessorKey: 'reason', header: 'Origem / motivo', enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{row.original.reason ?? '—'}</span> },
    { accessorKey: 'userName', header: 'Usuário', enableSorting: false, cell: ({ row }) => row.original.userName ?? 'Sistema' },
  ];
  return (
    <DataTable
      columns={columns}
      data={data?.data}
      total={data?.total}
      loading={isLoading}
      state={state}
      searchPlaceholder="Buscar produto ou motivo"
      filters={[{ key: 'type', label: 'Tipo', options: FG_MOVEMENT_TYPES.map((x) => ({ value: x, label: FG_MOVEMENT_META[x].label })) }]}
      empty={{ icon: History, title: 'Sem movimentações' }}
    />
  );
}

type AdjustValues = z.input<typeof fgAdjustSchema>;
function AdjustDialog({ value, onClose }: { value: { productId: string | null; type: 'AJUSTE' | 'DEVOLUCAO' | 'AVARIA' } | null; onClose: () => void }) {
  const products = useOptions<{ id: string; sku: string; name: string }>('/products/options');
  const form = useForm<AdjustValues>({ resolver: zodResolver(fgAdjustSchema), values: { productId: value?.productId ?? '', type: value?.type ?? 'AJUSTE', quantity: 0, reason: '' } });
  const type = form.watch('type');
  const m = useApiMutation((v: AdjustValues) => post('/fg-stock/adjust', v), { success: 'Movimentação registrada.', invalidate: ['fg-stock', 'fg-movements', 'products', 'options'], onSuccess: onClose, setError: form.setError });
  const e = form.formState.errors;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Movimentação de estoque de acabados">
        <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Produto" required error={e.productId?.message} className="sm:col-span-2">
            <NativeSelect {...form.register('productId')}>
              <option value="">Selecione…</option>
              {products.data?.map((p) => (<option key={p.id} value={p.id}>{p.sku} — {p.name}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Tipo">
            <NativeSelect {...form.register('type')}>
              <option value="AJUSTE">Ajuste (+/−)</option>
              <option value="DEVOLUCAO">Devolução de cliente (+)</option>
              <option value="AVARIA">Avaria (−)</option>
            </NativeSelect>
          </Field>
          <Field label={type === 'AJUSTE' ? 'Quantidade (negativo para saída)' : 'Quantidade'} suffix="un" error={e.quantity?.message}>
            <Input type="number" step="1" {...form.register('quantity')} />
          </Field>
          <Field label="Motivo" required error={e.reason?.message} className="sm:col-span-2"><Input {...form.register('reason')} /></Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={m.isPending}>Registrar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SettingsDialog({ row, onClose }: { row: FgRow | null; onClose: () => void }) {
  const form = useForm<z.input<typeof fgSettingsSchema>>({ resolver: zodResolver(fgSettingsSchema), values: { minQuantity: row?.minQuantity ?? 0, location: row?.location ?? '' } });
  const m = useApiMutation((v: z.input<typeof fgSettingsSchema>) => put(`/fg-stock/${row!.productId}`, v), { success: 'Configuração salva.', invalidate: ['fg-stock'], onSuccess: onClose });
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" title="Estoque mínimo e localização" description={row?.product.name}>
        <form className="space-y-4 p-5" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Estoque mínimo (disponível)" suffix="un"><Input type="number" min={0} {...form.register('minQuantity')} /></Field>
          <Field label="Localização" hint="Pátio, galpão, prateleira…"><Input {...form.register('location')} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={m.isPending}>Salvar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
