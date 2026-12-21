import * as React from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { EmptyState } from './empty-state';
import { cn } from '@/lib/utils';
import type { ListState } from '@/hooks/use-list';

export interface FilterChip {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  /** Rótulo da opção padrão (sem filtro). Padrão: "todos". */
  allLabel?: string;
  /** Valor enviado quando "todos" está selecionado (padrão: sem filtro). */
  allValue?: string;
}

interface Props<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[] | undefined;
  total?: number;
  loading?: boolean;
  state: ListState;
  searchPlaceholder?: string;
  filters?: FilterChip[];
  toolbar?: React.ReactNode;
  onRowClick?: (row: T) => void;
  empty?: { icon?: LucideIcon; title: string; description?: string; action?: React.ReactNode };
  selectable?: boolean;
  bulkActions?: (selected: T[], clear: () => void) => React.ReactNode;
  getRowId?: (row: T) => string;
  className?: string;
  /** Mostra filtros de período (from/to). */
  dateRange?: boolean;
  /** Conteúdo extra no rodapé (ex.: totais). */
  footer?: React.ReactNode;
}

/** Tabela densa com busca, filtros em chips, ordenação e paginação no servidor. */
export function DataTable<T>({
  columns,
  data,
  total = 0,
  loading,
  state,
  searchPlaceholder = 'Buscar…',
  filters,
  toolbar,
  onRowClick,
  empty,
  selectable,
  bulkActions,
  getRowId,
  className,
  dateRange,
  footer,
}: Props<T>) {
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const cols = React.useMemo<ColumnDef<T, unknown>[]>(() => {
    if (!selectable) return columns;
    return [
      {
        id: '_select',
        size: 32,
        enableSorting: false,
        header: ({ table }) => (
          <Checkbox
            aria-label="Selecionar todos"
            checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false}
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label="Selecionar linha"
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(!!v)}
            onClick={(e) => e.stopPropagation()}
          />
        ),
      },
      ...columns,
    ];
  }, [columns, selectable]);

  const table = useReactTable({
    data: data ?? [],
    columns: cols,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    enableRowSelection: !!selectable,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
    getRowId: getRowId ? (r) => getRowId(r) : undefined,
  });

  const pages = Math.max(1, Math.ceil(total / state.pageSize));
  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const activeFilters = [
    ...(filters?.filter((f) => state.filters[f.key] && state.filters[f.key] !== f.allValue) ?? []),
    ...(dateRange && (state.filters.from || state.filters.to) ? [{ key: 'period' }] : []),
  ];

  return (
    <div className={cn('card-surface overflow-hidden', className)}>
      <div className="flex flex-col gap-3 border-b p-3 sm:p-4 lg:flex-row lg:items-center">
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={state.search}
            onChange={(e) => state.setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label="Buscar"
            className="h-10 rounded-xl bg-muted/40 pl-9 shadow-none focus-visible:bg-card"
          />
        </div>
        {((filters && filters.length > 0) || dateRange) && (
          <div className="flex flex-wrap items-center gap-2">
            {filters?.map((f) => (
              <label key={f.key} className="relative">
                <span className="sr-only">{f.label}</span>
                <NativeSelect
                  value={state.filters[f.key] ?? f.allValue ?? ''}
                  onChange={(e) => state.setFilter(f.key, e.target.value || undefined)}
                  className={cn(
                    'h-8 w-auto rounded-full py-0 pl-3 text-xs font-medium',
                    state.filters[f.key] && state.filters[f.key] !== f.allValue && 'border-primary/40 bg-brand-50 text-primary dark:bg-brand-400/10',
                  )}
                >
                  <option value={f.allValue ?? ''}>{f.label}: {f.allLabel ?? 'todos'}</option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {f.label}: {o.label}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            ))}
            {dateRange && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Input type="date" aria-label="De" className="h-8 w-[138px] rounded-full py-0 text-xs" value={state.filters.from ?? ''} onChange={(e) => state.setFilter('from', e.target.value || undefined)} />
                <span>até</span>
                <Input type="date" aria-label="Até" className="h-8 w-[138px] rounded-full py-0 text-xs" value={state.filters.to ?? ''} onChange={(e) => state.setFilter('to', e.target.value || undefined)} />
              </div>
            )}
            {activeFilters.length > 0 && (
              <Button variant="ghost" size="sm" onClick={state.clearFilters}>
                <X /> Limpar filtros
              </Button>
            )}
          </div>
        )}
        {toolbar && <div className="flex flex-wrap items-center gap-2 lg:ml-auto">{toolbar}</div>}
      </div>

      {selectable && selected.length > 0 && bulkActions && (
        <div className="flex items-center gap-3 border-b bg-brand-50 px-3 py-2 text-sm dark:bg-brand-400/10">
          <span className="font-medium">{selected.length} selecionado(s)</span>
          {bulkActions(selected, () => setRowSelection({}))}
        </div>
      )}

      <div className="max-h-[calc(100dvh-280px)] min-h-[200px] overflow-auto scrollbar-thin">
        <Table>
          <THead>
            {table.getHeaderGroups().map((hg) => (
              <TR key={hg.id} className="hover:bg-transparent">
                {hg.headers.map((h) => {
                  const sortable = h.column.columnDef.enableSorting !== false && h.column.id !== '_select' && h.column.id !== 'actions';
                  const sortKey = (h.column.columnDef.meta as { sortKey?: string } | undefined)?.sortKey ?? h.column.id;
                  const active = state.sort === sortKey;
                  const align = (h.column.columnDef.meta as { align?: string } | undefined)?.align;
                  return (
                    <TH key={h.id} style={{ width: h.column.columnDef.size !== 150 ? h.column.columnDef.size : undefined }} className={cn(align === 'right' && 'text-right')}>
                      {h.isPlaceholder ? null : sortable ? (
                        <button
                          type="button"
                          className={cn('inline-flex items-center gap-1 rounded uppercase tracking-wide hover:text-foreground focus-ring', active && 'text-foreground', align === 'right' && 'flex-row-reverse')}
                          onClick={() => state.toggleSort(sortKey)}
                          aria-label={`Ordenar por ${String(h.column.columnDef.header)}`}
                        >
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {active ? state.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ArrowUpDown className="h-3 w-3 opacity-40" />}
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </TH>
                  );
                })}
              </TR>
            ))}
          </THead>
          <TBody>
            {loading && !data
              ? Array.from({ length: 6 }).map((_, i) => (
                  <TR key={i} className="hover:bg-transparent">
                    {cols.map((_c, j) => (
                      <TD key={j}>
                        <Skeleton className="h-4 w-full max-w-[160px]" />
                      </TD>
                    ))}
                  </TR>
                ))
              : table.getRowModel().rows.map((row) => (
                  <TR
                    key={row.id}
                    data-state={row.getIsSelected() ? 'selected' : undefined}
                    className={cn(onRowClick && 'cursor-pointer')}
                    onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const align = (cell.column.columnDef.meta as { align?: string } | undefined)?.align;
                      return (
                        <TD key={cell.id} className={cn(align === 'right' && 'text-right tabular-nums')}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TD>
                      );
                    })}
                  </TR>
                ))}
          </TBody>
        </Table>
        {!loading && data && data.length === 0 && (
          <EmptyState
            icon={empty?.icon}
            title={state.search || activeFilters.length ? 'Nenhum resultado encontrado' : (empty?.title ?? 'Nada por aqui ainda')}
            description={state.search || activeFilters.length ? 'Tente ajustar a busca ou os filtros.' : empty?.description}
            action={state.search || activeFilters.length ? undefined : empty?.action}
          />
        )}
      </div>

      <div className="flex flex-col items-center justify-between gap-2 border-t bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground sm:flex-row">
        <span className="tabular flex flex-wrap items-center gap-x-4">
          {footer}
          {total > 0
            ? `Mostrando ${(state.page - 1) * state.pageSize + 1}–${Math.min(state.page * state.pageSize, total)} de ${total.toLocaleString('pt-BR')}`
            : 'Nenhum registro'}
        </span>
        <div className="flex items-center gap-2">
          <NativeSelect
            aria-label="Itens por página"
            className="h-8 w-auto py-0 text-xs"
            value={state.pageSize}
            onChange={(e) => state.setPageSize(Number(e.target.value))}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n} por página
              </option>
            ))}
          </NativeSelect>
          <Button variant="outline" size="icon-sm" disabled={state.page <= 1} onClick={() => state.setPage(state.page - 1)} aria-label="Página anterior">
            <ChevronLeft />
          </Button>
          <span className="tabular min-w-[64px] text-center">
            {state.page} / {pages}
          </span>
          <Button variant="outline" size="icon-sm" disabled={state.page >= pages} onClick={() => state.setPage(state.page + 1)} aria-label="Próxima página">
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
