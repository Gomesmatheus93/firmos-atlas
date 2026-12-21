import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, ArrowRightLeft, Boxes, ClipboardCheck, Coins, History, Layers, PackageMinus, Settings2, SlidersHorizontal, Trees } from 'lucide-react';
import { z } from 'zod';
import {
  RAW_MOVEMENT_META,
  RAW_MOVEMENT_TYPES,
  formatCurrency,
  formatDateTime,
  formatQty,
  rawAdjustSchema,
  rawStockSettingsSchema,
  type RawMovementType,
} from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { useMaterialKinds } from '@/hooks/use-material-kinds';
import { formatDims } from '@/lib/format-extra';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Progress, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { EmptyState } from '@/components/data/empty-state';
import type { MaterialOption } from '../purchases/purchase-form';

export interface RawStockRow {
  id: string;
  materialId: string;
  form: string | null;
  thicknessCm: number | null;
  widthCm: number | null;
  lengthM: number | null;
  quantity: number;
  pieces: number;
  minQuantity: number;
  avgCost: number;
  value: number;
  location: string | null;
  status: 'OK' | 'BAIXO' | 'ZERADO';
  material: { id: string; name: string; unit: string; kind: string };
}
interface RawSummary {
  totalValue: number;
  totalVolume: number;
  lowCount: number;
  lines: number;
  materials?: number;
}

const STOCK_STATUS = {
  OK: { label: 'Normal', tone: 'success' as const },
  BAIXO: { label: 'Estoque baixo', tone: 'warning' as const },
  ZERADO: { label: 'Sem saldo', tone: 'danger' as const },
};

export default function RawStockPage() {
  const t = useTenant();
  const { dimsKind, kindLabel, anyDims } = useMaterialKinds();
  const { can } = useAuth();
  const canWrite = can('estoque_mp', 'write');
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'saldos';
  const state = useListState({ filters: params.get('status') ? { status: params.get('status')! } : {} });
  const { data, isLoading } = useList<RawStockRow>('raw-stock', '/raw-stock', state);
  const summary = (data as unknown as { summary?: RawSummary } | undefined)?.summary;
  const [adjust, setAdjust] = useState<{ row: RawStockRow | null; type: 'AJUSTE' | 'INVENTARIO' | 'PERDA' } | null>(null);
  const [settings, setSettings] = useState<RawStockRow | null>(null);
  const [history, setHistory] = useState<RawStockRow | null>(null);

  const columns: ColumnDef<RawStockRow, unknown>[] = [
    {
      id: 'material',
      header: t.vertical.labels.material.split(' /')[0]!,
      enableSorting: false,
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.material.name}</p>
          <p className="text-xs text-muted-foreground">{dimsKind(row.original.material.kind) ? formatDims(t.vertical, row.original) : kindLabel(row.original.material.kind)}{row.original.location && ` · ${row.original.location}`}</p>
        </div>
      ),
    },
    { accessorKey: 'quantity', header: 'Saldo', meta: { align: 'right' }, cell: ({ row }) => <span className={row.original.quantity < 0 ? 'font-semibold text-destructive' : 'font-semibold'}>{formatQty(row.original.quantity, row.original.material.unit)}</span> },
    { accessorKey: 'pieces', header: 'Peças', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (dimsKind(row.original.material.kind) && row.original.pieces > 0 ? Math.round(row.original.pieces) : '—') },
    { accessorKey: 'minQuantity', header: 'Mínimo', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.minQuantity > 0 ? formatQty(row.original.minQuantity, row.original.material.unit) : <span className="text-muted-foreground">—</span>) },
    { accessorKey: 'avgCost', header: 'Custo médio', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.avgCost) },
    { accessorKey: 'value', header: 'Valor em estoque', meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.value) },
    { accessorKey: 'status', header: 'Situação', enableSorting: false, cell: ({ row }) => <StatusBadge value={row.original.status} meta={STOCK_STATUS} /> },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) => (
        <RowActions
          actions={[
            { label: 'Ver movimentações', icon: History, onSelect: () => setHistory(row.original) },
            { label: 'Ajuste manual', icon: SlidersHorizontal, hidden: !canWrite, onSelect: () => setAdjust({ row: row.original, type: 'AJUSTE' }) },
            { label: 'Inventário (contagem)', icon: ClipboardCheck, hidden: !canWrite, onSelect: () => setAdjust({ row: row.original, type: 'INVENTARIO' }) },
            { label: 'Registrar perda', icon: PackageMinus, hidden: !canWrite, onSelect: () => setAdjust({ row: row.original, type: 'PERDA' }) },
            { label: 'Estoque mínimo e local', icon: Settings2, hidden: !canWrite, onSelect: () => setSettings(row.original), separatorBefore: true },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t.vertical.labels.modules.estoque_mp}
        description="Saldos por espécie, tipo e dimensão. O saldo só muda por movimentação: compra, produção, perda, ajuste ou inventário."
        breadcrumbs={[{ label: 'Operação' }, { label: t.vertical.labels.modules.estoque_mp }]}
        actions={
          canWrite && (
            <>
              <Button variant="outline" onClick={() => setAdjust({ row: null, type: 'INVENTARIO' })}><ClipboardCheck /> Inventário</Button>
              <Button onClick={() => setAdjust({ row: null, type: 'AJUSTE' })}><SlidersHorizontal /> Ajuste de estoque</Button>
            </>
          )
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Coins} label="Valor em estoque" value={formatCurrency(summary?.totalValue)} loading={!summary} hint="Saldo × custo médio" />
        {anyDims ? (
          <Stat icon={Trees} label={`Volume de ${t.vertical.labels.mainMaterial.toLowerCase().replace(/ principal$/, '')}`} value={formatQty(summary?.totalVolume ?? 0, 'm3')} loading={!summary} />
        ) : (
          <Stat icon={Boxes} label={t.vertical.labels.materials} value={summary?.materials ?? summary?.lines ?? 0} loading={!summary} hint="Com saldo em estoque" />
        )}
        <Stat icon={Layers} label="Linhas de estoque" value={summary?.lines ?? 0} loading={!summary} hint={anyDims ? 'Material × tipo × dimensão' : 'Material × lote'} />
        <Stat
          icon={AlertTriangle}
          tone={summary?.lowCount ? 'warning' : 'success'}
          label="Em alerta"
          value={summary?.lowCount ?? 0}
          loading={!summary}
          hint="Abaixo do mínimo ou sem saldo"
          onClick={() => state.setFilter('status', 'ALERTA')}
        />
      </div>
      <Tabs value={tab} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="saldos"><Boxes /> Saldos</TabsTrigger>
          <TabsTrigger value="especies"><Trees /> Por material</TabsTrigger>
          <TabsTrigger value="movimentacoes"><ArrowRightLeft /> Movimentações</TabsTrigger>
        </TabsList>
        <TabsContent value="saldos">
          <DataTable
            columns={columns}
            data={data?.data}
            total={data?.total}
            loading={isLoading}
            state={state}
            searchPlaceholder="Buscar espécie ou insumo"
            filters={[
              { key: 'status', label: 'Situação', options: [{ value: 'ALERTA', label: 'Em alerta' }, { value: 'BAIXO', label: 'Estoque baixo' }, { value: 'ZERADO', label: 'Sem saldo' }, { value: 'OK', label: 'Normal' }] },
              { key: 'kind', label: 'Tipo', options: t.vertical.materialKinds.map((k) => ({ value: k.value, label: k.label })) },
              { key: 'form', label: 'Peça', options: t.vertical.materialForms.map((k) => ({ value: k.value, label: k.label })) },
            ]}
            onRowClick={(r) => setHistory(r)}
            empty={{ icon: Boxes, title: 'Estoque vazio', description: 'O estoque de matéria-prima é alimentado pelo recebimento das compras ou por ajuste/inventário.' }}
          />
        </TabsContent>
        <TabsContent value="especies"><BySpecies /></TabsContent>
        <TabsContent value="movimentacoes"><MovementsTable /></TabsContent>
      </Tabs>
      <AdjustDialog value={adjust} onClose={() => setAdjust(null)} />
      <SettingsDialog row={settings} onClose={() => setSettings(null)} />
      <Dialog open={!!history} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent size="xl" title={`Movimentações — ${history?.material.name ?? ''}`} description={history ? formatDims(t.vertical, history) : undefined}>
          <div className="p-4">{history && <MovementsTable stockId={history.id} />}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function BySpecies() {
  const t = useTenant();
  const { data, isLoading } = useQuery({
    queryKey: ['raw-stock', 'by-material'],
    queryFn: () => get<{ materialId: string; name: string; unit: string; kind: string; quantity: number; value: number; minQuantity: number }[]>('/raw-stock/by-material'),
  });
  if (isLoading) return <Skeleton className="h-64" />;
  if (!data?.length) return <EmptyState icon={Trees} title="Sem saldo de matéria-prima" />;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {t.vertical.materialKinds.filter((k) => data.some((d) => d.kind === k.value)).map(({ value: k, label }) => (
        <Card key={k}>
          <CardHeader><CardTitle>{label}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {data.filter((d) => d.kind === k).map((d) => (
              <div key={d.materialId} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">{d.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatQty(d.quantity, d.unit)} · <span className="font-medium text-foreground">{formatCurrency(d.value)}</span>
                  </span>
                </div>
                <Progress value={(d.value / max) * 100} aria-label={`Valor em estoque de ${d.name}`} indicatorClassName={d.minQuantity > 0 && d.quantity <= d.minQuantity ? 'bg-warning' : undefined} />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

interface MovementRow {
  id: string;
  type: RawMovementType;
  quantity: number;
  unitCost: number;
  balanceAfter: number;
  reason: string | null;
  userName: string | null;
  createdAt: string;
  material: { name: string; unit: string };
  stock: { form: string | null; thicknessCm: number | null; widthCm: number | null; lengthM: number | null };
}

export function MovementsTable({ stockId, materialId }: { stockId?: string; materialId?: string }) {
  const t = useTenant();
  const state = useListState();
  const { data, isLoading } = useList<MovementRow>('raw-movements', '/raw-stock/movements', state, { stockId, materialId });
  const columns: ColumnDef<MovementRow, unknown>[] = [
    { accessorKey: 'createdAt', header: 'Data', enableSorting: false, cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{formatDateTime(row.original.createdAt)}</span> },
    { accessorKey: 'type', header: 'Tipo', enableSorting: false, cell: ({ row }) => <StatusBadge value={row.original.type} meta={RAW_MOVEMENT_META} /> },
    { id: 'material', header: 'Material', enableSorting: false, cell: ({ row }) => <div><p className="font-medium">{row.original.material.name}</p><p className="text-xs text-muted-foreground">{formatDims(t.vertical, row.original.stock)}</p></div> },
    { accessorKey: 'quantity', header: 'Quantidade', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => <span className={row.original.quantity >= 0 ? 'font-medium text-success' : 'font-medium text-destructive'}>{row.original.quantity >= 0 ? '+' : ''}{formatQty(row.original.quantity, row.original.material.unit)}</span> },
    { accessorKey: 'balanceAfter', header: 'Saldo após', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => formatQty(row.original.balanceAfter, row.original.material.unit) },
    { accessorKey: 'unitCost', header: 'Custo unit.', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.unitCost) },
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
      searchPlaceholder="Buscar material, motivo ou usuário"
      filters={[{ key: 'type', label: 'Tipo', options: RAW_MOVEMENT_TYPES.map((x) => ({ value: x, label: RAW_MOVEMENT_META[x].label })) }]}
      empty={{ icon: History, title: 'Sem movimentações' }}
      className={stockId ? 'shadow-none' : undefined}
    />
  );
}

type AdjustValues = z.input<typeof rawAdjustSchema>;
const TITLES = { AJUSTE: 'Ajuste manual de estoque', INVENTARIO: 'Inventário (contagem física)', PERDA: 'Registrar perda' };

function AdjustDialog({ value, onClose }: { value: { row: RawStockRow | null; type: 'AJUSTE' | 'INVENTARIO' | 'PERDA' } | null; onClose: () => void }) {
  const t = useTenant();
  const { dimsKind } = useMaterialKinds();
  const materials = useOptions<MaterialOption>('/materials/options');
  const row = value?.row ?? null;
  const form = useForm<AdjustValues>({
    resolver: zodResolver(rawAdjustSchema),
    values: { stockId: row?.id ?? null, materialId: row?.materialId ?? '', form: row?.form ?? 'TABUA', thicknessCm: null, widthCm: null, lengthM: null, type: value?.type ?? 'AJUSTE', quantity: 0, unitCost: null, reason: '' },
  });
  const type = useWatch({ control: form.control, name: 'type' });
  const materialId = useWatch({ control: form.control, name: 'materialId' });
  const mat = materials.data?.find((m) => m.id === materialId);
  const unit = row?.material.unit ?? mat?.unit ?? 'm3';
  const m = useApiMutation((v: AdjustValues) => post('/raw-stock/adjust', v), {
    success: 'Movimentação registrada.',
    invalidate: ['raw-stock', 'raw-movements', 'materials', 'options'],
    onSuccess: onClose,
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={TITLES[type as keyof typeof TITLES] ?? 'Ajuste'} description={row ? `${row.material.name} — ${formatDims(t.vertical, row)} · saldo atual ${formatQty(row.quantity, row.material.unit)}` : 'Selecione o material e a dimensão.'}>
        <form className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Tipo de movimentação" className="sm:col-span-2">
            <NativeSelect {...form.register('type')}>
              <option value="AJUSTE">Ajuste manual (+/−)</option>
              <option value="INVENTARIO">Inventário (informar saldo contado)</option>
              <option value="PERDA">Perda / avaria</option>
            </NativeSelect>
          </Field>
          {!row && (
            <>
              <Field label="Material" required error={e.materialId?.message} className="sm:col-span-2">
                <NativeSelect {...form.register('materialId')}>
                  <option value="">Selecione…</option>
                  {materials.data?.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </NativeSelect>
              </Field>
              {mat && dimsKind(mat.kind) && (
                <div className="grid grid-cols-4 gap-2 sm:col-span-2">
                  <Field label="Tipo">
                    <NativeSelect {...form.register('form')}>
                      {t.vertical.materialForms.map((x) => (<option key={x.value} value={x.value}>{x.label}</option>))}
                    </NativeSelect>
                  </Field>
                  <Field label="Espess. (cm)"><Input type="number" step="0.1" {...form.register('thicknessCm')} /></Field>
                  <Field label="Larg. (cm)"><Input type="number" step="0.1" {...form.register('widthCm')} /></Field>
                  <Field label="Compr. (m)"><Input type="number" step="0.01" {...form.register('lengthM')} /></Field>
                </div>
              )}
            </>
          )}
          <Field
            label={type === 'INVENTARIO' ? 'Saldo contado' : type === 'PERDA' ? 'Quantidade perdida' : 'Variação (use negativo para saída)'}
            suffix={unit === 'm3' ? 'm³' : unit}
            required
            error={e.quantity?.message}
          >
            <Input type="number" step="0.001" {...form.register('quantity')} />
          </Field>
          {type !== 'PERDA' && (
            <Field label="Custo unitário (entradas)" prefix="R$" hint="Opcional: padrão é o custo médio atual" error={e.unitCost?.message}>
              <Input type="number" step="0.01" {...form.register('unitCost')} />
            </Field>
          )}
          <Field label="Motivo" required error={e.reason?.message} className="sm:col-span-2">
            <Input {...form.register('reason')} placeholder={type === 'PERDA' ? 'Ex.: peças rachadas pela chuva' : 'Ex.: contagem mensal do pátio'} />
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={m.isPending}>Registrar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SettingsDialog({ row, onClose }: { row: RawStockRow | null; onClose: () => void }) {
  const t = useTenant();
  const form = useForm<z.input<typeof rawStockSettingsSchema>>({ resolver: zodResolver(rawStockSettingsSchema), values: { minQuantity: row?.minQuantity ?? 0, location: row?.location ?? '' } });
  const m = useApiMutation((v: z.input<typeof rawStockSettingsSchema>) => put(`/raw-stock/${row!.id}`, v), { success: 'Configuração salva.', invalidate: ['raw-stock'], onSuccess: onClose });
  return (
    <Dialog open={!!row} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm" title="Estoque mínimo e localização" description={row ? `${row.material.name} — ${formatDims(t.vertical, row)}` : undefined}>
        <form className="space-y-4 p-5" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Estoque mínimo" suffix={row?.material.unit === 'm3' ? 'm³' : row?.material.unit} hint="Abaixo deste saldo o item entra em alerta" error={form.formState.errors.minQuantity?.message}>
            <Input type="number" step="0.001" min={0} {...form.register('minQuantity')} />
          </Field>
          <Field label="Localização" hint="Pátio, galpão, baia…">
            <Input {...form.register('location')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={m.isPending}>Salvar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

