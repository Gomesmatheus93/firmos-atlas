import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { PRIORITIES, PRIORITY_META, formatQty, productionOrderSchema, toNumber } from '@atlas/shared';
import { post, put } from '@/lib/api';
import { useOptions } from '@/hooks/use-options';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useDebounced } from '@/hooks/use-list';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Field } from '@/components/form/field';
import type { OpRow, Shortage } from './shared';

type FormValues = z.input<typeof productionOrderSchema>;
interface ProductOption { id: string; sku: string; name: string; isCustom: boolean; heightCm: number | null; widthCm: number | null }

export function OpSheet({ value, onClose }: { value: OpRow | 'new' | null; onClose: () => void }) {
  const row = value && value !== 'new' ? value : null;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent title={row ? 'Editar ordem de produção' : 'Nova ordem de produção'} description="A matéria-prima é baixada conforme a ficha técnica quando a OP é iniciada." size="lg">
        {value && <OpForm key={row?.id ?? 'new'} row={row} onClose={onClose} />}
      </SheetContent>
    </Dialog>
  );
}

function OpForm({ row, onClose }: { row: OpRow | null; onClose: () => void }) {
  const products = useOptions<ProductOption>('/products/options');
  const employees = useOptions<{ id: string; name: string; role: string }>('/employees/options');
  const form = useForm<FormValues>({
    resolver: zodResolver(productionOrderSchema),
    defaultValues: row
      ? { productId: row.product.id, quantity: row.quantity, dueDate: row.dueDate?.slice(0, 10) ?? '', priority: row.priority, responsibleId: row.responsible?.id ?? '', notes: row.notes ?? '', customHeightCm: row.customHeightCm, customWidthCm: row.customWidthCm, salesOrderId: row.salesOrder?.id ?? null }
      : { productId: '', quantity: 1, dueDate: '', priority: 'NORMAL', responsibleId: '', notes: '', customHeightCm: null, customWidthCm: null },
  });
  const v = useWatch({ control: form.control });
  const product = products.data?.find((p) => p.id === v.productId);
  const reqKey = useDebounced({ productId: v.productId, quantity: toNumber(v.quantity), h: v.customHeightCm, w: v.customWidthCm }, 350);
  const reqs = useQuery({
    queryKey: ['op-requirements', reqKey],
    queryFn: () => post<Shortage[]>('/production-orders/requirements', { productId: reqKey.productId, quantity: reqKey.quantity, customHeightCm: reqKey.h || null, customWidthCm: reqKey.w || null }),
    enabled: !!reqKey.productId && reqKey.quantity > 0,
  });
  const started = !!row && row.status !== 'AGUARDANDO';
  const m = useApiMutation((b: FormValues) => (row ? put(`/production-orders/${row.id}`, b) : post('/production-orders', b)), {
    success: row ? 'OP atualizada.' : 'OP criada em “Aguardando início”.',
    invalidate: ['production-orders', 'production-order', 'production-stats'],
    onSuccess: onClose,
    setError: form.setError,
  });
  const e = form.formState.errors;
  const missing = reqs.data?.filter((r) => r.missing > 0) ?? [];

  return (
    <form className="flex h-full flex-col" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
      <div className="flex-1 space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Produto" required error={e.productId?.message} className="sm:col-span-2">
            <NativeSelect {...form.register('productId')} disabled={started}>
              <option value="">Selecione…</option>
              {products.data?.map((p) => (<option key={p.id} value={p.id}>{p.sku} — {p.name}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Quantidade" required suffix="un" error={e.quantity?.message}>
            <Input type="number" min={1} step={1} {...form.register('quantity')} disabled={started} />
          </Field>
        </div>
        {product?.isCustom && (
          <div className="grid gap-4 rounded-lg border border-violet-500/30 bg-violet-500/5 p-3 sm:grid-cols-2">
            <p className="text-xs text-muted-foreground sm:col-span-2">Produto sob medida — referência da ficha técnica: {product.heightCm ?? '?'} × {product.widthCm ?? '?'} cm. O consumo é proporcional à área.</p>
            <Field label="Altura" suffix="cm"><Input type="number" step="0.1" {...form.register('customHeightCm')} disabled={started} /></Field>
            <Field label="Largura" suffix="cm"><Input type="number" step="0.1" {...form.register('customWidthCm')} disabled={started} /></Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Prazo" error={e.dueDate?.message}><Input type="date" {...form.register('dueDate')} /></Field>
          <Field label="Prioridade">
            <NativeSelect {...form.register('priority')}>
              {PRIORITIES.map((p) => (<option key={p} value={p}>{PRIORITY_META[p].label}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Responsável">
            <NativeSelect {...form.register('responsibleId')}>
              <option value="">—</option>
              {employees.data?.map((x) => (<option key={x.id} value={x.id}>{x.name}</option>))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Observações"><Textarea {...form.register('notes')} placeholder="Detalhes de fabricação, medidas especiais, cliente…" /></Field>

        {v.productId && (
          <div className="rounded-lg border">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <p className="text-sm font-semibold">Matéria-prima necessária</p>
              {reqs.data && (missing.length ? (
                <span className="flex items-center gap-1 text-xs font-medium text-warning"><AlertTriangle className="h-3.5 w-3.5" /> Falta material</span>
              ) : (
                <span className="flex items-center gap-1 text-xs font-medium text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Estoque suficiente</span>
              ))}
            </div>
            {reqs.data?.length === 0 && <p className="p-3 text-sm text-muted-foreground">Este produto não tem ficha técnica: nada será baixado do estoque.</p>}
            <ul className="divide-y text-sm">
              {reqs.data?.map((r) => (
                <li key={r.materialId} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span>{r.name}</span>
                  <span className="tabular-nums">
                    {formatQty(r.required, r.unit)} <span className="text-muted-foreground">/ {formatQty(r.available, r.unit)} em estoque</span>
                    {r.missing > 0 && <span className="ml-2 font-semibold text-destructive">falta {formatQty(r.missing, r.unit)}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur">
        <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={m.isPending}>{row ? 'Salvar' : 'Criar OP'}</Button>
      </div>
    </form>
  );
}
