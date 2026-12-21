import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { formatCurrency, formatPercent, productSchema, toNumber, unitLabel } from '@atlas/shared';
import { get, post, put } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { useOptions } from '@/hooks/use-options';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Label, Skeleton, Switch } from '@/components/ui/misc';
import { Field, FormSection } from '@/components/form/field';
import { ImageUpload } from '@/components/form/image-upload';
import type { MaterialOption } from '../purchases/purchase-form';
import { cn } from '@/lib/utils';

type FormValues = z.input<typeof productSchema>;

interface ProductDetail {
  id: string;
  sku: string;
  name: string;
  category: string;
  model: string | null;
  heightCm: number | null;
  widthCm: number | null;
  thicknessCm: number | null;
  mainMaterialId: string | null;
  finish: string | null;
  photoUrl: string | null;
  salePrice: number;
  laborCost: number;
  isCustom: boolean;
  isService: boolean;
  description: string | null;
  active: boolean;
  stock: { minQuantity: number; location: string | null; avgCost?: number } | null;
  bom: { materialId: string; quantity: number; notes: string | null }[];
}

export function ProductSheet({ open, id, onClose }: { open: boolean; id: string | null; onClose: () => void }) {
  const detail = useQuery({ queryKey: ['product', id], queryFn: () => get<ProductDetail>(`/products/${id}`), enabled: !!id && open });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent size="xl" title={id ? 'Editar produto' : 'Novo produto'} description="Dados comerciais, medidas e ficha técnica (lista de materiais por unidade).">
        {id && !detail.data ? (
          <div className="space-y-3 p-5"><Skeleton className="h-10" /><Skeleton className="h-60" /></div>
        ) : (
          <ProductForm key={id ?? 'new'} initial={detail.data} onClose={onClose} />
        )}
      </SheetContent>
    </Dialog>
  );
}

function ProductForm({ initial, onClose }: { initial?: ProductDetail; onClose: () => void }) {
  const t = useTenant();
  const materials = useOptions<MaterialOption>('/materials/options');
  // material "principal" = do primeiro tipo do nicho (madeira, chapa, vidro…)
  const mainKind = t.vertical.materialKinds[0]?.value;
  const mainOptions = materials.data?.filter((m) => m.kind === mainKind) ?? [];
  const usesDimensions = t.vertical.materialKinds.some((k) => k.usesDimensions);
  const canProduce = t.modules.producao;
  const form = useForm<FormValues>({
    resolver: zodResolver(productSchema),
    defaultValues: initial
      ? {
          ...initial,
          model: initial.model ?? '',
          finish: initial.finish ?? t.vertical.finishes[0],
          description: initial.description ?? '',
          minStock: initial.stock?.minQuantity ?? 0,
          location: initial.stock?.location ?? '',
          bom: initial.bom.map((b) => ({ materialId: b.materialId, quantity: b.quantity, notes: b.notes ?? '' })),
        }
      : {
          sku: '',
          name: '',
          category: t.settings.productCategories[0] ?? 'Porta',
          model: '',
          heightCm: null,
          widthCm: null,
          thicknessCm: null,
          mainMaterialId: null,
          finish: t.vertical.finishes[0],
          photoUrl: null,
          salePrice: 0,
          laborCost: 0,
          isCustom: false,
          isService: false,
          description: '',
          active: true,
          minStock: 0,
          location: '',
          bom: [],
        },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'bom' });
  const bom = useWatch({ control: form.control, name: 'bom' }) ?? [];
  const salePrice = toNumber(useWatch({ control: form.control, name: 'salePrice' }));
  const labor = toNumber(useWatch({ control: form.control, name: 'laborCost' }));
  const isService = useWatch({ control: form.control, name: 'isService' });
  const matCost = bom.reduce((s, b) => s + toNumber(b.quantity) * (materials.data?.find((m) => m.id === b.materialId)?.avgCost ?? 0), 0);
  // revenda (sem ficha técnica): custo = custo médio de compra do estoque
  const resaleCost = toNumber(initial?.stock?.avgCost);
  const cost = (isService ? 0 : canProduce ? matCost : resaleCost) + labor;
  const margin = salePrice > 0 ? ((salePrice - cost) / salePrice) * 100 : 0;
  const m = useApiMutation((v: FormValues) => (initial ? put(`/products/${initial.id}`, v) : post('/products', v)), {
    success: initial ? 'Produto atualizado.' : 'Produto cadastrado.',
    invalidate: ['products', 'product', 'options', 'fg-stock'],
    onSuccess: onClose,
    setError: form.setError,
  });
  const e = form.formState.errors;

  return (
    <form className="flex h-full flex-col" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
      <div className="flex-1 space-y-8 p-5">
        <FormSection title="Identificação">
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <Controller control={form.control} name="photoUrl" render={({ field }) => <ImageUpload value={field.value} onChange={field.onChange} label="Foto" previewClassName="h-24 w-24" className="flex-col items-start" />} />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Código / SKU" required error={e.sku?.message}>
                <Input {...form.register('sku')} className="font-mono uppercase" placeholder="Ex.: PRD-001" />
              </Field>
              <Field label="Nome" required error={e.name?.message} className="sm:col-span-2">
                <Input {...form.register('name')} />
              </Field>
              <Field label="Categoria" required error={e.category?.message}>
                <NativeSelect {...form.register('category')}>
                  {t.settings.productCategories.map((c) => (<option key={c}>{c}</option>))}
                </NativeSelect>
              </Field>
              <Field label="Modelo" error={e.model?.message}>
                <Input {...form.register('model')} />
              </Field>
              {t.vertical.finishes.length > 0 && <Field label="Acabamento">
                <NativeSelect {...form.register('finish')}>
                  {t.vertical.finishes.map((c) => (<option key={c}>{c}</option>))}
                </NativeSelect>
              </Field>}
            </div>
          </div>
          <Controller
            control={form.control}
            name="isService"
            render={({ field }) => (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3">
                <span>
                  <span className="block text-sm font-medium">É um serviço</span>
                  <span className="block text-xs text-muted-foreground">Mão de obra, visita, manutenção… Não tem estoque, ficha técnica nem produção.</span>
                </span>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </label>
            )}
          />
        </FormSection>

        {!isService && (usesDimensions || canProduce) && <FormSection title={usesDimensions ? `Medidas e ${t.vertical.labels.mainMaterial.toLowerCase()}` : 'Produção'} description={usesDimensions ? 'Altura × largura × espessura em centímetros. Para produtos sob medida, estas são as medidas de referência da ficha técnica: o consumo é ajustado pela área informada no pedido.' : undefined}>
          {usesDimensions && <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Altura" suffix="cm"><Input type="number" step="0.1" {...form.register('heightCm')} /></Field>
            <Field label="Largura" suffix="cm"><Input type="number" step="0.1" {...form.register('widthCm')} /></Field>
            <Field label="Espessura" suffix="cm"><Input type="number" step="0.1" {...form.register('thicknessCm')} /></Field>
            <Field label={t.vertical.labels.mainMaterial}>
              <NativeSelect {...form.register('mainMaterialId')}>
                <option value="">—</option>
                {mainOptions.map((w) => (<option key={w.id} value={w.id}>{w.name}</option>))}
              </NativeSelect>
            </Field>
          </div>}
          {canProduce && <Controller
            control={form.control}
            name="isCustom"
            render={({ field }) => (
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3">
                <span>
                  <span className="block text-sm font-medium">Produto sob medida</span>
                  <span className="block text-xs text-muted-foreground">Dimensões definidas no pedido; sempre gera ordem de produção (não sai do estoque).</span>
                </span>
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </label>
            )}
          />}
        </FormSection>}

        {!isService && canProduce && <FormSection title="Ficha técnica (por unidade)" description="Quanto de cada material uma unidade consome. É baixado automaticamente do estoque ao iniciar a produção.">
          {fields.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Nenhum material na ficha técnica.</p>}
          <div className="space-y-2">
            {fields.map((f, idx) => {
              const mat = materials.data?.find((x) => x.id === bom[idx]?.materialId);
              const line = toNumber(bom[idx]?.quantity) * (mat?.avgCost ?? 0);
              return (
                <div key={f.id} className="grid items-end gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-12">
                  <Field label="Material" error={e.bom?.[idx]?.materialId?.message} className="sm:col-span-5">
                    <NativeSelect {...form.register(`bom.${idx}.materialId`)}>
                      <option value="">Selecione…</option>
                      {t.vertical.materialKinds.map((k) => (
                        <optgroup key={k.value} label={k.label}>
                          {materials.data?.filter((x) => x.kind === k.value).map((x) => (<option key={x.id} value={x.id}>{x.name}</option>))}
                        </optgroup>
                      ))}
                    </NativeSelect>
                  </Field>
                  <Field label="Consumo" suffix={unitLabel(mat?.unit ?? '')} error={e.bom?.[idx]?.quantity?.message} className="sm:col-span-2">
                    <Input type="number" step="0.0001" min={0} {...form.register(`bom.${idx}.quantity`)} />
                  </Field>
                  <Field label="Observação" className="sm:col-span-3">
                    <Input {...form.register(`bom.${idx}.notes`)} placeholder="Ex.: almofadas" />
                  </Field>
                  <div className="flex items-center justify-between gap-2 sm:col-span-2">
                    <span className="text-xs text-muted-foreground tabular-nums" title="Custo pelo custo médio atual">{formatCurrency(line)}</span>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => remove(idx)} aria-label="Remover material"><Trash2 /></Button>
                  </div>
                </div>
              );
            })}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => append({ materialId: '', quantity: 0, notes: '' })}>
            <Plus /> Adicionar material
          </Button>
        </FormSection>}

        <FormSection title="Preço e custo">
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Preço de venda" prefix="R$" required error={e.salePrice?.message}><Input type="number" step="0.01" min={0} {...form.register('salePrice')} /></Field>
            <Field
              label={isService ? 'Custo do serviço' : canProduce ? 'Mão de obra e outros' : 'Outros custos'}
              prefix="R$"
              hint={isService ? 'Mão de obra, deslocamento… por unidade' : canProduce ? 'Custo por unidade além dos materiais' : 'Além do custo médio de compra'}
              error={e.laborCost?.message}
            >
              <Input type="number" step="0.01" min={0} {...form.register('laborCost')} />
            </Field>
            {!isService && <Field label="Estoque mínimo" suffix="un"><Input type="number" min={0} {...form.register('minStock')} /></Field>}
            {!isService && <Field label="Localização"><Input {...form.register('location')} placeholder="Ex.: prateleira B" /></Field>}
          </div>
          <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted/50 p-4 text-sm">
            <div><p className="text-xs text-muted-foreground">{canProduce && !isService ? 'Materiais (custo médio atual)' : isService ? 'Materiais' : 'Custo médio de compra'}</p><p className="font-semibold tabular-nums">{formatCurrency(isService ? 0 : canProduce ? matCost : resaleCost)}</p></div>
            <div><p className="text-xs text-muted-foreground">Custo estimado</p><p className="font-semibold tabular-nums">{formatCurrency(cost)}</p></div>
            <div>
              <p className="text-xs text-muted-foreground">Margem</p>
              <p className={cn('font-semibold tabular-nums', margin < 15 ? 'text-destructive' : margin < 30 ? 'text-warning' : 'text-success')}>{formatPercent(margin)}</p>
            </div>
          </div>
          <Field label="Descrição"><Textarea {...form.register('description')} /></Field>
          <Controller
            control={form.control}
            name="active"
            render={({ field }) => (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label htmlFor="p-active">Ativo (disponível para venda e produção)</Label>
                <Switch id="p-active" checked={field.value} onCheckedChange={field.onChange} />
              </div>
            )}
          />
        </FormSection>
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-card/95 px-5 py-3 backdrop-blur">
        <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={m.isPending}>{initial ? 'Salvar alterações' : 'Cadastrar produto'}</Button>
      </div>
    </form>
  );
}
