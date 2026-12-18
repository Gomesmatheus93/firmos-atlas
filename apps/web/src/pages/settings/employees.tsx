import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { HardHat, Pencil, Plus, Trash2 } from 'lucide-react';
import { EMPLOYEE_ROLES, EMPLOYEE_ROLE_LABELS, employeeSchema, formatPhone, type EmployeeInput, type EmployeeRole } from '@atlas/shared';
import { del, post, put } from '@/lib/api';
import { useList, useListState } from '@/hooks/use-list';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { DataTable } from '@/components/data/data-table';
import { RowActions } from '@/components/data/row-actions';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Switch, Label } from '@/components/ui/misc';
import { useConfirm } from '@/components/ui/confirm';
import { Field } from '@/components/form/field';

interface EmployeeRow {
  id: string;
  name: string;
  role: EmployeeRole;
  phone: string | null;
  active: boolean;
}

export function EmployeesSettings() {
  const state = useListState({ sort: 'name', dir: 'asc' });
  const { data, isLoading } = useList<EmployeeRow>('employees', '/employees', state);
  const [editing, setEditing] = useState<EmployeeRow | null | 'new'>(null);
  const confirm = useConfirm();
  const remove = useApiMutation((id: string) => del(`/employees/${id}`), { success: 'Funcionário removido.', invalidate: ['employees', 'options'] });

  const columns: ColumnDef<EmployeeRow, unknown>[] = [
    { accessorKey: 'name', header: 'Nome', cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: 'role', header: 'Função', cell: ({ row }) => EMPLOYEE_ROLE_LABELS[row.original.role] ?? row.original.role },
    { accessorKey: 'phone', header: 'Telefone', enableSorting: false, cell: ({ row }) => formatPhone(row.original.phone) || '—' },
    { accessorKey: 'active', header: 'Situação', enableSorting: false, cell: ({ row }) => (row.original.active ? <Badge tone="success" dot>Ativo</Badge> : <Badge dot>Inativo</Badge>) },
    {
      id: 'actions',
      header: '',
      size: 48,
      cell: ({ row }) => (
        <RowActions
          actions={[
            { label: 'Editar', icon: Pencil, onSelect: () => setEditing(row.original) },
            {
              label: 'Excluir',
              icon: Trash2,
              destructive: true,
              onSelect: async () => {
                if (await confirm({ title: `Excluir ${row.original.name}?`, description: 'O histórico de produção, entregas e instalações é mantido.', destructive: true, confirmText: 'Excluir' }))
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
        searchPlaceholder="Buscar funcionário"
        filters={[{ key: 'role', label: 'Função', options: EMPLOYEE_ROLES.map((r) => ({ value: r, label: EMPLOYEE_ROLE_LABELS[r] })) }]}
        onRowClick={(r) => setEditing(r)}
        toolbar={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Novo funcionário
          </Button>
        }
        empty={{ icon: HardHat, title: 'Nenhum funcionário cadastrado', description: 'Cadastre marceneiros, motoristas e instaladores para usar na produção, entregas e instalações.' }}
      />
      <EmployeeSheet value={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function EmployeeSheet({ value, onClose }: { value: EmployeeRow | null | 'new'; onClose: () => void }) {
  const row = value && value !== 'new' ? value : null;
  const form = useForm<EmployeeInput>({
    resolver: zodResolver(employeeSchema),
    values: row ? { name: row.name, role: row.role, phone: row.phone ?? '', active: row.active } : { name: '', role: 'MARCENEIRO', phone: '', active: true },
  });
  const m = useApiMutation((b: EmployeeInput) => (row ? put(`/employees/${row.id}`, b) : post('/employees', b)), {
    success: row ? 'Funcionário atualizado.' : 'Funcionário cadastrado.',
    invalidate: ['employees', 'options'],
    onSuccess: onClose,
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        title={row ? 'Editar funcionário' : 'Novo funcionário'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button form="emp-form" type="submit" loading={m.isPending}>Salvar</Button>
          </>
        }
      >
        <form id="emp-form" className="space-y-4 p-5" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
          <Field label="Nome" required error={e.name?.message}>
            <Input {...form.register('name')} />
          </Field>
          <Field label="Função" required error={e.role?.message}>
            <NativeSelect {...form.register('role')}>
              {EMPLOYEE_ROLES.map((r) => (
                <option key={r} value={r}>{EMPLOYEE_ROLE_LABELS[r]}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Telefone / WhatsApp" error={e.phone?.message}>
            <Input {...form.register('phone')} inputMode="tel" />
          </Field>
          <Controller
            control={form.control}
            name="active"
            render={({ field }) => (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label htmlFor="e-active">Ativo</Label>
                <Switch id="e-active" checked={field.value} onCheckedChange={field.onChange} />
              </div>
            )}
          />
        </form>
      </SheetContent>
    </Dialog>
  );
}
