import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { addDays, format } from 'date-fns';
import { CalendarDays, CalendarX2, CheckCircle2, Hammer, List, PauseCircle, Play, Plus } from 'lucide-react';
import { INSTALLATION_STATUS, INSTALLATION_STATUS_META, formatDateTime } from '@atlas/shared';
import { get, post } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { joinDateTime } from '@/lib/datetime';
import type { Paginated } from '@/lib/types';
import { useList, useListState } from '@/hooks/use-list';
import { useOptions } from '@/hooks/use-options';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { PageHeader } from '@/components/layout/page-header';
import { DataTable } from '@/components/data/data-table';
import { Stat } from '@/components/data/stat';
import { WeekCalendar, weekStart } from '@/components/data/week-calendar';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Progress, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { ConflictWarning, InstallationSheet, TeamPicker, useConflicts } from './installation-sheet';
import type { InstallationRow } from './shared';

interface Stats { pending: number; week: number; running: number; issues: number; monthDone: number }

export default function InstallationsPage() {
  const t = useTenant();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'agenda';
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const stats = useQuery({ queryKey: ['installations', 'stats'], queryFn: () => get<Stats>('/installations/stats') });
  const title = t.vertical.labels.modules.instalacoes;
  const setTab = (aba: string, extra: Record<string, string> = {}) => setParams({ aba, ...extra }, { replace: true });

  useEffect(() => {
    const id = params.get('id');
    if (id) {
      setSelected(id);
      params.delete('id');
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  return (
    <>
      <PageHeader
        title={title}
        description="Agenda da equipe, checklist, fotos antes/depois e aceite do cliente. O sistema avisa quando um instalador já está ocupado no horário."
        breadcrumbs={[{ label: 'Serviços' }, { label: title }]}
        actions={can('instalacoes', 'write') && <Button onClick={() => setCreating(true)}><Plus /> Nova instalação</Button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="A agendar" value={stats.data?.pending ?? 0} icon={CalendarX2} tone={stats.data?.pending ? 'warning' : 'default'} loading={stats.isLoading} onClick={() => setTab('lista', { f: 'PENDENTE' })} />
        <Stat label="Próximos 7 dias" value={stats.data?.week ?? 0} icon={CalendarDays} loading={stats.isLoading} onClick={() => setTab('agenda')} />
        <Stat label="Em andamento" value={stats.data?.running ?? 0} icon={Play} loading={stats.isLoading} onClick={() => setTab('lista', { f: 'EM_ANDAMENTO' })} />
        <Stat label="Com pendência" value={stats.data?.issues ?? 0} icon={PauseCircle} tone={stats.data?.issues ? 'danger' : 'default'} loading={stats.isLoading} onClick={() => setTab('lista', { f: 'PENDENCIA' })} />
        <Stat label="Concluídas no mês" value={stats.data?.monthDone ?? 0} icon={CheckCircle2} tone="success" loading={stats.isLoading} />
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v)}>
        <TabsList>
          <TabsTrigger value="agenda"><CalendarDays /> Agenda</TabsTrigger>
          <TabsTrigger value="lista"><List /> Lista</TabsTrigger>
        </TabsList>
        <TabsContent value="agenda"><Agenda onSelect={setSelected} /></TabsContent>
        <TabsContent value="lista"><InstallationsList key={params.get('f') ?? ''} initialStatus={params.get('f') ?? 'ABERTAS'} onSelect={setSelected} /></TabsContent>
      </Tabs>
      <InstallationSheet id={selected} onClose={() => setSelected(null)} />
      <NewInstallationDialog open={creating} onClose={() => setCreating(false)} onCreated={setSelected} />
    </>
  );
}

function Agenda({ onSelect }: { onSelect: (id: string) => void }) {
  const t = useTenant();
  const [start, setStart] = useState(() => weekStart(new Date()));
  const from = format(start, 'yyyy-MM-dd');
  const to = format(addDays(start, 6), 'yyyy-MM-dd');
  const week = useQuery({ queryKey: ['installations', 'week', from], queryFn: () => get<Paginated<InstallationRow>>('/installations', { from, to, pageSize: 300 }) });
  const unscheduled = useQuery({ queryKey: ['installations', 'unscheduled'], queryFn: () => get<Paginated<InstallationRow>>('/installations', { unscheduled: '1', status: 'ABERTAS', pageSize: 50 }) });
  const events = (week.data?.data ?? [])
    .filter((i) => i.scheduledAt && i.status !== 'CANCELADA')
    .map((i) => ({
      id: i.id,
      at: new Date(i.scheduledAt!),
      title: i.salesOrder.customer.name,
      subtitle: i.installers.map((x) => x.name.split(' ')[0]).join(', ') || 'Equipe a definir',
      meta: `${docNumber(t, 'installation', i.number)} · ${i.durationHours} h`,
      tone: INSTALLATION_STATUS_META[i.status].tone,
      statusLabel: INSTALLATION_STATUS_META[i.status].label,
      warning: i.status !== 'CONCLUIDA' && i.salesOrder.hasDelivery && !['ENTREGUE', 'CONCLUIDO'].includes(i.salesOrder.status),
    }));
  return (
    <div className="space-y-4">
      {!!unscheduled.data?.data.length && (
        <div className="card-surface p-3">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarX2 className="h-4 w-4 text-warning" /> A agendar ({unscheduled.data.data.length})</p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.data.data.map((i) => (
              <button key={i.id} type="button" onClick={() => onSelect(i.id)} className="rounded-md border bg-card px-3 py-2 text-left text-xs hover:shadow-lift focus-ring">
                <span className="font-mono">{docNumber(t, 'installation', i.number)}</span> · <span className="font-medium">{i.salesOrder.customer.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <WeekCalendar start={start} onStartChange={setStart} events={events} loading={week.isLoading} onSelect={onSelect} />
      <p className="text-xs text-muted-foreground">Cartões com contorno âmbar: a entrega do pedido ainda não foi confirmada.</p>
    </div>
  );
}

function InstallationsList({ initialStatus, onSelect }: { initialStatus: string; onSelect: (id: string) => void }) {
  const t = useTenant();
  const state = useListState({ filters: { status: initialStatus } });
  const { data, isLoading } = useList<InstallationRow>('installations', '/installations', state);
  const team = useOptions<{ id: string; name: string; role: string }>('/employees/options');
  const columns: ColumnDef<InstallationRow, unknown>[] = [
    { accessorKey: 'number', header: 'Nº', size: 90, cell: ({ row }) => <span className="font-mono text-xs font-medium">{docNumber(t, 'installation', row.original.number)}</span> },
    { accessorKey: 'scheduledAt', header: 'Agendada para', cell: ({ row }) => (row.original.scheduledAt ? formatDateTime(row.original.scheduledAt) : <span className="text-warning">A agendar</span>) },
    {
      id: 'customer',
      header: 'Cliente / obra',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="max-w-[380px]">
          <p className="truncate font-medium">{row.original.salesOrder.customer.name} <span className="font-mono text-xs font-normal text-muted-foreground">· {docNumber(t, 'order', row.original.salesOrder.number)}</span></p>
          <p className="truncate text-xs text-muted-foreground">{row.original.address}</p>
        </div>
      ),
    },
    { id: 'team', header: 'Equipe', enableSorting: false, cell: ({ row }) => row.original.installers.map((x) => x.name).join(', ') || '—' },
    {
      id: 'checklist',
      header: 'Checklist',
      enableSorting: false,
      cell: ({ row }) => {
        const c = row.original.checklist;
        const d = c.filter((x) => x.done).length;
        return <div className="flex w-28 items-center gap-2"><Progress value={c.length ? (d / c.length) * 100 : 0} className="h-1.5" /><span className="text-xs tabular-nums text-muted-foreground">{d}/{c.length}</span></div>;
      },
    },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge value={row.original.status} meta={INSTALLATION_STATUS_META} /> },
  ];
  return (
    <DataTable
      columns={columns}
      data={data?.data}
      total={data?.total}
      loading={isLoading}
      state={state}
      searchPlaceholder="Buscar por nº, cliente ou endereço"
      filters={[
        { key: 'status', label: 'Status', allLabel: 'todos', options: [{ value: 'ABERTAS', label: 'Em aberto' }, ...INSTALLATION_STATUS.map((s) => ({ value: s, label: INSTALLATION_STATUS_META[s].label }))] },
        { key: 'installerId', label: 'Instalador', options: (team.data ?? []).filter((e) => ['INSTALADOR', 'AJUDANTE'].includes(e.role)).map((e) => ({ value: e.id, label: e.name })) },
      ]}
      dateRange
      onRowClick={(r) => onSelect(r.id)}
      empty={{ icon: Hammer, title: 'Nenhuma instalação', description: 'Instalações são criadas na aprovação de pedidos com instalação.' }}
    />
  );
}

function NewInstallationDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const t = useTenant();
  const orders = useOptions<{ id: string; number: number; status: string; customer: { name: string }; deliveryAddress: { street: string; number: string | null; city: string } | null }>('/sales-orders/options', 'sales-orders-options', open);
  const form = useForm({ defaultValues: { salesOrderId: '', address: '', date: '', time: '08:00', durationHours: 4, installerIds: [] as string[], ignoreConflicts: false } });
  const v = useWatch({ control: form.control });
  const at = joinDateTime(v.date ?? '', v.time ?? '');
  const conflicts = useConflicts(at, Number(v.durationHours) || 4, v.installerIds ?? []);
  const m = useApiMutation(
    (x: typeof v) => post<{ id: string }>('/installations', { salesOrderId: x.salesOrderId, address: x.address, scheduledAt: at, durationHours: Number(x.durationHours), installerIds: x.installerIds, ignoreConflicts: x.ignoreConflicts }),
    { success: 'Instalação criada.', invalidate: ['installations', 'sales-orders', 'sales-order'], onSuccess: (r) => (form.reset(), onClose(), onCreated(r.id)) },
  );
  const pick = (id: string) => {
    const a = orders.data?.find((x) => x.id === id)?.deliveryAddress;
    if (a) form.setValue('address', `${a.street}${a.number ? `, ${a.number}` : ''} — ${a.city}`);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg" title="Nova instalação" description="Para pedidos aprovados sem instalação em aberto.">
        <form className="space-y-4" onSubmit={form.handleSubmit((x) => m.mutate(x))}>
          <Field label="Pedido" required error={form.formState.errors.salesOrderId?.message}>
            <NativeSelect {...form.register('salesOrderId', { required: 'Selecione o pedido', onChange: (e) => pick(e.target.value) })}>
              <option value="">Selecione…</option>
              {orders.data?.map((o) => (<option key={o.id} value={o.id}>{docNumber(t, 'order', o.number)} — {o.customer.name}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Endereço da obra" required error={form.formState.errors.address?.message}><Input {...form.register('address', { required: 'Informe o endereço' })} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Data"><Input type="date" {...form.register('date')} /></Field>
            <Field label="Início"><Input type="time" step={900} {...form.register('time')} /></Field>
            <Field label="Duração" suffix="h"><Input type="number" step="0.5" min={0.5} {...form.register('durationHours')} /></Field>
          </div>
          <Field label="Equipe"><TeamPicker value={v.installerIds ?? []} onChange={(ids) => form.setValue('installerIds', ids)} /></Field>
          <ConflictWarning conflicts={conflicts.data} ignore={!!v.ignoreConflicts} onIgnore={(b) => form.setValue('ignoreConflicts', b)} />
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending} disabled={!!conflicts.data?.length && !v.ignoreConflicts}>Criar instalação</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
