import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Trash2, Trees } from 'lucide-react';
import { formatCurrency, formatQty, materialSchema, type MaterialInput } from '@atlas/shared';
import { del, post, put } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Label, Switch } from '@/components/ui/misc';
import { useConfirm } from '@/components/ui/confirm';
import { Field } from '@/components/form/field';

export interface MaterialRow {
  id: string;
  name: string;
  kind: string;
  unit: string;
  scientificName: string | null;
  density: number | null;
  notes: string | null;
  active: boolean;
  stockQty: number;
  avgCost: number;
}

/** Cadastro de materiais do nicho (madeira, chapas, ingredientes, insumos…), cada um com sua unidade. */
export function MaterialsTable() {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('compras', 'write');
  const state = useListState({ sort: 'name', dir: 'asc' });
  const { data, isLoading } = useList<MaterialRow>('materials', '/materials', state);
  const [editing, setEditing] = useState<MaterialRow | null | 'new'>(null);
  const confirm = useConfirm();
  const remove = useApiMutation((id: string) => del(`/materials/${id}`), { success: 'Material excluído.', invalidate: ['materials', 'options'] });
  const kindLabel = (k: string) => t.vertical.materialKinds.find((x) => x.value === k)?.label ?? k;

  const columns: ColumnDef<MaterialRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Nome',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.name}</p>
          {row.original.scientificName && <p className="text-xs italic text-muted-foreground">{row.original.scientificName}</p>}
        </div>
      ),
    },
    { accessorKey: 'kind', header: 'Tipo', cell: ({ row }) => <Badge tone={row.original.kind === t.vertical.materialKinds[0]?.value ? 'brand' : 'neutral'}>{kindLabel(row.original.kind)}</Badge> },
    { accessorKey: 'stockQty', header: 'Saldo', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => formatQty(row.original.stockQty, row.original.unit) },
    { accessorKey: 'avgCost', header: 'Custo médio', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => `${formatCurrency(row.original.avgCost)} / ${row.original.unit === 'm3' ? 'm³' : row.original.unit}` },
    { accessorKey: 'active', header: 'Situação', enableSorting: false, cell: ({ row }) => (row.original.active ? <Badge tone="success" dot>Ativo</Badge> : <Badge dot>Inativo</Badge>) },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) =>
        canWrite && (
          <RowActions
            actions={[
              { label: 'Editar', icon: Pencil, onSelect: () => setEditing(row.original) },
              {
                label: 'Excluir',
                icon: Trash2,
                destructive: true,
                onSelect: async () => {
                  if (await confirm({ title: `Excluir ${row.original.name}?`, description: 'Só é possível excluir materiais sem saldo em estoque. O histórico é mantido.', destructive: true, confirmText: 'Excluir' }))
                    remove.mutate(row.original.id);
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
        searchPlaceholder="Buscar espécie ou insumo"
        filters={[{ key: 'kind', label: 'Tipo', options: t.vertical.materialKinds.map((k) => ({ value: k.value, label: k.label })) }]}
        onRowClick={canWrite ? (r) => setEditing(r) : undefined}
        toolbar={
          canWrite && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Novo material
            </Button>
          )
        }
        empty={{ icon: Trees, title: `Nenhum material cadastrado`, description: `Cadastre ${t.vertical.materialKinds.map((k) => k.label.toLowerCase()).join(', ')} que você compra e consome.` }}
      />
      <MaterialSheet value={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function MaterialSheet({ value, onClose }: { value: MaterialRow | null | 'new'; onClose: () => void }) {
  const t = useTenant();
  const row = value && value !== 'new' ? value : null;
  const form = useForm<MaterialInput>({
    resolver: zodResolver(materialSchema),
    values: row
      ? { name: row.name, kind: row.kind, unit: row.unit, scientificName: row.scientificName ?? '', density: row.density, notes: row.notes ?? '', active: row.active }
      : { name: '', kind: t.vertical.materialKinds[0]!.value, unit: t.vertical.materialKinds[0]!.defaultUnit, scientificName: '', density: null, notes: '', active: true },
  });
  const m = useApiMutation((b: MaterialInput) => (row ? put(`/materials/${row.id}`, b) : post('/materials', b)), {
    success: row ? 'Material atualizado.' : 'Material cadastrado.',
    invalidate: ['materials', 'options'],
    onSuccess: onClose,
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        title={row ? 'Editar material' : 'Novo material'}
        description={t.vertical.labels.material}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button form="mat-form" type="submit" loading={m.isPending}>Salvar</Button>
          </>
        }
      >
        <form id="mat-form" className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
          <Field label="Nome" required error={e.name?.message} className="sm:col-span-2">
            <Input {...form.register('name')} placeholder="Ex.: Cedro" />
          </Field>
          <Field label="Tipo" required error={e.kind?.message}>
            <NativeSelect
              {...form.register('kind', {
                onChange: (ev) => {
                  const k = t.vertical.materialKinds.find((x) => x.value === ev.target.value);
                  if (k) form.setValue('unit', k.defaultUnit);
                },
              })}
            >
              {t.vertical.materialKinds.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Unidade" required error={e.unit?.message}>
            <NativeSelect {...form.register('unit')}>
              {t.settings.units.map((u) => (
                <option key={u.code} value={u.code}>{u.name} ({u.code})</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Nome científico" error={e.scientificName?.message}>
            <Input {...form.register('scientificName')} />
          </Field>
          <Field label="Densidade" suffix="kg/m³" error={e.density?.message}>
            <Input type="number" step="1" {...form.register('density')} />
          </Field>
          <Field label="Observações" error={e.notes?.message} className="sm:col-span-2">
            <Textarea {...form.register('notes')} />
          </Field>
          <Controller
            control={form.control}
            name="active"
            render={({ field }) => (
              <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
                <Label htmlFor="m-active">Ativo (disponível em compras e fichas técnicas)</Label>
                <Switch id="m-active" checked={field.value} onCheckedChange={field.onChange} />
              </div>
            )}
          />
        </form>
      </SheetContent>
    </Dialog>
  );
}
