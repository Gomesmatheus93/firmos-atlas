import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { AlarmClock, CheckCircle2, Clock, Factory, KanbanSquare, List, Plus, Search, Timer } from 'lucide-react';
import { PRIORITIES, PRIORITY_META, PRODUCTION_STATUS, PRODUCTION_STATUS_META, formatDate } from '@atlas/shared';
import { get } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { useList, useListState } from '@/hooks/use-list';
import { useOptions } from '@/hooks/use-options';
import { DataTable } from '@/components/data/data-table';
import { Stat } from '@/components/data/stat';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress, Skeleton } from '@/components/ui/misc';
import { Kanban } from './kanban';
import { OpSheet } from './op-form';
import { OpDetailSheet } from './op-detail';
import { useMoveOp, type OpRow } from './shared';

interface Stats {
  byStatus: Record<string, number>;
  late: number;
  avgDays: number;
  productivity: { name: string; ops: number; units: number }[];
}

export default function ProductionPage() {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('producao', 'write');
  const [params, setParams] = useSearchParams();
  const view = params.get('visao') === 'lista' ? 'lista' : 'kanban';
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<OpRow | 'new' | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const mover = useMoveOp();
  const stats = useQuery({ queryKey: ['production-stats'], queryFn: () => get<Stats>('/production-orders/stats') });
  const board = useQuery({
    queryKey: ['production-orders', 'board', search],
    queryFn: () => get<{ data: OpRow[] }>('/production-orders', { board: 1, pageSize: 300, q: search, sort: 'dueDate', dir: 'asc' }),
    enabled: view === 'kanban',
  });
  const state = useListState({ sort: 'number', dir: 'desc', filters: params.get('atrasadas') ? { late: '1' } : {} });
  const list = useList<OpRow>('production-orders', '/production-orders', state, undefined, view === 'lista');
  const employees = useOptions<{ id: string; name: string }>('/employees/options');

  useEffect(() => {
    if (params.get('novo') === 'op' && canWrite) {
      setEditing('new');
      params.delete('novo');
      setParams(params, { replace: true });
    }
    const op = params.get('op');
    if (op) {
      setViewId(op);
      params.delete('op');
      setParams(params, { replace: true });
    }
  }, [params, setParams, canWrite]);

  const s = stats.data;
  const columns: ColumnDef<OpRow, unknown>[] = [
    { accessorKey: 'number', header: 'OP', cell: ({ row }) => <span className="font-mono text-xs font-medium">{docNumber(t, 'production', row.original.number)}</span> },
    { id: 'product', header: 'Produto', enableSorting: false, cell: ({ row }) => <div><p className="font-medium">{row.original.quantity}× {row.original.product.name}</p><p className="text-xs text-muted-foreground">{row.original.salesOrder ? `${docNumber(t, 'order', row.original.salesOrder.number)} · ${row.original.salesOrder.customer.name}` : 'Para estoque'}</p></div> },
    { accessorKey: 'priority', header: 'Prioridade', cell: ({ row }) => <Badge tone={PRIORITY_META[row.original.priority].tone}>{PRIORITY_META[row.original.priority].label}</Badge> },
    { id: 'responsible', header: 'Responsável', enableSorting: false, cell: ({ row }) => row.original.responsible?.name ?? '—' },
    {
      accessorKey: 'dueDate',
      header: 'Prazo',
      cell: ({ row }) => {
        const late = row.original.dueDate && !['CONCLUIDA', 'CANCELADA'].includes(row.original.status) && new Date(row.original.dueDate) < new Date(new Date().toDateString());
        return <span className={late ? 'font-semibold text-destructive' : ''}>{formatDate(row.original.dueDate)}</span>;
      },
    },
    { id: 'steps', header: 'Etapas', enableSorting: false, cell: ({ row }) => { const d = row.original.steps.filter((x) => x.done).length; return <div className="flex w-24 items-center gap-2"><Progress value={(d / Math.max(1, row.original.steps.length)) * 100} className="h-1.5" /><span className="text-xs tabular-nums text-muted-foreground">{d}/{row.original.steps.length}</span></div>; } },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge value={row.original.status} meta={PRODUCTION_STATUS_META} /> },
  ];

  return (
    <>
      <PageHeader
        title={t.vertical.labels.modules.producao}
        description="Ordens de produção do corte ao acabamento. Arraste os cartões entre as colunas (no celular, segure o ícone ⋮⋮)."
        breadcrumbs={[{ label: 'Operação' }, { label: t.vertical.labels.modules.producao }]}
        actions={
          <>
            <div className="flex rounded-lg border bg-card p-0.5 shadow-soft" role="group" aria-label="Visualização">
              <Button variant={view === 'kanban' ? 'secondary' : 'ghost'} size="sm" onClick={() => setParams({}, { replace: true })} aria-pressed={view === 'kanban'}><KanbanSquare /> Kanban</Button>
              <Button variant={view === 'lista' ? 'secondary' : 'ghost'} size="sm" onClick={() => setParams({ visao: 'lista' }, { replace: true })} aria-pressed={view === 'lista'}><List /> Lista</Button>
            </div>
            {canWrite && <Button onClick={() => setEditing('new')}><Plus /> Nova OP</Button>}
          </>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Clock} label="Aguardando início" value={s?.byStatus.AGUARDANDO ?? 0} loading={!s} />
        <Stat icon={Factory} label="Em produção / acabamento" value={(s?.byStatus.EM_PRODUCAO ?? 0) + (s?.byStatus.ACABAMENTO ?? 0)} loading={!s} />
        <Stat icon={AlarmClock} tone={s?.late ? 'danger' : 'success'} label="Atrasadas" value={s?.late ?? 0} loading={!s} hint="Prazo vencido e não concluída" onClick={() => setParams({ visao: 'lista', atrasadas: '1' }, { replace: true })} />
        <Stat icon={Timer} label="Tempo médio de produção" value={`${(s?.avgDays ?? 0).toLocaleString('pt-BR')} dia(s)`} loading={!s} hint="OPs concluídas nos últimos 90 dias" />
      </div>

      {view === 'kanban' ? (
        <>
          <div className="relative mb-4 max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filtrar por produto, cliente ou nº" aria-label="Filtrar OPs" className="h-10 rounded-xl bg-card pl-9" />
          </div>
          {board.isLoading ? (
            <div className="grid gap-4 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-96" />)}</div>
          ) : (
            <Kanban ops={board.data?.data ?? []} onOpen={setViewId} onMove={(id, to) => mover.move(id, to)} pendingId={mover.pending} canWrite={canWrite} />
          )}
          <p className="mt-1 text-xs text-muted-foreground">A coluna “Concluída” mostra as OPs finalizadas nos últimos 14 dias. Histórico completo na visão em lista.</p>
        </>
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.data}
          total={list.data?.total}
          loading={list.isLoading}
          state={state}
          searchPlaceholder="Buscar por produto, cliente ou nº"
          filters={[
            { key: 'status', label: 'Status', options: PRODUCTION_STATUS.map((x) => ({ value: x, label: PRODUCTION_STATUS_META[x].label })) },
            { key: 'priority', label: 'Prioridade', options: PRIORITIES.map((x) => ({ value: x, label: PRIORITY_META[x].label })) },
            { key: 'responsibleId', label: 'Responsável', options: (employees.data ?? []).map((x) => ({ value: x.id, label: x.name })) },
            { key: 'late', label: 'Prazo', options: [{ value: '1', label: 'Atrasadas' }] },
          ]}
          onRowClick={(r) => setViewId(r.id)}
          empty={{ icon: Factory, title: 'Nenhuma ordem de produção', description: 'Crie OPs para estoque ou deixe que os pedidos aprovados gerem automaticamente.' }}
        />
      )}

      {s && s.productivity.length > 0 && (
        <Card className="mt-6">
          <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-success" /> Produtividade por responsável (90 dias)</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {s.productivity.map((p) => (
              <div key={p.name} className="grid grid-cols-[160px_1fr_auto] items-center gap-3 text-sm">
                <span className="truncate font-medium">{p.name}</span>
                <Progress value={(p.units / Math.max(...s.productivity.map((x) => x.units))) * 100} />
                <span className="tabular-nums text-muted-foreground">{p.units} un · {p.ops} OP(s)</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <OpSheet value={editing} onClose={() => setEditing(null)} />
      <OpDetailSheet id={viewId} onClose={() => setViewId(null)} onEdit={(op) => (setViewId(null), setEditing(op))} mover={mover} />
      {mover.dialog}
    </>
  );
}
