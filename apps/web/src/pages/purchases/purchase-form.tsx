import { useEffect } from 'react';
import { useFieldArray, useForm, useWatch, type Control, type UseFormSetValue } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { formatCurrency, isoDate, purchaseItemBaseSchema, purchaseSchema, round2, toNumber, unitLabel, woodVolume } from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { useOptions } from '@/hooks/use-options';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Checkbox, Skeleton } from '@/components/ui/misc';
import { Field, FormSection } from '@/components/form/field';

export interface MaterialOption {
  id: string;
  name: string;
  kind: string;
  unit: string;
  stockQty: number;
  avgCost: number;
}

/** No formulário o item escolhe um "ref": `m:<id>` (material) ou `p:<id>` (mercadoria para revenda). */
const formSchema = purchaseSchema.extend({
  items: z
    .array(
      purchaseItemBaseSchema.extend({
        ref: z.string().min(1, 'Escolha o item'),
        manualVolume: z.boolean().optional(),
      }),
    )
    .min(1, 'Adicione pelo menos um item'),
});
interface ProductOption {
  id: string;
  sku: string;
  name: string;
  isService: boolean;
}
type FormValues = z.input<typeof formSchema>;

const emptyItem = (ref = ''): FormValues['items'][number] => ({
  ref,
  materialId: null,
  productId: null,
  form: 'TABUA',
  thicknessCm: null,
  widthCm: null,
  lengthM: null,
  quantity: 1,
  volume: 0,
  unitPrice: 0,
  manualVolume: false,
});

interface PurchaseDetail {
  id: string;
  supplierId: string;
  date: string;
  invoiceNumber: string | null;
  freight: number;
  paymentMethod: string | null;
  installments: number;
  firstDueDate: string;
  intervalDays: number;
  notes: string | null;
  items: { materialId: string | null; productId: string | null; form: string | null; thicknessCm: number | null; widthCm: number | null; lengthM: number | null; quantity: number; volume: number; unitPrice: number }[];
}

export function PurchaseSheet({ open, id, onClose, onNewSupplier }: { open: boolean; id: string | null; onClose: () => void; onNewSupplier: () => void }) {
  const t = useTenant();
  const detail = useQuery({ queryKey: ['purchase', id], queryFn: () => get<PurchaseDetail>(`/purchases/${id}`), enabled: !!id && open });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent title={id ? 'Editar compra' : `Nova ${t.vertical.labels.purchase.toLowerCase()}`} description="Itens, valores e condições de pagamento." size="xl">
        {id && !detail.data ? (
          <div className="space-y-3 p-5">
            <Skeleton className="h-10" />
            <Skeleton className="h-40" />
          </div>
        ) : (
          <PurchaseForm key={id ?? 'new'} initial={detail.data} onClose={onClose} onNewSupplier={onNewSupplier} />
        )}
      </SheetContent>
    </Dialog>
  );
}

function PurchaseForm({ initial, onClose, onNewSupplier }: { initial?: PurchaseDetail; onClose: () => void; onNewSupplier: () => void }) {
  const t = useTenant();
  const suppliers = useOptions('/suppliers/options');
  const mods = t.modules;
  const materials = useOptions<MaterialOption>('/materials/options', '/materials/options', mods.estoque_mp);
  const products = useOptions<ProductOption>('/products/options', '/products/options', mods.estoque_acabados);
  const resale = (products.data ?? []).filter((p) => !p.isService);
  const today = isoDate();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: initial
      ? {
          supplierId: initial.supplierId,
          date: initial.date.slice(0, 10),
          invoiceNumber: initial.invoiceNumber ?? '',
          freight: initial.freight,
          paymentMethod: initial.paymentMethod ?? '',
          installments: initial.installments,
          firstDueDate: initial.firstDueDate.slice(0, 10),
          intervalDays: initial.intervalDays,
          notes: initial.notes ?? '',
          items: initial.items.map((i) => ({ ...i, ref: i.productId ? `p:${i.productId}` : `m:${i.materialId}`, manualVolume: true })),
        }
      : { supplierId: '', date: today, invoiceNumber: '', freight: 0, paymentMethod: t.settings.paymentMethods[0] ?? '', installments: 1, firstDueDate: today, intervalDays: 30, notes: '', items: [emptyItem()] },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });
  const items = useWatch({ control: form.control, name: 'items' });
  const freight = toNumber(useWatch({ control: form.control, name: 'freight' }));
  const installments = Math.max(1, toNumber(useWatch({ control: form.control, name: 'installments' })));
  const itemsTotal = round2((items ?? []).reduce((s, i) => s + toNumber(i.volume) * toNumber(i.unitPrice), 0));
  const total = round2(itemsTotal + freight);

  const m = useApiMutation(
    (v: FormValues) => {
      const body = {
        ...v,
        items: v.items.map(({ manualVolume: _m, ref, ...i }) => ({
          ...i,
          materialId: ref.startsWith('m:') ? ref.slice(2) : null,
          productId: ref.startsWith('p:') ? ref.slice(2) : null,
          // mercadoria: quantidade = volume (em unidades), sem medidas
          ...(ref.startsWith('p:') ? { form: null, thicknessCm: null, widthCm: null, lengthM: null, volume: i.quantity } : {}),
        })),
      };
      return initial ? put(`/purchases/${initial.id}`, body) : post('/purchases', body);
    },
    { success: initial ? 'Compra atualizada.' : 'Compra registrada. Quando a mercadoria chegar, marque como “Recebido” para dar entrada no estoque.', invalidate: ['purchases', 'purchase'], onSuccess: onClose },
  );
  const e = form.formState.errors;
  const matById = (id: string) => materials.data?.find((x) => x.id === id);

  return (
    <form className="flex h-full flex-col" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
      <div className="flex-1 space-y-8 p-5">
        <FormSection title="Dados da compra">
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Fornecedor" required error={e.supplierId?.message} className="sm:col-span-2" hint={<button type="button" className="font-medium text-primary hover:underline" onClick={onNewSupplier}>+ Cadastrar novo fornecedor</button>}>
              <NativeSelect {...form.register('supplierId')}>
                <option value="">Selecione…</option>
                {suppliers.data?.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Data" required error={e.date?.message}>
              <Input type="date" {...form.register('date')} />
            </Field>
            <Field label="Nº da nota fiscal" error={e.invoiceNumber?.message}>
              <Input {...form.register('invoiceNumber')} />
            </Field>
          </div>
        </FormSection>

        <FormSection
          title="Itens"
          description={
            t.vertical.materialKinds.some((k) => k.usesDimensions) && mods.estoque_mp
              ? `Para ${t.vertical.labels.mainMaterial.toLowerCase()}, informe espessura e largura (cm), comprimento (m) e a quantidade de peças: o volume em m³ é calculado. Marque “m³ manual” para digitar o volume direto.`
              : 'Escolha o item, a quantidade e o preço unitário. Mercadorias para revenda entram no estoque de produtos ao receber a compra.'
          }
        >
          {e.items?.message && <p className="text-sm font-medium text-destructive">{e.items.message}</p>}
          <div className="space-y-3">
            {fields.map((f, idx) => {
              const ref = items?.[idx]?.ref ?? '';
              const isProduct = ref.startsWith('p:');
              const mat = ref.startsWith('m:') ? matById(ref.slice(2)) : undefined;
              const isWood = !!mat && !!t.vertical.materialKinds.find((k) => k.value === mat.kind)?.usesDimensions;
              const unit = isProduct ? 'un' : (mat?.unit ?? 'un');
              const ie = e.items?.[idx];
              const lineTotal = toNumber(items?.[idx]?.volume) * toNumber(items?.[idx]?.unitPrice);
              return (
                <div key={f.id} className="rounded-lg border bg-muted/20 p-3">
                  <AutoVolume control={form.control} setValue={form.setValue} index={idx} enabled={!!isWood} />
                  <div className="grid gap-3 sm:grid-cols-12">
                    <Field label="Item" error={ie?.ref?.message ?? ie?.materialId?.message} className="sm:col-span-4">
                      <NativeSelect {...form.register(`items.${idx}.ref`)}>
                        <option value="">Selecione…</option>
                        {mods.estoque_mp &&
                          t.vertical.materialKinds.map((k) => {
                            const list = materials.data?.filter((x) => x.kind === k.value) ?? [];
                            return list.length ? (
                              <optgroup key={k.value} label={k.label}>
                                {list.map((x) => (
                                  <option key={x.id} value={`m:${x.id}`}>{x.name}</option>
                                ))}
                              </optgroup>
                            ) : null;
                          })}
                        {resale.length > 0 && (
                          <optgroup label="Mercadorias para revenda">
                            {resale.map((p) => (
                              <option key={p.id} value={`p:${p.id}`}>{p.sku} · {p.name}</option>
                            ))}
                          </optgroup>
                        )}
                      </NativeSelect>
                    </Field>
                    {isWood ? (
                      <>
                        <Field label="Tipo" className="sm:col-span-2">
                          <NativeSelect {...form.register(`items.${idx}.form`)}>
                            {t.vertical.materialForms.map((x) => (
                              <option key={x.value} value={x.value}>{x.label}</option>
                            ))}
                          </NativeSelect>
                        </Field>
                        <Field label="Espess." suffix="cm" className="sm:col-span-2">
                          <Input type="number" step="0.1" min={0} {...form.register(`items.${idx}.thicknessCm`)} />
                        </Field>
                        <Field label="Largura" suffix="cm" className="sm:col-span-2">
                          <Input type="number" step="0.1" min={0} {...form.register(`items.${idx}.widthCm`)} />
                        </Field>
                        <Field label="Compr." suffix="m" className="sm:col-span-2">
                          <Input type="number" step="0.01" min={0} {...form.register(`items.${idx}.lengthM`)} />
                        </Field>
                        <Field label="Peças" error={ie?.quantity?.message} className="sm:col-span-2">
                          <Input type="number" step="1" min={0} {...form.register(`items.${idx}.quantity`)} />
                        </Field>
                      </>
                    ) : (
                      <Field label={`Quantidade (${unitLabel(unit)})`} error={ie?.quantity?.message} className="sm:col-span-3">
                        <Input
                          type="number"
                          step={isProduct ? '1' : '0.01'}
                          min={0}
                          {...form.register(`items.${idx}.quantity`, { onChange: (ev) => form.setValue(`items.${idx}.volume`, ev.target.value) })}
                        />
                      </Field>
                    )}
                    {isWood && (
                      <Field label="Volume" suffix="m³" error={ie?.volume?.message} className="sm:col-span-3">
                        <Input type="number" step="0.001" min={0} readOnly={!items?.[idx]?.manualVolume} className="read-only:bg-muted/60" {...form.register(`items.${idx}.volume`)} />
                      </Field>
                    )}
                    <Field label={isWood ? 'Preço por m³' : `Preço por ${unitLabel(unit)}`} prefix="R$" error={ie?.unitPrice?.message} className="sm:col-span-3">
                      <Input type="number" step="0.01" min={0} {...form.register(`items.${idx}.unitPrice`)} />
                    </Field>
                    <div className="flex items-end justify-between gap-2 sm:col-span-6">
                      {isWood ? (
                        <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
                          <Checkbox checked={!!items?.[idx]?.manualVolume} onCheckedChange={(v) => form.setValue(`items.${idx}.manualVolume`, !!v)} /> m³ manual
                        </label>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-3">
                        <span className="text-sm">
                          Total: <strong className="tabular-nums">{formatCurrency(lineTotal)}</strong>
                        </span>
                        <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(idx)} disabled={fields.length === 1} aria-label="Remover item">
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => append(emptyItem())}>
            <Plus /> Adicionar item
          </Button>
        </FormSection>

        <FormSection title="Pagamento" description="As parcelas viram contas a pagar no Financeiro quando a compra for marcada como recebida.">
          <div className="grid gap-4 sm:grid-cols-5">
            <Field label="Frete" prefix="R$" error={e.freight?.message}>
              <Input type="number" step="0.01" min={0} {...form.register('freight')} />
            </Field>
            <Field label="Forma de pagamento">
              <NativeSelect {...form.register('paymentMethod')}>
                {t.settings.paymentMethods.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Parcelas" error={e.installments?.message}>
              <Input type="number" min={1} max={36} {...form.register('installments')} />
            </Field>
            <Field label="1º vencimento" error={e.firstDueDate?.message}>
              <Input type="date" {...form.register('firstDueDate')} />
            </Field>
            <Field label="Intervalo" suffix="dias" error={e.intervalDays?.message}>
              <Input type="number" min={0} {...form.register('intervalDays')} />
            </Field>
          </div>
          <Field label="Observações">
            <Textarea {...form.register('notes')} />
          </Field>
        </FormSection>
      </div>
      <div className="sticky bottom-0 flex flex-col gap-3 border-t bg-card/95 px-5 py-3 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <span className="text-muted-foreground">Itens {formatCurrency(itemsTotal)} + frete {formatCurrency(freight)} = </span>
          <strong className="text-base tabular-nums">{formatCurrency(total)}</strong>
          {installments > 1 && <span className="text-muted-foreground"> · {installments}× de {formatCurrency(total / installments)}</span>}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={m.isPending}>{initial ? 'Salvar alterações' : 'Registrar compra'}</Button>
        </div>
      </div>
    </form>
  );
}

/** Recalcula o volume (m³) do item a partir das dimensões, quando não estiver em modo manual. */
function AutoVolume({ control, setValue, index, enabled }: { control: Control<FormValues>; setValue: UseFormSetValue<FormValues>; index: number; enabled: boolean }) {
  const it = useWatch({ control, name: `items.${index}` });
  useEffect(() => {
    if (!enabled || !it || it.manualVolume) return;
    const v = woodVolume(toNumber(it.thicknessCm), toNumber(it.widthCm), toNumber(it.lengthM), toNumber(it.quantity));
    if (v !== toNumber(it.volume)) setValue(`items.${index}.volume`, v);
  }, [enabled, it?.thicknessCm, it?.widthCm, it?.lengthM, it?.quantity, it?.manualVolume, it, index, setValue]);
  return null;
}
