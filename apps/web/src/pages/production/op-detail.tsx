import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Ban, Check, Pencil, Trash2 } from 'lucide-react';
import { PRIORITY_META, PRODUCTION_STATUS_META, formatCurrency, formatDate, formatDateTime, formatQty, productionLossSchema } from '@atlas/shared';
import { get, patch, post } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useOptions } from '@/hooks/use-options';
import { Button } from '@/components/ui/button';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Input, NativeSelect } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { useConfirm } from '@/components/ui/confirm';
import { Field } from '@/components/form/field';
import { NEXT_STATUS, type OpRow, type Shortage, type useMoveOp } from './shared';
import type { MaterialOption } from '../purchases/purchase-form';
import { cn } from '@/lib/utils';

interface OpDetail extends OpRow {
  requirements: Shortage[];
  consumed: { id: string; quantity: number; unitCost: number; material: { name: string; unit: string }; type: string }[];
  losses: { id: string; quantity: number; reason: string; deducted: boolean; userName: string | null; createdAt: string; material: { name: string; unit: string } }[];
}

export function OpDetailSheet({ id, onClose, onEdit, mover }: { id: string | null; onClose: () => void; onEdit: (op: OpRow) => void; mover: ReturnType<typeof useMoveOp> }) {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('producao', 'write');
  const confirm = useConfirm();
  const { data: op } = useQuery({ queryKey: ['production-order', id], queryFn: () => get<OpDetail>(`/production-orders/${id}`), enabled: !!id });
  const toggle = useApiMutation((v: { stepId: string; done: boolean }) => patch(`/production-orders/${id}/steps/${v.stepId}`, { done: v.done }), { invalidate: ['production-order', 'production-orders'] });
  const next = op ? NEXT_STATUS[op.status] : undefined;
  const open = op && !['CONCLUIDA', 'CANCELADA'].includes(op.status);

  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        size="lg"
        title={op ? `OP ${docNumber(t, 'production', op.number)}` : 'Ordem de produção'}
        description={op ? `${op.quantity}× ${op.product.name}` : undefined}
        footer={
          op && canWrite && open && (
            <>
              <Button
                variant="ghost"
                className="mr-auto text-destructive"
                onClick={async () => {
                  if (await confirm({ title: 'Cancelar esta OP?', description: op.status === 'AGUARDANDO' ? 'Nenhuma matéria-prima foi baixada ainda.' : 'A matéria-prima já consumida NÃO volta ao estoque (registre-a como ajuste se reaproveitar).', destructive: true, confirmText: 'Cancelar OP', cancelText: 'Voltar' }))
                    mover.move(op.id, 'CANCELADA');
                }}
              >
                <Ban /> Cancelar OP
              </Button>
              <Button variant="outline" onClick={() => onEdit(op)}><Pencil /> Editar</Button>
              {op.status === 'EM_PRODUCAO' && <Button variant="outline" onClick={() => mover.move(op.id, 'CONCLUIDA')} loading={mover.pending === op.id}>Concluir direto</Button>}
              {next && <Button onClick={() => mover.move(op.id, next.to)} loading={mover.pending === op.id}>{next.label}</Button>}
            </>
          )
        }
      >
        {!op ? (
          <div className="space-y-3 p-5"><Skeleton className="h-24" /><Skeleton className="h-48" /></div>
        ) : (
          <div className="space-y-6 p-5">
            <div className="grid grid-cols-2 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">Status</p><StatusBadge value={op.status} meta={PRODUCTION_STATUS_META} /></div>
              <div><p className="text-xs text-muted-foreground">Prioridade</p><Badge tone={PRIORITY_META[op.priority].tone}>{PRIORITY_META[op.priority].label}</Badge></div>
              <div><p className="text-xs text-muted-foreground">Prazo</p><p className="font-medium">{formatDate(op.dueDate)}</p></div>
              <div><p className="text-xs text-muted-foreground">Responsável</p><p className="font-medium">{op.responsible?.name ?? '—'}</p></div>
              <div><p className="text-xs text-muted-foreground">Início</p><p className="font-medium">{formatDateTime(op.startedAt)}</p></div>
              <div><p className="text-xs text-muted-foreground">Conclusão</p><p className="font-medium">{formatDateTime(op.finishedAt)}</p></div>
              <div><p className="text-xs text-muted-foreground">Custo de material</p><p className="font-medium">{formatCurrency(op.materialCost)}</p></div>
              <div><p className="text-xs text-muted-foreground">Origem</p><p className="font-medium">{op.salesOrder ? `Pedido ${docNumber(t, 'order', op.salesOrder.number)}` : 'Para estoque'}</p></div>
              {op.customHeightCm && <div className="col-span-2"><p className="text-xs text-muted-foreground">Sob medida</p><p className="font-medium">{op.customHeightCm} × {op.customWidthCm} cm</p></div>}
              {op.notes && <div className="col-span-full"><p className="text-xs text-muted-foreground">Observações</p><p className="whitespace-pre-wrap">{op.notes}</p></div>}
            </div>

            <section>
              <h4 className="mb-2 text-sm font-semibold">Etapas</h4>
              <ul className="divide-y rounded-lg border">
                {op.steps.map((s) => (
                  <li key={s.id}>
                    <label className={cn('flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2.5', (!canWrite || op.status === 'AGUARDANDO' || !open) && 'cursor-not-allowed opacity-70')}>
                      <Checkbox checked={s.done} disabled={!canWrite || op.status === 'AGUARDANDO' || !open || toggle.isPending} onCheckedChange={(v) => toggle.mutate({ stepId: s.id, done: !!v })} className="h-5 w-5" />
                      <span className={cn('flex-1 text-sm font-medium', s.done && 'text-muted-foreground line-through')}>{s.position}. {s.name}</span>
                      {s.done && <span className="text-right text-xs text-muted-foreground">{s.doneByName}<br />{formatDateTime(s.doneAt)}</span>}
                    </label>
                  </li>
                ))}
              </ul>
              {op.status === 'AGUARDANDO' && <p className="mt-2 text-xs text-muted-foreground">Inicie a produção para marcar as etapas.</p>}
            </section>

            <section>
              <h4 className="mb-2 text-sm font-semibold">{op.status === 'AGUARDANDO' ? 'Matéria-prima necessária' : 'Matéria-prima consumida'}</h4>
              <ul className="divide-y rounded-lg border text-sm">
                {op.status === 'AGUARDANDO'
                  ? op.requirements.map((r) => (
                      <li key={r.materialId} className="flex justify-between gap-2 px-3 py-2">
                        <span>{r.name}</span>
                        <span className="tabular-nums">{formatQty(r.required, r.unit)}{r.missing > 0 && <span className="ml-2 font-semibold text-destructive">falta {formatQty(r.missing, r.unit)}</span>}</span>
                      </li>
                    ))
                  : op.consumed.filter((c) => c.type === 'SAIDA_PRODUCAO').map((c) => (
                      <li key={c.id} className="flex justify-between gap-2 px-3 py-2">
                        <span>{c.material.name}</span>
                        <span className="tabular-nums">{formatQty(-c.quantity, c.material.unit)} · {formatCurrency(-c.quantity * c.unitCost)}</span>
                      </li>
                    ))}
                {((op.status === 'AGUARDANDO' && !op.requirements.length) || (op.status !== 'AGUARDANDO' && !op.consumed.length)) && <li className="px-3 py-3 text-muted-foreground">Nenhum material (produto sem ficha técnica).</li>}
              </ul>
            </section>

            <LossSection op={op} canWrite={canWrite && op.status !== 'AGUARDANDO' && op.status !== 'CANCELADA'} />
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}

type LossValues = z.input<typeof productionLossSchema>;
function LossSection({ op, canWrite }: { op: OpDetail; canWrite: boolean }) {
  const materials = useOptions<MaterialOption>('/materials/options');
  const form = useForm<LossValues>({ resolver: zodResolver(productionLossSchema), defaultValues: { materialId: op.requirements[0]?.materialId ?? '', quantity: 0, reason: '', deductStock: true } });
  const m = useApiMutation((v: LossValues) => post(`/production-orders/${op.id}/losses`, v), {
    success: 'Perda registrada.',
    invalidate: ['production-order', 'raw-stock'],
    onSuccess: () => form.reset({ ...form.getValues(), quantity: 0, reason: '' }),
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <section>
      <h4 className="mb-2 text-sm font-semibold">Perdas e refugo</h4>
      {op.losses.length > 0 && (
        <ul className="mb-3 divide-y rounded-lg border text-sm">
          {op.losses.map((l) => (
            <li key={l.id} className="flex items-start justify-between gap-2 px-3 py-2">
              <span><span className="font-medium">{l.material.name}</span> — {l.reason}<br /><span className="text-xs text-muted-foreground">{l.userName} · {formatDateTime(l.createdAt)}{!l.deducted && ' · sem baixa no estoque'}</span></span>
              <span className="flex items-center gap-1 font-medium tabular-nums text-destructive"><Trash2 className="h-3.5 w-3.5" /> {formatQty(l.quantity, l.material.unit)}</span>
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <form className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-6" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Material" error={e.materialId?.message} className="sm:col-span-2">
            <NativeSelect {...form.register('materialId')}>
              <option value="">Selecione…</option>
              {materials.data?.map((x) => (<option key={x.id} value={x.id}>{x.name}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Quantidade" error={e.quantity?.message}><Input type="number" step="0.001" {...form.register('quantity')} /></Field>
          <Field label="Motivo" error={e.reason?.message} className="sm:col-span-3"><Input {...form.register('reason')} placeholder="Ex.: nó solto, rachadura" /></Field>
          <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-4">
            <Checkbox checked={form.watch('deductStock')} onCheckedChange={(v) => form.setValue('deductStock', !!v)} /> Baixar a quantidade perdida do estoque de matéria-prima
          </label>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" size="sm" variant="outline" loading={m.isPending}><Check /> Registrar perda</Button>
          </div>
        </form>
      ) : (
        op.losses.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma perda registrada.</p>
      )}
    </section>
  );
}
