import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { z } from 'zod';
import { MapPin, MessageCircle, Pencil, Plus, ShoppingCart, Trash2, UserRound, Users } from 'lucide-react';
import { ORDER_STATUS_META, customerSchema, formatCurrency, formatDate, formatDocument, formatPhone, onlyDigits, type OrderStatus } from '@atlas/shared';
import { del, get, post, put } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { useConfirm } from '@/components/ui/confirm';
import { Field, FormSection } from '@/components/form/field';

export interface CustomerRow {
  id: string;
  type: 'PF' | 'PJ';
  name: string;
  tradeName: string | null;
  document: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  city: string | null;
  totalBought: number;
  orders: number;
  lastOrder: string | null;
  openBalance: number;
}

interface Address { id: string; label: string; street: string; number: string | null; complement: string | null; district: string | null; city: string; state: string | null; zip: string | null; isDefault: boolean }
interface CustomerDetail extends Omit<CustomerRow, 'city' | 'orders' | 'lastOrder'> {
  notes: string | null;
  addresses: Address[];
  orders: { id: string; number: number; issueDate: string; status: OrderStatus; total: number }[];
  titles: { id: string; dueDate: string; amount: number; paidAmount: number; description: string }[];
}

export const waLink = (phone: string | null | undefined, text: string) => {
  const d = onlyDigits(phone);
  if (!d) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(text)}`;
};

export function CustomersTab() {
  const { can } = useAuth();
  const canWrite = can('vendas', 'write');
  const [params, setParams] = useSearchParams();
  const state = useListState({ sort: 'name', dir: 'asc' });
  const { data, isLoading } = useList<CustomerRow>('customers', '/customers', state);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const confirm = useConfirm();
  const remove = useApiMutation((id: string) => del(`/customers/${id}`), { success: 'Cliente excluído.', invalidate: ['customers', 'options'] });

  useEffect(() => {
    if (params.get('novo') === 'cliente' && canWrite) {
      setEditing('new');
      params.delete('novo');
      setParams(params, { replace: true });
    }
    const c = params.get('cliente');
    if (c) {
      setViewing(c);
      params.delete('cliente');
      setParams(params, { replace: true });
    }
  }, [params, setParams, canWrite]);

  const columns: ColumnDef<CustomerRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Cliente',
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700 dark:bg-brand-400/15 dark:text-brand-200">{row.original.type}</div>
          <div className="min-w-0">
            <p className="truncate font-medium">{row.original.name}</p>
            <p className="text-xs text-muted-foreground">{formatDocument(row.original.document) || 'Sem documento'}</p>
          </div>
        </div>
      ),
    },
    { id: 'contact', header: 'Contato', enableSorting: false, cell: ({ row }) => <div className="text-sm">{formatPhone(row.original.whatsapp ?? row.original.phone) || '—'}<p className="text-xs text-muted-foreground">{row.original.email}</p></div> },
    { accessorKey: 'city', header: 'Cidade', enableSorting: false, cell: ({ row }) => row.original.city ?? '—' },
    { accessorKey: 'orders', header: 'Pedidos', enableSorting: false, meta: { align: 'right' } },
    { accessorKey: 'totalBought', header: 'Total comprado', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.totalBought) },
    { accessorKey: 'openBalance', header: 'Em aberto', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => (row.original.openBalance > 0 ? <span className="font-medium text-warning">{formatCurrency(row.original.openBalance)}</span> : '—') },
    { accessorKey: 'lastOrder', header: 'Última compra', enableSorting: false, cell: ({ row }) => formatDate(row.original.lastOrder) },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) => (
        <RowActions
          actions={[
            { label: 'Ver ficha', icon: UserRound, onSelect: () => setViewing(row.original.id) },
            { label: 'Editar', icon: Pencil, hidden: !canWrite, onSelect: () => setEditing(row.original.id) },
            {
              label: 'Excluir',
              icon: Trash2,
              destructive: true,
              hidden: !canWrite,
              onSelect: async () => {
                if (await confirm({ title: `Excluir ${row.original.name}?`, description: 'O histórico de pedidos e financeiro é mantido.', destructive: true, confirmText: 'Excluir' })) remove.mutate(row.original.id);
              },
            },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        data={data?.data}
        total={data?.total}
        loading={isLoading}
        state={state}
        searchPlaceholder="Buscar por nome, CPF/CNPJ, telefone ou e-mail"
        filters={[{ key: 'type', label: 'Tipo', options: [{ value: 'PF', label: 'Pessoa física' }, { value: 'PJ', label: 'Pessoa jurídica' }] }]}
        onRowClick={(r) => setViewing(r.id)}
        toolbar={canWrite && <Button onClick={() => setEditing('new')}><Plus /> Novo cliente</Button>}
        empty={{ icon: Users, title: 'Nenhum cliente cadastrado', description: 'Cadastre clientes com endereços de entrega e de obra.', action: canWrite && <Button onClick={() => setEditing('new')}><Plus /> Cadastrar cliente</Button> }}
      />
      <CustomerSheet value={editing} onClose={() => setEditing(null)} />
      <CustomerDetailSheet id={viewing} onClose={() => setViewing(null)} onEdit={(id) => (setViewing(null), setEditing(id))} />
    </>
  );
}

type FormValues = z.input<typeof customerSchema>;
const emptyAddress = (isDefault = false): FormValues['addresses'] extends (infer A)[] | undefined ? A : never => ({ label: isDefault ? 'Principal' : 'Obra', street: '', number: '', complement: '', district: '', city: '', state: '', zip: '', isDefault });

export function CustomerSheet({ value, onClose, onCreated }: { value: string | 'new' | null; onClose: () => void; onCreated?: (id: string) => void }) {
  const id = value && value !== 'new' ? value : null;
  const detail = useQuery({ queryKey: ['customer', id], queryFn: () => get<CustomerDetail>(`/customers/${id}`), enabled: !!id });
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="lg" title={id ? 'Editar cliente' : 'Novo cliente'}>
        {id && !detail.data ? <div className="p-5"><Skeleton className="h-64" /></div> : <CustomerForm key={id ?? 'new'} initial={detail.data} onClose={onClose} onCreated={onCreated} />}
      </SheetContent>
    </Dialog>
  );
}

function CustomerForm({ initial, onClose, onCreated }: { initial?: CustomerDetail; onClose: () => void; onCreated?: (id: string) => void }) {
  const form = useForm<FormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: initial
      ? {
          type: initial.type,
          name: initial.name,
          tradeName: initial.tradeName ?? '',
          document: formatDocument(initial.document),
          phone: initial.phone ?? '',
          whatsapp: initial.whatsapp ?? '',
          email: initial.email ?? '',
          notes: initial.notes ?? '',
          addresses: initial.addresses.map((a) => ({ ...a, number: a.number ?? '', complement: a.complement ?? '', district: a.district ?? '', state: a.state ?? '', zip: a.zip ?? '' })),
        }
      : { type: 'PF', name: '', tradeName: '', document: '', phone: '', whatsapp: '', email: '', notes: '', addresses: [emptyAddress(true)] },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'addresses' });
  const type = form.watch('type');
  const m = useApiMutation((v: FormValues) => (initial ? put<{ id: string }>(`/customers/${initial.id}`, v) : post<{ id: string }>('/customers', v)), {
    success: initial ? 'Cliente atualizado.' : 'Cliente cadastrado.',
    invalidate: ['customers', 'customer', 'options'],
    onSuccess: (r) => {
      if (!initial) onCreated?.(r.id);
      onClose();
    },
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <form className="flex h-full flex-col" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
      <div className="flex-1 space-y-8 p-5">
        <FormSection title="Dados do cliente">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Tipo">
              <NativeSelect {...form.register('type')}>
                <option value="PF">Pessoa física</option>
                <option value="PJ">Pessoa jurídica</option>
              </NativeSelect>
            </Field>
            <Field label={type === 'PJ' ? 'Razão social' : 'Nome completo'} required error={e.name?.message} className="sm:col-span-2"><Input {...form.register('name')} /></Field>
            <Field label={type === 'PJ' ? 'CNPJ' : 'CPF'} error={e.document?.message} hint="Validado automaticamente"><Input {...form.register('document')} inputMode="numeric" /></Field>
            {type === 'PJ' && <Field label="Nome fantasia" className="sm:col-span-2"><Input {...form.register('tradeName')} /></Field>}
            <Field label="Telefone" error={e.phone?.message}><Input {...form.register('phone')} inputMode="tel" /></Field>
            <Field label="WhatsApp" error={e.whatsapp?.message}><Input {...form.register('whatsapp')} inputMode="tel" placeholder="(00) 00000-0000" /></Field>
            <Field label="E-mail" error={e.email?.message} className={type === 'PJ' ? 'sm:col-span-1' : 'sm:col-span-1'}><Input type="email" {...form.register('email')} /></Field>
          </div>
        </FormSection>
        <FormSection title="Endereços" description="Cadastre o endereço principal e os de obra/entrega.">
          <div className="space-y-3">
            {fields.map((f, idx) => {
              const ae = e.addresses?.[idx];
              return (
                <div key={f.id} className="grid gap-3 rounded-lg border bg-muted/20 p-3 sm:grid-cols-6">
                  <Field label="Identificação" error={ae?.label?.message} className="sm:col-span-2"><Input {...form.register(`addresses.${idx}.label`)} placeholder="Obra, Residência…" /></Field>
                  <Field label="CEP" className="sm:col-span-1"><Input {...form.register(`addresses.${idx}.zip`)} inputMode="numeric" /></Field>
                  <div className="flex items-end justify-between gap-2 sm:col-span-3">
                    <Controller
                      control={form.control}
                      name={`addresses.${idx}.isDefault`}
                      render={({ field }) => (
                        <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
                          <Checkbox
                            checked={!!field.value}
                            onCheckedChange={(v) => {
                              if (v) form.getValues('addresses')?.forEach((_, j) => form.setValue(`addresses.${j}.isDefault`, j === idx));
                              else field.onChange(false);
                            }}
                          />
                          Principal
                        </label>
                      )}
                    />
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(idx)} aria-label="Remover endereço"><Trash2 /></Button>
                  </div>
                  <Field label="Logradouro" error={ae?.street?.message} className="sm:col-span-4"><Input {...form.register(`addresses.${idx}.street`)} /></Field>
                  <Field label="Número" className="sm:col-span-2"><Input {...form.register(`addresses.${idx}.number`)} /></Field>
                  <Field label="Complemento" className="sm:col-span-2"><Input {...form.register(`addresses.${idx}.complement`)} /></Field>
                  <Field label="Bairro" className="sm:col-span-2"><Input {...form.register(`addresses.${idx}.district`)} /></Field>
                  <Field label="Cidade" error={ae?.city?.message} className="sm:col-span-1"><Input {...form.register(`addresses.${idx}.city`)} /></Field>
                  <Field label="UF" className="sm:col-span-1"><Input maxLength={2} className="uppercase" {...form.register(`addresses.${idx}.state`)} /></Field>
                </div>
              );
            })}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => append(emptyAddress(fields.length === 0))}><MapPin /> Adicionar endereço</Button>
        </FormSection>
        <Field label="Observações"><Textarea {...form.register('notes')} placeholder="Preferências, referências de entrega, contato na obra…" /></Field>
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur">
        <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={m.isPending}>{initial ? 'Salvar' : 'Cadastrar cliente'}</Button>
      </div>
    </form>
  );
}

function CustomerDetailSheet({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (id: string) => void }) {
  const t = useTenant();
  const { can } = useAuth();
  const navigate = useNavigate();
  const { data: c } = useQuery({ queryKey: ['customer', id], queryFn: () => get<CustomerDetail>(`/customers/${id}`), enabled: !!id });
  const wa = c && waLink(c.whatsapp ?? c.phone, `Olá ${c.name.split(' ')[0]}! Aqui é da ${t.companyName}.`);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        size="lg"
        title={c?.name ?? 'Cliente'}
        description={c ? `${c.type === 'PJ' ? 'Pessoa jurídica' : 'Pessoa física'} · ${formatDocument(c.document) || 'sem documento'}` : undefined}
        footer={
          c && (
            <>
              {wa && <Button variant="outline" asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a></Button>}
              {can('vendas', 'write') && <Button variant="outline" onClick={() => onEdit(c.id)}><Pencil /> Editar</Button>}
              {can('vendas', 'write') && <Button onClick={() => navigate(`/vendas?novo=pedido&cliente=${c.id}`)}><ShoppingCart /> Novo orçamento</Button>}
            </>
          )
        }
      >
        {!c ? (
          <div className="p-5"><Skeleton className="h-64" /></div>
        ) : (
          <div className="space-y-6 p-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Total comprado</p><p className="text-lg font-semibold tabular-nums">{formatCurrency(c.totalBought)}</p></div>
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Saldo em aberto</p><p className={`text-lg font-semibold tabular-nums ${c.openBalance > 0 ? 'text-warning' : ''}`}>{formatCurrency(c.openBalance)}</p></div>
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Contato</p><p className="text-sm font-medium">{formatPhone(c.whatsapp ?? c.phone) || '—'}</p><p className="truncate text-xs text-muted-foreground">{c.email}</p></div>
            </div>
            <section>
              <h4 className="mb-2 text-sm font-semibold">Endereços</h4>
              <ul className="space-y-2">
                {c.addresses.map((a) => (
                  <li key={a.id} className="flex gap-3 rounded-lg border p-3 text-sm">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div><p className="font-medium">{a.label} {a.isDefault && <Badge tone="brand">Principal</Badge>}</p><p className="text-muted-foreground">{a.street}{a.number && `, ${a.number}`}{a.complement && ` — ${a.complement}`}{a.district && ` — ${a.district}`} — {a.city}{a.state && `/${a.state}`} {a.zip}</p></div>
                  </li>
                ))}
                {!c.addresses.length && <li className="text-sm text-muted-foreground">Nenhum endereço.</li>}
              </ul>
            </section>
            <section>
              <h4 className="mb-2 text-sm font-semibold">Histórico de compras</h4>
              <ul className="divide-y rounded-lg border">
                {c.orders.map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => navigate(`/vendas/pedidos/${o.id}`)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50 focus-ring">
                      <span><span className="font-mono text-xs">{docNumber(t, 'order', o.number)}</span> · {formatDate(o.issueDate)}</span>
                      <span className="flex items-center gap-3"><StatusBadge value={o.status} meta={ORDER_STATUS_META} /><span className="w-28 text-right font-medium tabular-nums">{formatCurrency(o.total)}</span></span>
                    </button>
                  </li>
                ))}
                {!c.orders.length && <li className="px-3 py-3 text-sm text-muted-foreground">Nenhuma compra ainda.</li>}
              </ul>
            </section>
            {c.notes && <section><h4 className="mb-1 text-sm font-semibold">Observações</h4><p className="whitespace-pre-wrap text-sm text-muted-foreground">{c.notes}</p></section>}
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}
