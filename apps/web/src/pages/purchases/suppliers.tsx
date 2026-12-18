import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Trash2, Truck } from 'lucide-react';
import { formatCurrency, formatDate, formatDocument, formatPhone, supplierSchema, type SupplierInput } from '@atlas/shared';
import { del, post, put } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { useConfirm } from '@/components/ui/confirm';
import { Field } from '@/components/form/field';

export interface SupplierRow {
  id: string;
  name: string;
  document: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  city: string | null;
  state: string | null;
  notes: string | null;
  totalPurchased: number;
  purchases: number;
  lastPurchase: string | null;
}

export function SuppliersTab() {
  const { can } = useAuth();
  const canWrite = can('compras', 'write');
  const [params] = useSearchParams();
  const state = useListState({ sort: 'name', dir: 'asc', search: params.get('busca') ?? undefined });
  const { data, isLoading } = useList<SupplierRow>('suppliers', '/suppliers', state);
  const [editing, setEditing] = useState<SupplierRow | null | 'new'>(null);
  const confirm = useConfirm();
  const remove = useApiMutation((id: string) => del(`/suppliers/${id}`), { success: 'Fornecedor excluído.', invalidate: ['suppliers', 'options'] });

  const columns: ColumnDef<SupplierRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'Fornecedor',
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.name}</p>
          <p className="text-xs text-muted-foreground">{formatDocument(row.original.document) || 'Sem documento'}</p>
        </div>
      ),
    },
    { id: 'contact', header: 'Contato', enableSorting: false, cell: ({ row }) => <div className="text-sm">{row.original.contactName ?? '—'}<p className="text-xs text-muted-foreground">{formatPhone(row.original.phone)}</p></div> },
    { accessorKey: 'city', header: 'Cidade', cell: ({ row }) => (row.original.city ? `${row.original.city}${row.original.state ? `/${row.original.state}` : ''}` : '—') },
    { accessorKey: 'purchases', header: 'Compras', enableSorting: false, meta: { align: 'right' } },
    { accessorKey: 'totalPurchased', header: 'Total comprado', enableSorting: false, meta: { align: 'right' }, cell: ({ row }) => formatCurrency(row.original.totalPurchased) },
    { accessorKey: 'lastPurchase', header: 'Última compra', enableSorting: false, cell: ({ row }) => formatDate(row.original.lastPurchase) },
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
                  if (await confirm({ title: `Excluir ${row.original.name}?`, description: 'As compras já registradas são mantidas no histórico.', destructive: true, confirmText: 'Excluir' }))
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
        searchPlaceholder="Buscar por nome, CNPJ, cidade ou contato"
        onRowClick={canWrite ? (r) => setEditing(r) : undefined}
        toolbar={canWrite && <Button onClick={() => setEditing('new')}><Plus /> Novo fornecedor</Button>}
        empty={{ icon: Truck, title: 'Nenhum fornecedor cadastrado', description: 'Cadastre as madeireiras e distribuidores de quem você compra.', action: canWrite && <Button onClick={() => setEditing('new')}><Plus /> Cadastrar fornecedor</Button> }}
      />
      <SupplierSheet value={editing} onClose={() => setEditing(null)} />
    </>
  );
}

export function SupplierSheet({ value, onClose, onCreated }: { value: SupplierRow | null | 'new'; onClose: () => void; onCreated?: (id: string) => void }) {
  const row = value && value !== 'new' ? value : null;
  const form = useForm<SupplierInput>({
    resolver: zodResolver(supplierSchema),
    values: row
      ? { name: row.name, document: row.document ?? '', contactName: row.contactName ?? '', phone: row.phone ?? '', email: row.email ?? '', city: row.city ?? '', state: row.state ?? '', notes: row.notes ?? '' }
      : { name: '', document: '', contactName: '', phone: '', email: '', city: '', state: '', notes: '' },
  });
  const m = useApiMutation((b: SupplierInput) => (row ? put<{ id: string }>(`/suppliers/${row.id}`, b) : post<{ id: string }>('/suppliers', b)), {
    success: row ? 'Fornecedor atualizado.' : 'Fornecedor cadastrado.',
    invalidate: ['suppliers', 'options'],
    onSuccess: (r) => {
      if (!row) onCreated?.(r.id);
      onClose();
    },
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        title={row ? 'Editar fornecedor' : 'Novo fornecedor'}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button form="sup-form" type="submit" loading={m.isPending}>Salvar</Button>
          </>
        }
      >
        <form id="sup-form" className="grid gap-4 p-5 sm:grid-cols-2" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
          <Field label="Nome / razão social" required error={e.name?.message} className="sm:col-span-2">
            <Input {...form.register('name')} />
          </Field>
          <Field label="CNPJ / CPF" error={e.document?.message}>
            <Input {...form.register('document')} inputMode="numeric" />
          </Field>
          <Field label="Contato" error={e.contactName?.message}>
            <Input {...form.register('contactName')} />
          </Field>
          <Field label="Telefone" error={e.phone?.message}>
            <Input {...form.register('phone')} inputMode="tel" />
          </Field>
          <Field label="E-mail" error={e.email?.message}>
            <Input type="email" {...form.register('email')} />
          </Field>
          <Field label="Cidade" error={e.city?.message}>
            <Input {...form.register('city')} />
          </Field>
          <Field label="UF" error={e.state?.message}>
            <Input maxLength={2} className="uppercase" {...form.register('state')} />
          </Field>
          <Field label="Observações" error={e.notes?.message} className="sm:col-span-2">
            <Textarea {...form.register('notes')} placeholder="Prazo de entrega, espécies que fornece, documentação (DOF)…" />
          </Field>
        </form>
      </SheetContent>
    </Dialog>
  );
}
