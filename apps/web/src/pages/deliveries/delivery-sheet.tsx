import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, CheckCircle2, ExternalLink, MapPin, MessageCircle, Navigation, PackageCheck, RotateCcw, Truck, XCircle } from 'lucide-react';
import { DELIVERY_STATUS_META, ORDER_STATUS_META, formatDateTime } from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { joinDateTime, mapsLink, splitDateTime } from '@/lib/datetime';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useOptions } from '@/hooks/use-options';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { Field, FormSection } from '@/components/form/field';
import { ImageUpload } from '@/components/form/image-upload';
import { waLink } from '../sales/customers';
import type { DeliveryRow } from './shared';

const INVALIDATE = ['deliveries', 'delivery', 'sales-orders', 'sales-order', 'fg-stock', 'products', 'installations'];

export function DeliverySheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: d } = useQuery({ queryKey: ['delivery', id], queryFn: () => get<DeliveryRow>(`/deliveries/${id}`), enabled: !!id });
  const t = useTenant();
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="lg" title={d ? `Entrega ${docNumber(t, 'delivery', d.number)}` : 'Entrega'} description={d ? `Pedido ${docNumber(t, 'order', d.salesOrder.number)} · ${d.salesOrder.customer.name}` : undefined}>
        {!d ? <div className="p-5"><Skeleton className="h-72" /></div> : <DeliveryBody key={d.id + d.status} d={d} onClose={onClose} />}
      </SheetContent>
    </Dialog>
  );
}

function DeliveryBody({ d, onClose }: { d: DeliveryRow; onClose: () => void }) {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('entregas', 'write');
  const drivers = useOptions<{ id: string; name: string; role: string }>('/employees/options');
  const [confirming, setConfirming] = useState<null | 'ENTREGUE' | 'FALHOU' | 'REAGENDADA'>(null);
  const open = !['ENTREGUE', 'CANCELADA'].includes(d.status);
  const ready = d.salesOrder.status === 'PRONTO';
  const dt = splitDateTime(d.scheduledAt);
  const form = useForm({ defaultValues: { date: dt.date, time: dt.time, driverId: d.driver?.id ?? '', vehicle: d.vehicle ?? '', address: d.address, notes: d.notes ?? '' } });
  const save = useApiMutation(
    (v: { date: string; time: string; driverId: string; vehicle: string; address: string; notes: string }) =>
      put(`/deliveries/${d.id}`, { address: v.address, scheduledAt: joinDateTime(v.date, v.time), driverId: v.driverId || null, vehicle: v.vehicle, notes: v.notes }),
    { success: 'Entrega atualizada.', invalidate: INVALIDATE },
  );
  const move = useApiMutation((status: string) => post(`/deliveries/${d.id}/status`, { status }), { success: 'Status atualizado.', invalidate: INVALIDATE });
  const wa = waLink(d.salesOrder.customer.whatsapp ?? d.salesOrder.customer.phone, `Olá! Aqui é da ${t.companyName}. Sua entrega do pedido ${docNumber(t, 'order', d.salesOrder.number)} está ${d.status === 'EM_ROTA' ? 'a caminho' : `agendada para ${formatDateTime(d.scheduledAt)}`}.`);

  return (
    <div className="space-y-6 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge value={d.status} meta={DELIVERY_STATUS_META} />
        <span className="text-xs text-muted-foreground">Pedido:</span>
        <StatusBadge value={d.salesOrder.status} meta={ORDER_STATUS_META} />
        <Link to={`/vendas/pedidos/${d.salesOrder.id}`} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Abrir pedido <ExternalLink className="h-3 w-3" /></Link>
      </div>

      {open && !ready && (
        <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>O pedido ainda não está pronto (produção em andamento). A saída para entrega fica liberada quando todos os itens estiverem no estoque de acabados.</p>
        </div>
      )}

      {/* ações rápidas: botões grandes para uso no celular */}
      {canWrite && open && (
        <div className="grid gap-2 sm:grid-cols-2">
          {['PENDENTE', 'AGENDADA', 'REAGENDADA'].includes(d.status) && <Button size="lg" disabled={!ready} loading={move.isPending} onClick={() => move.mutate('EM_ROTA')}><Navigation /> Saiu para entrega</Button>}
          {['AGENDADA', 'REAGENDADA', 'EM_ROTA', 'PENDENTE'].includes(d.status) && <Button size="lg" variant={d.status === 'EM_ROTA' ? 'default' : 'outline'} disabled={!ready} onClick={() => setConfirming('ENTREGUE')}><PackageCheck /> Confirmar entrega</Button>}
          {['AGENDADA', 'REAGENDADA', 'EM_ROTA'].includes(d.status) && <Button size="lg" variant="outline" onClick={() => setConfirming('FALHOU')}><XCircle /> Não foi possível entregar</Button>}
          {['FALHOU', 'AGENDADA', 'REAGENDADA'].includes(d.status) && <Button size="lg" variant="outline" onClick={() => setConfirming('REAGENDADA')}><RotateCcw /> Reagendar</Button>}
        </div>
      )}

      <section className="space-y-2 rounded-lg border p-4 text-sm">
        <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><p>{d.address}</p></div>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="sm" asChild><a href={mapsLink(d.address)} target="_blank" rel="noreferrer"><MapPin /> Abrir no mapa</a></Button>
          {wa && <Button variant="outline" size="sm" asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> Avisar cliente</a></Button>}
        </div>
      </section>

      <section>
        <h4 className="mb-2 text-sm font-semibold">Itens</h4>
        <ul className="divide-y rounded-lg border text-sm">
          {d.salesOrder.items.map((i) => (<li key={i.id} className="flex justify-between px-3 py-2"><span>{i.description}</span><span className="font-medium tabular-nums">{i.quantity} un</span></li>))}
        </ul>
      </section>

      {d.status === 'ENTREGUE' && (
        <section className="space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 text-sm dark:bg-emerald-400/5">
          <p className="flex items-center gap-2 font-medium text-success"><CheckCircle2 className="h-4 w-4" /> Entregue em {formatDateTime(d.deliveredAt)}</p>
          <p>Recebido por: <strong>{d.receivedBy}</strong></p>
          {d.driver && <p>Motorista: {d.driver.name}{d.vehicle && ` · ${d.vehicle}`}</p>}
          {d.proofPhotoUrl && <a href={d.proofPhotoUrl} target="_blank" rel="noreferrer"><img src={d.proofPhotoUrl} alt="Comprovante de entrega" className="mt-2 max-h-48 rounded-md border object-cover" /></a>}
        </section>
      )}

      {open && (
        <form onSubmit={form.handleSubmit((v) => save.mutate(v))}>
          <FormSection title="Agendamento">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Data" className="sm:col-span-2"><Input type="date" {...form.register('date')} disabled={!canWrite} /></Field>
              <Field label="Hora" className="sm:col-span-2"><Input type="time" step={900} {...form.register('time')} disabled={!canWrite} /></Field>
              <Field label="Motorista" className="sm:col-span-2">
                <NativeSelect {...form.register('driverId')} disabled={!canWrite}>
                  <option value="">A definir</option>
                  {drivers.data?.filter((e) => e.role === 'MOTORISTA' || e.id === d.driver?.id).map((e) => (<option key={e.id} value={e.id}>{e.name}</option>))}
                </NativeSelect>
              </Field>
              <Field label="Veículo" className="sm:col-span-2"><Input {...form.register('vehicle')} placeholder="Ex.: Caminhão 3/4 — ABC1D23" disabled={!canWrite} /></Field>
              <Field label="Endereço" className="sm:col-span-4"><Input {...form.register('address')} disabled={!canWrite} /></Field>
              <Field label="Observações" className="sm:col-span-4"><Textarea {...form.register('notes')} disabled={!canWrite} /></Field>
            </div>
            {canWrite && <div className="flex justify-end"><Button type="submit" variant="outline" loading={save.isPending}><CalendarClock /> Salvar agendamento</Button></div>}
          </FormSection>
        </form>
      )}
      {!open && d.notes && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{d.notes}</p>}
      <StatusDialog delivery={d} kind={confirming} onClose={(done) => { setConfirming(null); if (done && confirming === 'ENTREGUE') onClose(); }} />
    </div>
  );
}

function StatusDialog({ delivery, kind, onClose }: { delivery: DeliveryRow; kind: null | 'ENTREGUE' | 'FALHOU' | 'REAGENDADA'; onClose: (done: boolean) => void }) {
  const form = useForm({ defaultValues: { receivedBy: '', proofPhotoUrl: null as string | null, notes: '', date: '', time: '08:00' } });
  useEffect(() => form.reset(), [kind, form]);
  const m = useApiMutation(
    (v: { receivedBy: string; proofPhotoUrl: string | null; notes: string; date: string; time: string }) =>
      post(`/deliveries/${delivery.id}/status`, { status: kind, receivedBy: v.receivedBy, proofPhotoUrl: v.proofPhotoUrl, notes: v.notes, scheduledAt: joinDateTime(v.date, v.time) }),
    { success: kind === 'ENTREGUE' ? 'Entrega confirmada. Estoque baixado e pedido atualizado.' : kind === 'FALHOU' ? 'Tentativa registrada.' : 'Entrega reagendada.', invalidate: INVALIDATE, onSuccess: () => onClose(true), setError: form.setError },
  );
  const titles = { ENTREGUE: 'Confirmar entrega', FALHOU: 'Entrega não realizada', REAGENDADA: 'Reagendar entrega' };
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent title={kind ? titles[kind] : ''} description={kind === 'ENTREGUE' ? 'Os itens reservados saem do estoque de acabados.' : undefined}>
        <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          {kind === 'ENTREGUE' && (
            <>
              <Field label="Recebido por" required error={form.formState.errors.receivedBy?.message}><Input {...form.register('receivedBy')} placeholder="Nome de quem recebeu" autoFocus /></Field>
              <Field label="Foto do comprovante (opcional)"><ImageUpload value={form.watch('proofPhotoUrl')} onChange={(u) => form.setValue('proofPhotoUrl', u)} label="Tirar/enviar foto" /></Field>
            </>
          )}
          {kind === 'REAGENDADA' && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nova data" required error={form.formState.errors.date?.message}><Input type="date" {...form.register('date', { required: 'Informe a nova data' })} /></Field>
              <Field label="Hora"><Input type="time" step={900} {...form.register('time')} /></Field>
            </div>
          )}
          <Field label={kind === 'FALHOU' ? 'Motivo' : 'Observações'}><Textarea {...form.register('notes', kind === 'FALHOU' ? { required: 'Informe o motivo' } : {})} placeholder={kind === 'FALHOU' ? 'Ex.: cliente ausente, endereço não localizado…' : ''} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onClose(false)}>Voltar</Button>
            <Button type="submit" loading={m.isPending} variant={kind === 'FALHOU' ? 'destructive' : 'default'}>{kind === 'ENTREGUE' ? <><Truck /> Confirmar entrega</> : 'Salvar'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
