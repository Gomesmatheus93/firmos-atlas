import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { formatCurrency, formatDate, isoDate, round2, toNumber } from '@atlas/shared';
import { get, post } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useDebounced } from '@/hooks/use-list';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/form/field';
import type { Account, TitleRow } from './types';

export const FINANCE_INVALIDATE = ['titles', 'title', 'finance', 'accounts', 'sales-order', 'customers', 'customer'];

interface V { date: string; accountId: string; amount: number | string; fine: number | string; interest: number | string; discount: number | string; method: string; notes: string }

export function PayDialog({ title, onClose }: { title: TitleRow | null; onClose: () => void }) {
  return (
    <Dialog open={!!title} onOpenChange={(o) => !o && onClose()}>
      {title && (
        <DialogContent title={title.kind === 'RECEBER' ? 'Registrar recebimento' : 'Registrar pagamento'} description={`${title.description} · vence ${formatDate(title.dueDate)}`}>
          <PayForm key={title.id} title={title} onClose={onClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}

function PayForm({ title, onClose }: { title: TitleRow; onClose: () => void }) {
  const t = useTenant();
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: () => get<Account[]>('/finance/accounts') });
  const remaining = round2(title.amount - title.paidAmount);
  const form = useForm<V>({ defaultValues: { date: isoDate(), accountId: '', amount: remaining, fine: 0, interest: 0, discount: 0, method: title.paymentMethod ?? t.settings.paymentMethods[0] ?? '', notes: '' } });
  const v = useWatch({ control: form.control });
  const amount = toNumber(v.amount);
  const key = useDebounced(`${v.date}|${amount}`, 300);
  const charges = useQuery({
    queryKey: ['title', title.id, 'charges', key],
    queryFn: () => get<{ days: number; fine: number; interest: number }>(`/titles/${title.id}/charges`, { date: v.date, amount }),
    enabled: !!v.date,
  });
  useEffect(() => {
    if (!form.getValues('accountId') && accounts.data?.length) form.setValue('accountId', (accounts.data.find((a) => a.type === 'BANCO' && a.active) ?? accounts.data[0]!).id);
  }, [accounts.data, form]);
  useEffect(() => {
    if (charges.data) {
      form.setValue('fine', charges.data.fine);
      form.setValue('interest', charges.data.interest);
    }
  }, [charges.data, form]);
  const total = round2(amount + toNumber(v.fine) + toNumber(v.interest) - toNumber(v.discount));
  const m = useApiMutation((x: V) => post(`/titles/${title.id}/pay`, x), {
    success: (r: unknown) => ((r as { status: string }).status === 'PAGO' ? 'Título quitado.' : 'Pagamento parcial registrado.'),
    invalidate: FINANCE_INVALIDATE,
    onSuccess: onClose,
    setError: form.setError,
  });
  const late = charges.data?.days ?? 0;
  return (
    <form className="space-y-4" onSubmit={form.handleSubmit((x) => m.mutate(x))}>
      <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted/50 p-3 text-sm">
        <div><p className="text-xs text-muted-foreground">Valor do título</p><p className="font-semibold tabular-nums">{formatCurrency(title.amount)}</p></div>
        <div><p className="text-xs text-muted-foreground">Saldo</p><p className="font-semibold tabular-nums">{formatCurrency(remaining)}</p></div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Data"><Input type="date" {...form.register('date')} /></Field>
        <Field label="Conta / caixa" error={form.formState.errors.accountId?.message}>
          <NativeSelect {...form.register('accountId')}>
            {accounts.data?.filter((a) => a.active).map((a) => (<option key={a.id} value={a.id}>{a.name}</option>))}
          </NativeSelect>
        </Field>
        <Field label="Valor abatido do título" prefix="R$" hint={amount < remaining ? 'Pagamento parcial' : 'Quita o título'} error={form.formState.errors.amount?.message} className="col-span-2">
          <Input type="number" step="0.01" min={0.01} max={remaining} {...form.register('amount')} />
        </Field>
        <Field label="Multa" prefix="R$" hint={late ? `Sugerida: ${t.settings.finance.lateFeePercent}%` : undefined}><Input type="number" step="0.01" min={0} {...form.register('fine')} /></Field>
        <Field label="Juros" prefix="R$" hint={late ? `${late} dia(s) de atraso · ${t.settings.finance.interestMonthlyPercent}% a.m.` : undefined}><Input type="number" step="0.01" min={0} {...form.register('interest')} /></Field>
        <Field label="Desconto" prefix="R$"><Input type="number" step="0.01" min={0} {...form.register('discount')} /></Field>
        <Field label="Forma"><NativeSelect {...form.register('method')}>{t.settings.paymentMethods.map((p) => (<option key={p}>{p}</option>))}</NativeSelect></Field>
        <Field label="Observações" className="col-span-2"><Textarea rows={2} {...form.register('notes')} /></Field>
      </div>
      <div className="flex items-center justify-between gap-3 border-t pt-3">
        <p className="text-sm text-muted-foreground">{title.kind === 'RECEBER' ? 'Entra no caixa' : 'Sai do caixa'}: <strong className="text-base text-foreground tabular-nums">{formatCurrency(total)}</strong></p>
        <div className="flex gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Confirmar</Button></div>
      </div>
    </form>
  );
}
