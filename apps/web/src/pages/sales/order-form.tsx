import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { AlertTriangle, CheckCircle2, Factory, Trash2 } from 'lucide-react';
import { formatCurrency, isoDate, round2, salesOrderSchema, toNumber } from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { useOptions } from '@/hooks/use-options';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Skeleton, Switch } from '@/components/ui/misc';
import { Field, FormSection } from '@/components/form/field';
import { CustomerSheet } from './customers';

type FormValues = z.input<typeof salesOrderSchema>;
export interface ProductOption { id: string; sku: string; name: string; category: string; salePrice: number; isCustom: boolean; isService?: boolean; heightCm: number | null; widthCm: number | null; available: number }
interface CustomerAddr { id: string; label: string; street: string; number: string | null; city: string; isDefault: boolean }

export interface OrderEditable {
  id: string;
  customerId: string;
  sellerId: string | null;
  issueDate: string;
  validUntil: string | null;
  discountType: 'VALOR' | 'PERCENT';
  discountValue: number;
  freight: number;
  hasDelivery: boolean;
  deliveryAddressId: string | null;
  hasInstallation: boolean;
  installationValue: number;
  paymentMethod: string | null;
  installments: number;
  firstDueDays: number;
  intervalDays: number;
  notes: string | null;
  items: { productId: string; description: string; quantity: number; unitPrice: number; customHeightCm: number | null; customWidthCm: number | null }[];
}

export function OrderSheet({ open, initial, customerId, onClose }: { open: boolean; initial?: OrderEditable | null; customerId?: string | null; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="xl" title={initial ? 'Editar orçamento' : 'Novo orçamento'} description="O orçamento vira pedido ao ser aprovado: reserva estoque, gera OPs, contas a receber e serviços.">
        {open && <OrderForm key={initial?.id ?? 'new'} initial={initial ?? undefined} customerId={customerId} onClose={onClose} />}
      </SheetContent>
    </Dialog>
  );
}

function OrderForm({ initial, customerId, onClose }: { initial?: OrderEditable; customerId?: string | null; onClose: () => void }) {
  const t = useTenant();
  const { user } = useAuth();
  const navigate = useNavigate();
  const customers = useOptions<{ id: string; name: string }>('/customers/options');
  const products = useOptions<ProductOption>('/products/options');
  const sellers = useOptions<{ id: string; name: string; role: string }>('/users/options');
  const [newCustomer, setNewCustomer] = useState(false);
  const today = isoDate();
  const form = useForm<FormValues>({
    resolver: zodResolver(salesOrderSchema),
    defaultValues: initial
      ? {
          ...initial,
          issueDate: initial.issueDate.slice(0, 10),
          validUntil: initial.validUntil?.slice(0, 10) ?? '',
          paymentMethod: initial.paymentMethod ?? '',
          notes: initial.notes ?? '',
          items: initial.items.map((i) => ({ ...i, description: i.description })),
        }
      : {
          customerId: customerId ?? '',
          sellerId: user?.id ?? null,
          issueDate: today,
          validUntil: isoDate(new Date(Date.now() + 15 * 864e5)),
          discountType: 'VALOR',
          discountValue: 0,
          freight: 0,
          // padrões do nicho (ex.: serviços já nascem com ordem de serviço; loja sem entrega)
          hasDelivery: t.modules.entregas && t.vertical.orderDefaults.hasDelivery,
          deliveryAddressId: null,
          hasInstallation: t.modules.instalacoes && t.vertical.orderDefaults.hasInstallation,
          installationValue: 0,
          paymentMethod: t.settings.paymentMethods[0] ?? '',
          installments: 1,
          firstDueDays: 0,
          intervalDays: 30,
          notes: '',
          items: [],
        },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });
  const v = useWatch({ control: form.control });
  const cust = useQuery({ queryKey: ['customer', v.customerId], queryFn: () => get<{ addresses: CustomerAddr[] }>(`/customers/${v.customerId}`), enabled: !!v.customerId });

  const subtotal = round2((v.items ?? []).reduce((s, i) => s + toNumber(i.quantity) * toNumber(i.unitPrice), 0));
  const discount = Math.min(subtotal, v.discountType === 'PERCENT' ? (subtotal * toNumber(v.discountValue)) / 100 : toNumber(v.discountValue));
  const install = v.hasInstallation ? toNumber(v.installationValue) : 0;
  const total = round2(subtotal - discount + toNumber(v.freight) + install);
  const inst = Math.max(1, toNumber(v.installments));

  const m = useApiMutation((b: FormValues) => (initial ? put<{ id: string }>(`/sales-orders/${initial.id}`, b) : post<{ id: string }>('/sales-orders', b)), {
    success: initial ? 'Orçamento atualizado.' : 'Orçamento criado.',
    invalidate: ['sales-orders', 'sales-order', 'customers'],
    onSuccess: (r) => {
      onClose();
      if (!initial) navigate(`/vendas/pedidos/${r.id}`);
    },
    setError: form.setError,
  });
  const e = form.formState.errors;
  const addProduct = (id: string) => {
    const p = products.data?.find((x) => x.id === id);
    if (!p) return;
    append({ productId: p.id, description: '', quantity: 1, unitPrice: p.salePrice, customHeightCm: p.isCustom ? p.heightCm : null, customWidthCm: p.isCustom ? p.widthCm : null });
  };

  return (
    <form className="flex h-full flex-col" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
      <div className="flex-1 space-y-8 p-5">
        <FormSection title="Cliente e vendedor">
          <div className="grid gap-4 sm:grid-cols-5">
            <Field label="Cliente" required error={e.customerId?.message} className="sm:col-span-2" hint={<button type="button" className="font-medium text-primary hover:underline" onClick={() => setNewCustomer(true)}>+ Cadastrar novo cliente</button>}>
              <NativeSelect {...form.register('customerId')}>
                <option value="">Selecione…</option>
                {customers.data?.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
              </NativeSelect>
            </Field>
            <Field label="Vendedor">
              <NativeSelect {...form.register('sellerId')}>
                {sellers.data?.map((s) => (<option key={s.id} value={s.id}>{s.name}</option>))}
              </NativeSelect>
            </Field>
            <div className="grid grid-cols-2 gap-2 sm:col-span-2">
              <Field label="Emissão" error={e.issueDate?.message}><Input type="date" {...form.register('issueDate')} /></Field>
              <Field label="Validade" error={e.validUntil?.message}><Input type="date" {...form.register('validUntil')} /></Field>
            </div>
          </div>
        </FormSection>

        <FormSection title="Itens" description="Itens padrão são reservados do estoque de acabados na aprovação; o que faltar (e itens sob medida) gera ordem de produção.">
          {e.items?.message && <p className="text-sm font-medium text-destructive">{e.items.message}</p>}
          <div className="space-y-2">
            {fields.map((f, idx) => {
              const item = v.items?.[idx];
              const p = products.data?.find((x) => x.id === item?.productId);
              const qty = toNumber(item?.quantity);
              const stocked = !!p && !p.isCustom && !p.isService;
              const short = stocked ? Math.max(0, qty - p.available) : 0;
              return (
                <div key={f.id} className="rounded-lg border bg-muted/20 p-3">
                  <div className="grid items-end gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <p className="text-sm font-medium">{p?.name ?? 'Produto'}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{p?.sku}</span>{' '}
                        {stocked && (short > 0 ? (
                          <span className="inline-flex items-center gap-1 text-warning"><Factory className="h-3 w-3" /> {p.available} disponível · {short} {t.modules.producao ? 'será(ão) produzido(s)' : 'aguardando compra'}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-success"><CheckCircle2 className="h-3 w-3" /> {p.available} disponível em estoque</span>
                        ))}
                        {p?.isService && <span className="text-sky-600 dark:text-sky-300">Serviço</span>}
                        {p?.isCustom && <span className="text-violet-600 dark:text-violet-300">Sob medida — será produzido</span>}
                      </p>
                    </div>
                    <Field label="Qtd." error={e.items?.[idx]?.quantity?.message} className="sm:col-span-2"><Input type="number" min={1} step={1} {...form.register(`items.${idx}.quantity`)} /></Field>
                    <Field label="Preço unit." prefix="R$" error={e.items?.[idx]?.unitPrice?.message} className="sm:col-span-2"><Input type="number" step="0.01" min={0} {...form.register(`items.${idx}.unitPrice`)} /></Field>
                    <div className="flex items-center justify-between gap-2 sm:col-span-3">
                      <span className="text-sm font-semibold tabular-nums">{formatCurrency(qty * toNumber(item?.unitPrice))}</span>
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(idx)} aria-label="Remover item"><Trash2 /></Button>
                    </div>
                    {p?.isCustom && (
                      <>
                        <Field label="Altura" suffix="cm" error={e.items?.[idx]?.customHeightCm?.message} className="sm:col-span-2"><Input type="number" step="0.1" {...form.register(`items.${idx}.customHeightCm`)} /></Field>
                        <Field label="Largura" suffix="cm" error={e.items?.[idx]?.customWidthCm?.message} className="sm:col-span-2"><Input type="number" step="0.1" {...form.register(`items.${idx}.customWidthCm`)} /></Field>
                      </>
                    )}
                    <Field label="Descrição no pedido (opcional)" className={p?.isCustom ? 'sm:col-span-8' : 'sm:col-span-12'}><Input {...form.register(`items.${idx}.description`)} placeholder={p?.name} /></Field>
                  </div>
                  {short > 0 && qty > 0 && <span className="sr-only">Estoque insuficiente</span>}
                </div>
              );
            })}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <NativeSelect value="" onChange={(ev) => addProduct(ev.target.value)} className="sm:max-w-md" aria-label="Adicionar produto">
              <option value="">+ Adicionar produto do catálogo…</option>
              {t.settings.productCategories.map((c) => (
                <optgroup key={c} label={c}>
                  {products.data?.filter((p) => p.category === c).map((p) => (
                    <option key={p.id} value={p.id}>{p.name} — {formatCurrency(p.salePrice)}{p.isService ? ' (serviço)' : p.isCustom ? ' (sob medida)' : ` · ${p.available} disp.`}</option>
                  ))}
                </optgroup>
              ))}
            </NativeSelect>
            {!fields.length && <span className="flex items-center gap-1 text-xs text-muted-foreground"><AlertTriangle className="h-3 w-3" /> Adicione ao menos um item</span>}
          </div>
        </FormSection>

        <FormSection title={[t.modules.entregas && 'Entrega', t.modules.instalacoes && t.vertical.labels.installation, 'valores'].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())}>
          <div className="grid gap-4 sm:grid-cols-2">
            {t.modules.entregas && <Controller control={form.control} name="hasDelivery" render={({ field }) => (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3"><span className="text-sm font-medium">Entrega no endereço do cliente</span><Switch checked={field.value} onCheckedChange={field.onChange} /></label>
            )} />}
            {t.modules.instalacoes && <Controller control={form.control} name="hasInstallation" render={({ field }) => (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3"><span className="text-sm font-medium">Com {t.vertical.labels.installation.toLowerCase()}</span><Switch checked={field.value} onCheckedChange={field.onChange} /></label>
            )} />}
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            {(v.hasDelivery || v.hasInstallation) && (
              <Field label={t.modules.entregas ? 'Endereço de entrega / obra' : 'Endereço do atendimento'} className="sm:col-span-2" hint={v.customerId && cust.data && !cust.data.addresses.length ? 'Cliente sem endereço cadastrado' : undefined}>
                <NativeSelect {...form.register('deliveryAddressId')}>
                  <option value="">A confirmar</option>
                  {cust.data?.addresses.map((a) => (<option key={a.id} value={a.id}>{a.label} — {a.street}{a.number ? `, ${a.number}` : ''} ({a.city})</option>))}
                </NativeSelect>
              </Field>
            )}
            <Field label="Frete" prefix="R$" error={e.freight?.message}><Input type="number" step="0.01" min={0} {...form.register('freight')} /></Field>
            {v.hasInstallation && <Field label={`Valor (${t.vertical.labels.installation.toLowerCase()})`} prefix="R$" error={e.installationValue?.message}><Input type="number" step="0.01" min={0} {...form.register('installationValue')} /></Field>}
          </div>
          <div className="grid gap-4 sm:grid-cols-6">
            <Field label="Desconto em">
              <NativeSelect {...form.register('discountType')}>
                <option value="VALOR">R$</option>
                <option value="PERCENT">%</option>
              </NativeSelect>
            </Field>
            <Field label="Desconto" error={e.discountValue?.message}><Input type="number" step="0.01" min={0} {...form.register('discountValue')} /></Field>
            <Field label="Forma de pagamento" className="sm:col-span-2">
              <NativeSelect {...form.register('paymentMethod')}>
                {t.settings.paymentMethods.map((p) => (<option key={p}>{p}</option>))}
              </NativeSelect>
            </Field>
            <Field label="Parcelas" error={e.installments?.message}><Input type="number" min={1} max={36} {...form.register('installments')} /></Field>
            <Field label="1º venc. em" suffix="dias" hint="0 = à vista na aprovação"><Input type="number" min={0} {...form.register('firstDueDays')} /></Field>
          </div>
          <Field label="Observações (saem no orçamento impresso)"><Textarea {...form.register('notes')} placeholder="Prazo de entrega, condições, garantia…" /></Field>
        </FormSection>
      </div>
      <div className="sticky bottom-0 flex flex-col gap-3 border-t bg-card/95 px-5 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-muted-foreground">
          Subtotal {formatCurrency(subtotal)}{discount > 0 && ` − desconto ${formatCurrency(discount)}`}{toNumber(v.freight) > 0 && ` + frete ${formatCurrency(v.freight)}`}{install > 0 && ` + instalação ${formatCurrency(install)}`} ={' '}
          <strong className="text-base text-foreground tabular-nums">{formatCurrency(total)}</strong>
          {inst > 1 && <span> · {inst}× de {formatCurrency(total / inst)}</span>}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={m.isPending}>{initial ? 'Salvar orçamento' : 'Criar orçamento'}</Button>
        </div>
      </div>
      <CustomerSheet value={newCustomer ? 'new' : null} onClose={() => setNewCustomer(false)} onCreated={(id) => form.setValue('customerId', id)} />
      {products.isLoading && <Skeleton className="sr-only" />}
    </form>
  );
}
