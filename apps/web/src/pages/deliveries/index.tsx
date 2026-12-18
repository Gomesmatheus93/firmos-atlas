import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { addDays, format } from 'date-fns';
import { AlertTriangle, CalendarDays, CalendarX2, CheckCircle2, List, Navigation, Plus, Truck } from 'lucide-react';
import { DELIVERY_STATUS, DELIVERY_STATUS_META, formatDate, formatDateTime } from '@atlas/shared';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { DeliverySheet } from './delivery-sheet';
import type { DeliveryRow } from './shared';

interface Stats { pending: number; today: number; route: number; failed: number; monthDone: number }

export default function DeliveriesPage() {
  const t = useTenant();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'agenda';
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const stats = useQuery({ queryKey: ['deliveries', 'stats'], queryFn: () => get<Stats>('/deliveries/stats') });
  const title = t.vertical.labels.modules.entregas;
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
        description="Agenda de entregas, motorista e veículo. Confirmar a entrega dá baixa no estoque de acabados e atualiza o pedido."
        breadcrumbs={[{ label: 'Serviços' }, { label: title }]}
        actions={can('entregas', 'write') && <Button onClick={() => setCreating(true)}><Plus /> Nova entrega</Button>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="A agendar" value={stats.data?.pending ?? 0} icon={CalendarX2} tone={stats.data?.pending ? 'warning' : 'default'} loading={stats.isLoading} onClick={() => setTab('lista', { f: 'PENDENTE' })} />
        <Stat label="Hoje" value={stats.data?.today ?? 0} icon={CalendarDays} loading={stats.isLoading} onClick={() => setTab('agenda')} />
        <Stat label="Em rota" value={stats.data?.route ?? 0} icon={Navigation} loading={stats.isLoading} onClick={() => setTab('lista', { f: 'EM_ROTA' })} />
        <Stat label="Não realizadas" value={stats.data?.failed ?? 0} icon={AlertTriangle} tone={stats.data?.failed ? 'danger' : 'default'} hint="Precisam ser reagendadas" loading={stats.isLoading} onClick={() => setTab('lista', { f: 'FALHOU' })} />
        <Stat label="Entregues no mês" value={stats.data?.monthDone ?? 0} icon={CheckCircle2} tone="success" loading={stats.isLoading} />
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v)}>
        <TabsList>
          <TabsTrigger value="agenda"><CalendarDays /> Agenda</TabsTrigger>
          <TabsTrigger value="lista"><List /> Lista</TabsTrigger>
        </TabsList>
        <TabsContent value="agenda"><Agenda onSelect={setSelected} /></TabsContent>
        <TabsContent value="lista"><DeliveriesList key={params.get('f') ?? ''} initialStatus={params.get('f') ?? 'ABERTAS'} onSelect={setSelected} /></TabsContent>
      </Tabs>
      <DeliverySheet id={selected} onClose={() => setSelected(null)} />
      <NewDeliveryDialog open={creating} onClose={() => setCreating(false)} onCreated={setSelected} />
    </>
  );
}

function Agenda({ onSelect }: { onSelect: (id: string) => void }) {
  const t = useTenant();
  const [start, setStart] = useState(() => weekStart(new Date()));
  const from = format(start, 'yyyy-MM-dd');
  const to = format(addDays(start, 6), 'yyyy-MM-dd');
  const week = useQuery({ queryKey: ['deliveries', 'week', from], queryFn: () => get<Paginated<DeliveryRow>>('/deliveries', { from, to, pageSize: 300 }) });
  const unscheduled = useQuery({ queryKey: ['deliveries', 'unscheduled'], queryFn: () => get<Paginated<DeliveryRow>>('/deliveries', { unscheduled: '1', status: 'ABERTAS', pageSize: 50 }) });
  const events = (week.data?.data ?? [])
    .filter((d) => d.scheduledAt && d.status !== 'CANCELADA')
    .map((d) => ({
      id: d.id,
      at: new Date(d.scheduledAt!),
      title: d.salesOrder.customer.name,
      subtitle: d.address,
      meta: `${docNumber(t, 'delivery', d.number)}${d.driver ? ` · ${d.driver.name}` : ' · sem motorista'}`,
      tone: DELIVERY_STATUS_META[d.status].tone,
      statusLabel: DELIVERY_STATUS_META[d.status].label,
      warning: !['ENTREGUE'].includes(d.status) && d.salesOrder.status !== 'PRONTO',
    }));
  return (
    <div className="space-y-4">
      {!!unscheduled.data?.data.length && (
        <div className="card-surface p-3">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><CalendarX2 className="h-4 w-4 text-warning" /> A agendar ({unscheduled.data.data.length})</p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.data.data.map((d) => (
              <button key={d.id} type="button" onClick={() => onSelect(d.id)} className="rounded-md border bg-card px-3 py-2 text-left text-xs hover:shadow-lift focus-ring">
                <span className="font-mono">{docNumber(t, 'delivery', d.number)}</span> · <span className="font-medium">{d.salesOrder.customer.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <WeekCalendar start={start} onStartChange={setStart} events={events} loading={week.isLoading} onSelect={onSelect} />
      <p className="text-xs text-muted-foreground">Cartões com contorno âmbar: o pedido ainda não está pronto (produção em andamento).</p>
    </div>
  );
}

function DeliveriesList({ initialStatus, onSelect }: { initialStatus: string; onSelect: (id: string) => void }) {
  const t = useTenant();
  const state = useListState({ filters: { status: initialStatus } });
  const { data, isLoading } = useList<DeliveryRow>('deliveries', '/deliveries', state);
  const drivers = useOptions<{ id: string; name: string; role: string }>('/employees/options');
  const columns: ColumnDef<DeliveryRow, unknown>[] = [
    { accessorKey: 'number', header: 'Nº', size: 90, cell: ({ row }) => <span className="font-mono text-xs font-medium">{docNumber(t, 'delivery', row.original.number)}</span> },
    { accessorKey: 'scheduledAt', header: 'Agendada para', cell: ({ row }) => (row.original.scheduledAt ? formatDateTime(row.original.scheduledAt) : <span className="text-warning">A agendar</span>) },
    {
      id: 'customer',
      header: 'Cliente / endereço',
      enableSorting: false,
      cell: ({ row }) => (
        <div className="max-w-[420px]">
          <p className="truncate font-medium">{row.original.salesOrder.customer.name} <span className="font-mono text-xs font-normal text-muted-foreground">· {docNumber(t, 'order', row.original.salesOrder.number)}</span></p>
          <p className="truncate text-xs text-muted-foreground">{row.original.address}</p>
        </div>
      ),
    },
    { id: 'driver', header: 'Motorista', enableSorting: false, cell: ({ row }) => row.original.driver?.name ?? '—' },
    { id: 'done', header: 'Entregue em', enableSorting: false, cell: ({ row }) => (row.original.deliveredAt ? `${formatDate(row.original.deliveredAt)} · ${row.original.receivedBy ?? ''}` : '—') },
    { accessorKey: 'status', header: 'Status', cell: ({ row }) => <StatusBadge value={row.original.status} meta={DELIVERY_STATUS_META} /> },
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
        { key: 'status', label: 'Status', allLabel: 'todos', options: [{ value: 'ABERTAS', label: 'Em aberto' }, ...DELIVERY_STATUS.map((s) => ({ value: s, label: DELIVERY_STATUS_META[s].label }))] },
        { key: 'driverId', label: 'Motorista', options: (drivers.data ?? []).filter((e) => e.role === 'MOTORISTA').map((e) => ({ value: e.id, label: e.name })) },
      ]}
      dateRange
      onRowClick={(r) => onSelect(r.id)}
      empty={{ icon: Truck, title: 'Nenhuma entrega', description: 'Entregas são criadas automaticamente na aprovação de pedidos com entrega.' }}
    />
  );
}

function NewDeliveryDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const t = useTenant();
  const orders = useOptions<{ id: string; number: number; status: string; customer: { name: string }; deliveryAddress: { street: string; number: string | null; city: string } | null }>('/sales-orders/options', 'sales-orders-options', open);
  const drivers = useOptions<{ id: string; name: string; role: string }>('/employees/options');
  const form = useForm({ defaultValues: { salesOrderId: '', address: '', date: '', time: '08:00', driverId: '', vehicle: '' } });
  const m = useApiMutation(
    (v: { salesOrderId: string; address: string; date: string; time: string; driverId: string; vehicle: string }) =>
      post<{ id: string }>('/deliveries', { salesOrderId: v.salesOrderId, address: v.address, scheduledAt: joinDateTime(v.date, v.time), driverId: v.driverId || null, vehicle: v.vehicle }),
    { success: 'Entrega criada.', invalidate: ['deliveries', 'sales-orders', 'sales-order'], onSuccess: (r) => (form.reset(), onClose(), onCreated(r.id)), setError: form.setError },
  );
  const pick = (id: string) => {
    const o = orders.data?.find((x) => x.id === id);
    const a = o?.deliveryAddress;
    if (a) form.setValue('address', `${a.street}${a.number ? `, ${a.number}` : ''} — ${a.city}`);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Nova entrega" description="Para pedidos aprovados sem entrega em aberto (ex.: cliente que ia retirar e pediu entrega).">
        <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Pedido" required error={form.formState.errors.salesOrderId?.message}>
            <NativeSelect {...form.register('salesOrderId', { required: 'Selecione o pedido', onChange: (e) => pick(e.target.value) })}>
              <option value="">Selecione…</option>
              {orders.data?.filter((o) => o.status !== 'ENTREGUE').map((o) => (<option key={o.id} value={o.id}>{docNumber(t, 'order', o.number)} — {o.customer.name}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Endereço" required error={form.formState.errors.address?.message}><Input {...form.register('address', { required: 'Informe o endereço' })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data"><Input type="date" {...form.register('date')} /></Field>
            <Field label="Hora"><Input type="time" step={900} {...form.register('time')} /></Field>
            <Field label="Motorista">
              <NativeSelect {...form.register('driverId')}>
                <option value="">A definir</option>
                {drivers.data?.filter((e) => e.role === 'MOTORISTA').map((e) => (<option key={e.id} value={e.id}>{e.name}</option>))}
              </NativeSelect>
            </Field>
            <Field label="Veículo"><Input {...form.register('vehicle')} /></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Criar entrega</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
