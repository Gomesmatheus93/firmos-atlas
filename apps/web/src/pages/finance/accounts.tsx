import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { Building2, Pencil, Plus, Wallet } from 'lucide-react';
import { formatCurrency } from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Skeleton, Switch } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { CategoriesManager } from './categories';
import { FINANCE_INVALIDATE } from './pay-dialog';
import type { Account } from './types';

export function AccountsTab() {
  const { can } = useAuth();
  const canWrite = can('financeiro', 'write');
  const q = useQuery({ queryKey: ['accounts'], queryFn: () => get<Account[]>('/finance/accounts') });
  const [edit, setEdit] = useState<Account | 'new' | null>(null);
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Contas bancárias e caixas</h3>{canWrite && <Button size="sm" onClick={() => setEdit('new')}><Plus /> Nova conta</Button>}</div>
        {q.isLoading ? <Skeleton className="h-40" /> : (
          <ul className="divide-y rounded-lg border">
            {q.data?.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-3 py-3 text-sm">
                {a.type === 'CAIXA' ? <Wallet className="h-5 w-5 text-muted-foreground" /> : <Building2 className="h-5 w-5 text-muted-foreground" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{a.name} {!a.active && <span className="text-xs text-muted-foreground">(inativa)</span>}</p>
                  <p className="text-xs text-muted-foreground">Inicial {formatCurrency(a.initialBalance)} · entradas {formatCurrency(a.inflow)} · saídas {formatCurrency(a.outflow)}</p>
                </div>
                <span className={`font-semibold tabular-nums ${a.balance < 0 ? 'text-destructive' : ''}`}>{formatCurrency(a.balance)}</span>
                {canWrite && <Button size="icon-sm" variant="ghost" aria-label={`Editar ${a.name}`} onClick={() => setEdit(a)}><Pencil /></Button>}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">Saldo = saldo inicial + recebimentos − pagamentos registrados na conta.</p>
      </Card>
      <CategoriesManager />
      <AccountDialog value={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function AccountDialog({ value, onClose }: { value: Account | 'new' | null; onClose: () => void }) {
  const a = value && value !== 'new' ? value : null;
  const form = useForm({ values: { name: a?.name ?? '', type: a?.type ?? 'BANCO', bankName: a?.bankName ?? '', initialBalance: a?.initialBalance ?? 0, active: a?.active ?? true } });
  const m = useApiMutation((v: Record<string, unknown>) => (a ? put(`/finance/accounts/${a.id}`, v) : post('/finance/accounts', v)), { success: 'Conta salva.', invalidate: FINANCE_INVALIDATE, onSuccess: onClose, setError: form.setError });
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={a ? 'Editar conta' : 'Nova conta'}>
        <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Nome" required error={form.formState.errors.name?.message}><Input {...form.register('name')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo"><NativeSelect {...form.register('type')}><option value="BANCO">Conta bancária</option><option value="CAIXA">Caixa</option></NativeSelect></Field>
            <Field label="Banco"><Input {...form.register('bankName')} /></Field>
            <Field label="Saldo inicial" prefix="R$"><Input type="number" step="0.01" {...form.register('initialBalance')} /></Field>
            <label className="flex items-end gap-2 pb-2 text-sm"><Switch checked={form.watch('active')} onCheckedChange={(c) => form.setValue('active', c)} /> Ativa</label>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button><Button type="submit" loading={m.isPending}>Salvar</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
