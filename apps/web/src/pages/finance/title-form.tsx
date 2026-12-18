import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { formatCurrency, isoDate, toNumber } from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useOptions } from '@/hooks/use-options';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { useCategories } from './categories';
import { FINANCE_INVALIDATE } from './pay-dialog';
import type { Account, Kind, TitleRow } from './types';

interface V {
  kind: Kind;
  description: string;
  customerId: string;
  supplierId: string;
  categoryId: string;
  documentNumber: string;
  costCenter: string;
  issueDate: string;
  dueDate: string;
  amount: number | string;
  paymentMethod: string;
  notes: string;
  repeatMonths: number | string;
  paid: boolean;
  payAccountId: string;
  payDate: string;
}

export function TitleFormSheet({ open, kind, initial, onClose }: { open: boolean; kind: Kind; initial?: TitleRow | null; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="md" title={initial ? 'Editar título' : 'Novo lançamento'} description={initial ? initial.description : 'Despesa ou receita avulsa, única ou recorrente (mensal).'}>
        {open && <TitleForm key={initial?.id ?? kind} kind={initial?.kind ?? kind} initial={initial ?? undefined} onClose={onClose} />}
      </SheetContent>
    </Dialog>
  );
}

function TitleForm({ kind, initial, onClose }: { kind: Kind; initial?: TitleRow; onClose: () => void }) {
  const t = useTenant();
  const cats = useCategories();
  const customers = useOptions<{ id: string; name: string }>('/customers/options');
  const suppliers = useOptions<{ id: string; name: string }>('/suppliers/options');
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: () => get<Account[]>('/finance/accounts') });
  const today = isoDate();
  const form = useForm<V>({
    defaultValues: {
      kind,
      description: initial?.description ?? '',
      customerId: initial?.customer?.id ?? '',
      supplierId: initial?.supplier?.id ?? '',
      categoryId: initial?.categoryId ?? '',
      documentNumber: initial?.documentNumber ?? '',
      costCenter: initial?.costCenter ?? '',
      issueDate: initial?.issueDate.slice(0, 10) ?? today,
      dueDate: initial?.dueDate.slice(0, 10) ?? today,
      amount: initial?.amount ?? '',
      paymentMethod: initial?.paymentMethod ?? t.settings.paymentMethods[0] ?? '',
      notes: initial?.notes ?? '',
      repeatMonths: 1,
      paid: false,
      payAccountId: '',
      payDate: today,
    },
  });
  const v = useWatch({ control: form.control });
  useEffect(() => {
    if (!form.getValues('payAccountId') && accounts.data?.length) form.setValue('payAccountId', accounts.data.find((a) => a.type === 'BANCO')?.id ?? accounts.data[0]!.id);
  }, [accounts.data, form]);
  const m = useApiMutation(
    (x: V) =>
      initial
        ? put(`/titles/${initial.id}`, { description: x.description, categoryId: x.categoryId || null, costCenter: x.costCenter, documentNumber: x.documentNumber, dueDate: x.dueDate, amount: x.amount, paymentMethod: x.paymentMethod, notes: x.notes })
        : post('/titles', {
            kind: x.kind,
            description: x.description,
            customerId: x.kind === 'RECEBER' ? x.customerId || null : null,
            supplierId: x.kind === 'PAGAR' ? x.supplierId || null : null,
            categoryId: x.categoryId || null,
            documentNumber: x.documentNumber,
            costCenter: x.costCenter,
            issueDate: x.issueDate,
            dueDate: x.dueDate,
            amount: x.amount,
            paymentMethod: x.paymentMethod,
            notes: x.notes,
            repeatMonths: x.repeatMonths,
            payNow: x.paid ? { accountId: x.payAccountId, date: x.payDate } : null,
          }),
    { success: initial ? 'Título atualizado.' : 'Lançamento registrado.', invalidate: FINANCE_INVALIDATE, onSuccess: onClose, setError: form.setError },
  );
  const e = form.formState.errors;
  const rec = v.kind === 'RECEBER';
  const months = Math.max(1, toNumber(v.repeatMonths));
  const locked = !!(initial?.salesOrder || initial?.purchase);
  return (
    <form className="flex h-full flex-col" onSubmit={form.handleSubmit((x) => m.mutate(x))}>
      <div className="flex-1 space-y-4 p-5">
        {!initial && (
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
            {(['PAGAR', 'RECEBER'] as Kind[]).map((k) => (
              <button key={k} type="button" onClick={() => form.setValue('kind', k)} className={`rounded-md py-1.5 text-sm font-medium focus-ring ${v.kind === k ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}>{k === 'PAGAR' ? 'Despesa (a pagar)' : 'Receita (a receber)'}</button>
            ))}
          </div>
        )}
        <Field label="Descrição" required error={e.description?.message}><Input {...form.register('description')} placeholder={rec ? 'Ex.: Venda de sobras de madeira' : 'Ex.: Conta de energia'} /></Field>
        <div className="grid grid-cols-2 gap-3">
          {!initial && (rec ? (
            <Field label="Cliente (opcional)" className="col-span-2"><NativeSelect {...form.register('customerId')}><option value="">—</option>{customers.data?.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}</NativeSelect></Field>
          ) : (
            <Field label="Fornecedor (opcional)" className="col-span-2"><NativeSelect {...form.register('supplierId')}><option value="">—</option>{suppliers.data?.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}</NativeSelect></Field>
          ))}
          <Field label="Categoria" className="col-span-2">
            <NativeSelect {...form.register('categoryId')}>
              <option value="">Sem categoria</option>
              {cats.data?.filter((c) => c.type === (rec ? 'RECEITA' : 'DESPESA')).map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
            </NativeSelect>
          </Field>
          <Field label="Valor" prefix="R$" required error={e.amount?.message} hint={locked ? 'Definido pelo pedido/compra de origem' : undefined}><Input type="number" step="0.01" min={0.01} {...form.register('amount')} disabled={locked} /></Field>
          <Field label="Vencimento" required error={e.dueDate?.message}><Input type="date" {...form.register('dueDate')} /></Field>
          {!initial && <Field label="Emissão"><Input type="date" {...form.register('issueDate')} /></Field>}
          <Field label="Forma de pagamento"><NativeSelect {...form.register('paymentMethod')}>{t.settings.paymentMethods.map((p) => (<option key={p}>{p}</option>))}</NativeSelect></Field>
          <Field label="Nº do documento"><Input {...form.register('documentNumber')} placeholder="NF, boleto…" /></Field>
          <Field label="Centro de custo"><Input {...form.register('costCenter')} placeholder="Ex.: Fábrica, Frota" /></Field>
          {!initial && <Field label="Repetir por" suffix="meses" hint={months > 1 ? `${months} lançamentos mensais` : 'Lançamento único'}><Input type="number" min={1} max={60} {...form.register('repeatMonths')} /></Field>}
        </div>
        {!initial && (
          <div className="space-y-3 rounded-lg border p-3">
            <label className="flex items-center justify-between gap-3 text-sm font-medium">{rec ? 'Já recebido' : 'Já pago'}{months > 1 && <span className="text-xs font-normal text-muted-foreground">(somente o 1º mês)</span>}<Switch checked={!!v.paid} onCheckedChange={(c) => form.setValue('paid', c)} /></label>
            {v.paid && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Conta / caixa"><NativeSelect {...form.register('payAccountId')}>{accounts.data?.filter((a) => a.active).map((a) => (<option key={a.id} value={a.id}>{a.name}</option>))}</NativeSelect></Field>
                <Field label="Data"><Input type="date" {...form.register('payDate')} /></Field>
              </div>
            )}
          </div>
        )}
        <Field label="Observações"><Textarea {...form.register('notes')} /></Field>
      </div>
      <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur">
        <span className="text-sm text-muted-foreground">{months > 1 ? `${months}× ${formatCurrency(toNumber(v.amount))}` : formatCurrency(toNumber(v.amount))}</span>
        <div className="flex gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>{initial ? 'Salvar' : 'Lançar'}</Button></div>
      </div>
    </form>
  );
}
