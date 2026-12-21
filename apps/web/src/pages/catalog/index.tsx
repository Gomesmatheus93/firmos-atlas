import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { DoorOpen, LayoutGrid, List, Pencil, Plus, Ruler, Trash2 } from 'lucide-react';
import { formatCurrency, formatNumber, formatPercent } from '@atlas/shared';
import { del } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useConfirm } from '@/components/ui/confirm';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState } from '@/components/data/empty-state';
import { ProductSheet } from './product-form';
import { cn } from '@/lib/utils';

export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  model: string | null;
  heightCm: number | null;
  widthCm: number | null;
  thicknessCm: number | null;
  finish: string | null;
  photoUrl: string | null;
  salePrice: number;
  isCustom: boolean;
  isService?: boolean;
  active: boolean;
  bomCount: number;
  estimatedCost: number;
  margin: number;
  stockQty: number;
  available: number;
  mainMaterial: { name: string } | null;
}

const dims = (p: ProductRow) =>
  p.heightCm && p.widthCm ? `${formatNumber(p.heightCm)} × ${formatNumber(p.widthCm)}${p.thicknessCm ? ` × ${formatNumber(p.thicknessCm, 1)}` : ''} cm` : '—';

function Thumb({ p, className }: { p: ProductRow; className?: string }) {
  return p.photoUrl ? (
    <img src={p.photoUrl} alt="" className={cn('rounded-md border object-cover', className)} />
  ) : (
    <div className={cn('flex items-center justify-center rounded-md border bg-gradient-to-br from-brand-100 to-brand-200 text-brand-700 dark:from-brand-800 dark:to-brand-900 dark:text-brand-200', className)}>
      <DoorOpen className="h-1/2 w-1/2" aria-hidden />
    </div>
  );
}

function MarginBadge({ v }: { v: number }) {
  return <Badge tone={v < 15 ? 'danger' : v < 30 ? 'warning' : 'success'}>{formatPercent(v)}</Badge>;
}

export default function CatalogPage() {
  const t = useTenant();
  const usesDims = t.vertical.materialKinds.some((k) => k.usesDimensions);
  // custo conhecido: ficha técnica (produção), custo médio de compra (revenda) ou serviço
  const hasCost = (p: ProductRow) => p.bomCount > 0 || !t.modules.producao || !!p.isService;
  const { can } = useAuth();
  const canWrite = can('catalogo', 'write');
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'table' | 'grid'>(() => (localStorage.getItem('atlas.catalog.view') as 'table' | 'grid') ?? 'table');
  const state = useListState({ sort: 'name', dir: 'asc', search: params.get('busca') ?? undefined });
  const { data, isLoading } = useList<ProductRow>('products', '/products', state);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);
  const confirm = useConfirm();
  const remove = useApiMutation((id: string) => del(`/products/${id}`), { success: 'Produto excluído.', invalidate: ['products', 'options'] });

  useEffect(() => {
    if (params.get('novo') === 'produto' && canWrite) {
      setEditing({ id: null });
      params.delete('novo');
      setParams(params, { replace: true });
    }
  }, [params, setParams, canWrite]);

  const setV = (v: 'table' | 'grid') => {
    setView(v);
    localStorage.setItem('atlas.catalog.view', v);
  };

  const actions = (p: ProductRow) => (
    <RowActions
      actions={[
        { label: 'Editar', icon: Pencil, hidden: !canWrite, onSelect: () => setEditing({ id: p.id }) },
        {
          label: 'Excluir',
          icon: Trash2,
          destructive: true,
          hidden: !canWrite,
          onSelect: async () => {
            if (await confirm({ title: `Excluir ${p.name}?`, description: 'Pedidos e produções antigas mantêm o histórico. Produtos com saldo em estoque devem ser desativados.', destructive: true, confirmText: 'Excluir' })) remove.mutate(p.id);
          },
        },
      ]}
    />
  );

  const columns: ColumnDef<ProductRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Produto',
      cell: ({ row }) => {
        const p = row.original;
        return (
          <div className="flex items-center gap-3">
            <Thumb p={p} className="h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-medium">
                {p.name}
                {p.isCustom && <Badge tone="violet"><Ruler className="h-3 w-3" /> Sob medida</Badge>}
                {!p.active && <Badge>Inativo</Badge>}
              </p>
              <p className="text-xs text-muted-foreground"><span className="font-mono">{p.sku}</span> · {p.model ?? p.category} · {p.finish}</p>
            </div>
          </div>
        );
      },
    },
    { accessorKey: 'category', header: 'Categoria' },
    ...(usesDims
      ? ([
          { id: 'dims', header: 'Medidas (A × L × E)', enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{dims(row.original)}</span> },
          { id: 'wood', header: t.vertical.labels.mainMaterial, enableSorting: false, cell: ({ row }) => row.original.mainMaterial?.name ?? '—' },
        ] as ColumnDef<ProductRow, unknown>[])
      : []),
    { accessorKey: 'salePrice', header: 'Preço', meta: { align: 'right' }, cell: ({ row }) => <span className="font-medium">{formatCurrency(row.original.salePrice)}</span> },
    { accessorKey: 'estimatedCost', header: 'Custo est.', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (hasCost(row.original) ? formatCurrency(row.original.estimatedCost) : <span className="text-xs text-warning">Sem ficha</span>) },
    { accessorKey: 'margin', header: 'Margem', enableSorting: false, cell: ({ row }) => (hasCost(row.original) ? <MarginBadge v={row.original.margin} /> : '—') },
    { accessorKey: 'available', header: 'Disponível', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.isCustom || row.original.isService ? '—' : `${row.original.available} un`) },
    { id: 'actions', header: '', size: 48, cell: ({ row }) => actions(row.original) },
  ];

  return (
    <>
      <PageHeader
        title={t.vertical.labels.modules.catalogo}
        description="Catálogo com medidas, acabamento, ficha técnica, custo estimado e margem."
        breadcrumbs={[{ label: 'Operação' }, { label: t.vertical.labels.modules.catalogo }]}
        actions={
          <>
            <div className="flex rounded-lg border bg-card p-0.5 shadow-soft" role="group" aria-label="Visualização">
              <Button variant={view === 'table' ? 'secondary' : 'ghost'} size="icon-sm" onClick={() => setV('table')} aria-label="Lista" aria-pressed={view === 'table'}><List /></Button>
              <Button variant={view === 'grid' ? 'secondary' : 'ghost'} size="icon-sm" onClick={() => setV('grid')} aria-label="Cartões" aria-pressed={view === 'grid'}><LayoutGrid /></Button>
            </div>
            {canWrite && <Button onClick={() => setEditing({ id: null })}><Plus /> Novo produto</Button>}
          </>
        }
      />
      {view === 'table' ? (
        <DataTable
          columns={columns}
          data={data?.data}
          total={data?.total}
          loading={isLoading}
          state={state}
          searchPlaceholder="Buscar por nome, código ou modelo"
          filters={[
            { key: 'category', label: 'Categoria', options: t.settings.productCategories.map((c) => ({ value: c, label: c })) },
            { key: 'custom', label: 'Tipo', options: [{ value: '0', label: 'Padrão' }, { value: '1', label: 'Sob medida' }] },
            { key: 'active', label: 'Situação', options: [{ value: '1', label: 'Ativos' }, { value: '0', label: 'Inativos' }] },
          ]}
          onRowClick={canWrite ? (p) => setEditing({ id: p.id }) : undefined}
          empty={{ icon: DoorOpen, title: 'Catálogo vazio', description: t.modules.producao ? `Cadastre seus ${t.vertical.labels.products.toLowerCase()} com a ficha técnica (materiais por unidade).` : `Cadastre seus ${t.vertical.labels.products.toLowerCase()} com preço de venda.`, action: canWrite && <Button onClick={() => setEditing({ id: null })}><Plus /> Cadastrar produto</Button> }}
        />
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-64" />)}</div>
      ) : !data?.data.length ? (
        <EmptyState icon={DoorOpen} title="Catálogo vazio" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.data.map((p) => (
            <button key={p.id} type="button" onClick={() => canWrite && setEditing({ id: p.id })} className="card-surface group overflow-hidden text-left transition-shadow hover:shadow-lift focus-ring animate-fade-up">
              <Thumb p={p} className="aspect-[4/3] w-full rounded-none border-0 border-b" />
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground"><span className="font-mono">{p.sku}</span> · {dims(p)}</p>
                  </div>
                  {p.isCustom && <Badge tone="violet">Sob medida</Badge>}
                </div>
                <div className="flex items-end justify-between">
                  <p className="text-lg font-semibold tabular-nums">{formatCurrency(p.salePrice)}</p>
                  {p.bomCount > 0 && <MarginBadge v={p.margin} />}
                </div>
                <p className="text-xs text-muted-foreground">{p.isCustom ? 'Produzido por pedido' : `${p.available} disponível(is) · ${p.stockQty} em estoque`}</p>
              </div>
            </button>
          ))}
        </div>
      )}
      <ProductSheet open={!!editing} id={editing?.id ?? null} onClose={() => setEditing(null)} />
    </>
  );
}
