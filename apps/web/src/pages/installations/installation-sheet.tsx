import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, Camera, CheckCircle2, ClipboardCheck, ExternalLink, ImagePlus, Loader2, MapPin, MessageCircle, PauseCircle, Play, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { EMPLOYEE_ROLE_LABELS, INSTALLATION_STATUS_META, ORDER_STATUS_META, formatDateTime, type EmployeeRole } from '@atlas/shared';
import { get, patch, put, uploadFile } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { joinDateTime, mapsLink, splitDateTime } from '@/lib/datetime';
import { errorMessage, useApiMutation } from '@/hooks/use-api-mutation';
import { useOptions } from '@/hooks/use-options';
import { useDebounced } from '@/hooks/use-list';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, DialogContent, SheetContent } from '@/components/ui/dialog';
import { Checkbox, Progress, Skeleton } from '@/components/ui/misc';
import { Field, FormSection } from '@/components/form/field';
import { waLink } from '../sales/customers';
import type { Conflict, InstallationRow } from './shared';

const INVALIDATE = ['installations', 'installation', 'sales-orders', 'sales-order', 'fg-stock', 'deliveries'];

export function InstallationSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const t = useTenant();
  const { data: i } = useQuery({ queryKey: ['installation', id], queryFn: () => get<InstallationRow>(`/installations/${id}`), enabled: !!id });
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="lg" title={i ? `Instalação ${docNumber(t, 'installation', i.number)}` : 'Instalação'} description={i ? `Pedido ${docNumber(t, 'order', i.salesOrder.number)} · ${i.salesOrder.customer.name}` : undefined}>
        {!i ? <div className="p-5"><Skeleton className="h-72" /></div> : <Body key={i.id + i.status} i={i} />}
      </SheetContent>
    </Dialog>
  );
}

export function useConflicts(scheduledAt: string | null, durationHours: number, installerIds: string[], excludeId?: string) {
  const key = useDebounced(JSON.stringify([scheduledAt, durationHours, installerIds, excludeId]), 300);
  return useQuery({
    queryKey: ['installations', 'conflicts', key],
    queryFn: () => get<Conflict[]>('/installations/conflicts', { scheduledAt: scheduledAt ?? undefined, durationHours, installerIds: installerIds.join(','), excludeId }),
    enabled: !!scheduledAt && installerIds.length > 0,
  });
}

export function TeamPicker({ value, onChange, disabled }: { value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const team = useOptions<{ id: string; name: string; role: EmployeeRole }>('/employees/options');
  const list = (team.data ?? []).filter((e) => ['INSTALADOR', 'AJUDANTE', 'MARCENEIRO'].includes(e.role) || value.includes(e.id));
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {list.map((e) => (
        <label key={e.id} className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary/50 has-[:checked]:bg-brand-50 dark:has-[:checked]:bg-brand-400/10">
          <Checkbox disabled={disabled} checked={value.includes(e.id)} onCheckedChange={(c) => onChange(c ? [...value, e.id] : value.filter((x) => x !== e.id))} />
          <span className="font-medium">{e.name}</span>
          <span className="ml-auto text-xs text-muted-foreground">{EMPLOYEE_ROLE_LABELS[e.role]}</span>
        </label>
      ))}
      {!list.length && <p className="text-sm text-muted-foreground">Cadastre instaladores em Configurações → Funcionários.</p>}
    </div>
  );
}

export function ConflictWarning({ conflicts, ignore, onIgnore }: { conflicts: Conflict[] | undefined; ignore: boolean; onIgnore: (v: boolean) => void }) {
  const t = useTenant();
  if (!conflicts?.length) return null;
  return (
    <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200" role="alert">
      <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Conflito de agenda</p>
      <ul className="list-disc space-y-0.5 pl-5 text-xs">
        {conflicts.map((c) => (<li key={c.id}>{c.installers.join(', ')} em {docNumber(t, 'installation', c.number)} ({c.customer}) — {formatDateTime(c.scheduledAt)}, {c.durationHours} h</li>))}
      </ul>
      <label className="flex items-center gap-2 text-xs font-medium"><Checkbox checked={ignore} onCheckedChange={(v) => onIgnore(!!v)} /> Agendar mesmo assim</label>
    </div>
  );
}

function Body({ i }: { i: InstallationRow }) {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('instalacoes', 'write');
  const open = !['CONCLUIDA', 'CANCELADA'].includes(i.status);
  const [checklist, setChecklist] = useState(i.checklist);
  const [dialog, setDialog] = useState<null | 'CONCLUIDA' | 'PENDENCIA'>(null);
  const done = checklist.filter((c) => c.done).length;
  const p = useApiMutation((b: Record<string, unknown>) => patch(`/installations/${i.id}`, b), { invalidate: INVALIDATE });
  const status = useApiMutation((b: Record<string, unknown>) => patch(`/installations/${i.id}`, b), { success: 'Status atualizado.', invalidate: INVALIDATE });
  const toggle = (idx: number, v: boolean) => {
    const next = checklist.map((c, j) => (j === idx ? { ...c, done: v } : c));
    setChecklist(next);
    p.mutate({ checklist: next });
  };
  const o = i.salesOrder;
  const waitingDelivery = open && o.hasDelivery && !['ENTREGUE', 'CONCLUIDO'].includes(o.status);
  const wa = waLink(o.customer.whatsapp ?? o.customer.phone, `Olá! Aqui é da ${t.companyName}. A instalação do seu pedido ${docNumber(t, 'order', o.number)} está agendada para ${formatDateTime(i.scheduledAt)}.`);

  return (
    <div className="space-y-6 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge value={i.status} meta={INSTALLATION_STATUS_META} />
        <span className="text-xs text-muted-foreground">Pedido:</span>
        <StatusBadge value={o.status} meta={ORDER_STATUS_META} />
        <Link to={`/vendas/pedidos/${o.id}`} className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Abrir pedido <ExternalLink className="h-3 w-3" /></Link>
      </div>
      {waitingDelivery && (
        <div className="flex gap-2 rounded-lg border border-amber-500/30 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <p>A entrega deste pedido ainda não foi confirmada. A instalação só pode ser concluída depois dela.</p>
        </div>
      )}
      {i.status === 'PENDENCIA' && i.notes && (
        <div className="flex gap-2 rounded-lg border border-red-500/30 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-400/10 dark:text-red-200"><PauseCircle className="mt-0.5 h-4 w-4 shrink-0" /><p className="whitespace-pre-wrap">{i.notes}</p></div>
      )}

      {canWrite && open && (
        <div className="grid gap-2 sm:grid-cols-2">
          {['PENDENTE', 'AGENDADA', 'PENDENCIA'].includes(i.status) && <Button size="lg" disabled={waitingDelivery} loading={status.isPending} onClick={() => status.mutate({ status: 'EM_ANDAMENTO' })}><Play /> {i.status === 'PENDENCIA' ? 'Retomar instalação' : 'Iniciar instalação'}</Button>}
          {['EM_ANDAMENTO', 'PENDENCIA'].includes(i.status) && <Button size="lg" onClick={() => setDialog('CONCLUIDA')}><CheckCircle2 /> Concluir com aceite</Button>}
          {i.status === 'EM_ANDAMENTO' && <Button size="lg" variant="outline" onClick={() => setDialog('PENDENCIA')}><PauseCircle /> Registrar pendência</Button>}
        </div>
      )}

      <section className="space-y-2 rounded-lg border p-4 text-sm">
        <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><p>{i.address}</p></div>
        {i.scheduledAt && <p className="text-muted-foreground">{formatDateTime(i.scheduledAt)} · {i.durationHours} h · equipe: {i.installers.map((x) => x.name).join(', ') || 'a definir'}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="sm" asChild><a href={mapsLink(i.address)} target="_blank" rel="noreferrer"><MapPin /> Abrir no mapa</a></Button>
          {wa && <Button variant="outline" size="sm" asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> Avisar cliente</a></Button>}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="flex items-center gap-2 text-sm font-semibold"><ClipboardCheck className="h-4 w-4" /> Checklist</h4>
          <span className="text-xs text-muted-foreground">{done}/{checklist.length}</span>
        </div>
        <Progress value={checklist.length ? (done / checklist.length) * 100 : 0} className="mb-2 h-1.5" />
        <ul className="divide-y rounded-lg border">
          {checklist.map((c, idx) => (
            <li key={c.label}>
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
                <Checkbox checked={c.done} disabled={!canWrite || !open} onCheckedChange={(v) => toggle(idx, !!v)} />
                <span className={c.done ? 'text-muted-foreground line-through' : ''}>{c.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Photos title="Fotos antes" urls={i.photosBefore} editable={canWrite && open} onChange={(urls) => p.mutate({ photosBefore: urls })} />
        <Photos title="Fotos depois" urls={i.photosAfter} editable={canWrite && open} onChange={(urls) => p.mutate({ photosAfter: urls })} />
      </div>

      {i.status === 'CONCLUIDA' && (
        <section className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-4 text-sm dark:bg-emerald-400/5">
          <p className="flex items-center gap-2 font-medium text-success"><CheckCircle2 className="h-4 w-4" /> Concluída em {formatDateTime(i.completedAt)}</p>
          <p className="mt-1">Aceite do cliente: <strong>{i.acceptedByName}</strong> em {formatDateTime(i.acceptedAt)}</p>
        </section>
      )}

      {open && <ScheduleForm i={i} canWrite={canWrite} />}
      <StatusDialog i={i} kind={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}

function Photos({ title, urls, editable, onChange }: { title: string; urls: string[]; editable: boolean; onChange: (u: string[]) => void }) {
  return (
    <section>
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Camera className="h-4 w-4" /> {title}</h4>
      <div className="grid grid-cols-3 gap-2">
        {urls.map((u) => (
          <div key={u} className="group relative aspect-square overflow-hidden rounded-md border">
            <a href={u} target="_blank" rel="noreferrer"><img src={u} alt={title} className="h-full w-full object-cover" /></a>
            {editable && (
              <button type="button" onClick={() => onChange(urls.filter((x) => x !== u))} className="absolute right-1 top-1 rounded bg-black/60 p-1 text-white opacity-0 transition-opacity focus-ring group-hover:opacity-100 focus:opacity-100" aria-label="Remover foto">
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
        {editable && urls.length < 9 && <AddPhotoTile onAdd={(u) => onChange([...urls, u])} />}
        {!editable && !urls.length && <p className="col-span-3 text-xs text-muted-foreground">Sem fotos.</p>}
      </div>
    </section>
  );
}

function AddPhotoTile({ onAdd }: { onAdd: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast.error('Arquivo muito grande (máximo 5 MB).');
    setBusy(true);
    try {
      onAdd(await uploadFile(f));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-within:ring-2 focus-within:ring-ring">
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
      {busy ? 'Enviando…' : 'Foto'}
      <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} disabled={busy} />
    </label>
  );
}

function ScheduleForm({ i, canWrite }: { i: InstallationRow; canWrite: boolean }) {
  const dt = splitDateTime(i.scheduledAt);
  const form = useForm({ defaultValues: { date: dt.date, time: dt.time, durationHours: i.durationHours, installerIds: i.installers.map((x) => x.id), address: i.address, notes: i.status === 'PENDENCIA' ? '' : (i.notes ?? ''), ignoreConflicts: false } });
  const v = useWatch({ control: form.control });
  const at = joinDateTime(v.date ?? '', v.time ?? '');
  const conflicts = useConflicts(at, Number(v.durationHours) || 4, v.installerIds ?? [], i.id);
  const save = useApiMutation(
    (x: typeof v) => put(`/installations/${i.id}`, { address: x.address, scheduledAt: at, durationHours: Number(x.durationHours), installerIds: x.installerIds, notes: x.notes || (i.status === 'PENDENCIA' ? i.notes : ''), ignoreConflicts: x.ignoreConflicts }),
    { success: 'Agendamento salvo.', invalidate: INVALIDATE },
  );
  return (
    <form onSubmit={form.handleSubmit((x) => save.mutate(x))}>
      <FormSection title="Agendamento e equipe">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Data"><Input type="date" {...form.register('date')} disabled={!canWrite} /></Field>
          <Field label="Início"><Input type="time" step={900} {...form.register('time')} disabled={!canWrite} /></Field>
          <Field label="Duração" suffix="h"><Input type="number" step="0.5" min={0.5} {...form.register('durationHours')} disabled={!canWrite} /></Field>
          <Field label="Endereço da obra" className="sm:col-span-3"><Input {...form.register('address')} disabled={!canWrite} /></Field>
        </div>
        <Field label="Equipe"><TeamPicker value={v.installerIds ?? []} onChange={(ids) => form.setValue('installerIds', ids)} disabled={!canWrite} /></Field>
        <ConflictWarning conflicts={conflicts.data} ignore={!!v.ignoreConflicts} onIgnore={(b) => form.setValue('ignoreConflicts', b)} />
        {i.status !== 'PENDENCIA' && <Field label="Observações"><Textarea {...form.register('notes')} disabled={!canWrite} /></Field>}
        {canWrite && <div className="flex justify-end"><Button type="submit" variant="outline" loading={save.isPending} disabled={!!conflicts.data?.length && !v.ignoreConflicts}><CalendarClock /> Salvar agendamento</Button></div>}
      </FormSection>
    </form>
  );
}

function StatusDialog({ i, kind, onClose }: { i: InstallationRow; kind: null | 'CONCLUIDA' | 'PENDENCIA'; onClose: () => void }) {
  const form = useForm({ defaultValues: { acceptedByName: i.acceptedByName ?? '', customerAccepted: i.customerAccepted, notes: '' } });
  const m = useApiMutation(
    (v: { acceptedByName: string; customerAccepted: boolean; notes: string }) =>
      patch(`/installations/${i.id}`, kind === 'CONCLUIDA' ? { status: 'CONCLUIDA', acceptedByName: v.acceptedByName, customerAccepted: v.customerAccepted } : { status: 'PENDENCIA', notes: v.notes }),
    { success: kind === 'CONCLUIDA' ? 'Instalação concluída com aceite do cliente.' : 'Pendência registrada.', invalidate: INVALIDATE, onSuccess: onClose },
  );
  const accepted = useWatch({ control: form.control, name: 'customerAccepted' });
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={kind === 'CONCLUIDA' ? 'Concluir instalação' : 'Registrar pendência'} description={kind === 'CONCLUIDA' ? 'É preciso concluir todo o checklist e registrar o aceite do cliente.' : 'Descreva o que ficou pendente; a instalação poderá ser reagendada.'}>
        <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          {kind === 'CONCLUIDA' ? (
            <>
              <Field label="Nome de quem aprovou o serviço" required error={form.formState.errors.acceptedByName?.message}><Input autoFocus {...form.register('acceptedByName', { required: 'Informe o nome' })} /></Field>
              <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                <Checkbox checked={accepted} onCheckedChange={(v) => form.setValue('customerAccepted', !!v)} />
                <span>O cliente conferiu e aprovou a instalação.</span>
              </label>
            </>
          ) : (
            <Field label="Pendência" required error={form.formState.errors.notes?.message}><Textarea autoFocus {...form.register('notes', { required: 'Descreva a pendência' })} placeholder="Ex.: faltou fechadura; retorno após chegada da peça." /></Field>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
            <Button type="submit" loading={m.isPending} disabled={kind === 'CONCLUIDA' && !accepted}>{kind === 'CONCLUIDA' ? 'Concluir' : 'Registrar'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
