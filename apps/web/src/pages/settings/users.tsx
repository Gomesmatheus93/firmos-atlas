import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { ROLE_LABELS, ROLES, PERMISSIONS, formatDateTime, userSchema, type Role, type UserInput } from '@atlas/shared';
import { del, post, put } from '@/lib/api';
import { useAuth } from '@/lib/auth';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  privateNotesEnabled: boolean;
  lastLoginAt: string | null;
}

const RESOURCE_LABELS: Record<string, string> = {
  dashboard: 'Visão geral',
  compras: 'Compras',
  catalogo: 'Catálogo',
  producao: 'Produção',
  estoque_mp: 'Estoque MP',
  estoque_acabados: 'Estoque acabados',
  vendas: 'Vendas',
  entregas: 'Entregas',
  instalacoes: 'Instalações',
  financeiro: 'Financeiro',
  relatorios: 'Relatórios',
  configuracoes: 'Configurações',
  usuarios: 'Usuários',
  auditoria: 'Auditoria',
};

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: 'Acesso total, incluindo usuários e configurações.',
  GERENTE: 'Tudo, exceto gestão de usuários.',
  PRODUCAO: 'Produção e estoques; compras somente leitura.',
  VENDEDOR: 'Clientes, orçamentos e pedidos; entregas somente leitura.',
  FINANCEIRO: 'Financeiro e relatórios.',
};

export function UsersSettings() {
  const state = useListState({ sort: 'name', dir: 'asc' });
  const { data, isLoading } = useList<UserRow>('users', '/users', state);
  const [editing, setEditing] = useState<UserRow | null | 'new'>(null);
  const confirm = useConfirm();
  const { user: me } = useAuth();
  const remove = useApiMutation((id: string) => del(`/users/${id}`), { success: 'Usuário excluído.', invalidate: ['users'] });

  const columns: ColumnDef<UserRow, unknown>[] = [
    { accessorKey: 'name', header: 'Nome', enableSorting: false, cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
    { accessorKey: 'email', header: 'E-mail', enableSorting: false },
    { accessorKey: 'role', header: 'Perfil', enableSorting: false, cell: ({ row }) => <Badge tone="brand">{ROLE_LABELS[row.original.role]}</Badge> },
    { accessorKey: 'active', header: 'Situação', enableSorting: false, cell: ({ row }) => (row.original.active ? <Badge tone="success" dot>Ativo</Badge> : <Badge dot>Inativo</Badge>) },
    { accessorKey: 'lastLoginAt', header: 'Último acesso', enableSorting: false, cell: ({ row }) => <span className="text-muted-foreground">{formatDateTime(row.original.lastLoginAt)}</span> },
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
              hidden: row.original.id === me?.id,
              onSelect: async () => {
                if (await confirm({ title: `Excluir ${row.original.name}?`, description: 'O usuário perde o acesso imediatamente. O histórico de ações é mantido.', destructive: true, confirmText: 'Excluir' }))
                  remove.mutate(row.original.id);
              },
            },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <DataTable
        columns={columns}
        data={data?.data}
        total={data?.total}
        loading={isLoading}
        state={state}
        searchPlaceholder="Buscar por nome ou e-mail"
        onRowClick={(r) => setEditing(r)}
        toolbar={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Novo usuário
          </Button>
        }
        empty={{ icon: Users, title: 'Nenhum usuário', description: 'Convide a equipe para usar o sistema.' }}
      />
      <Card>
        <CardHeader>
          <CardTitle>Perfis de acesso</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ROLES.map((r) => (
            <div key={r} className="rounded-lg border p-3">
              <p className="text-sm font-semibold">{ROLE_LABELS[r]}</p>
              <p className="mt-1 text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {Object.entries(PERMISSIONS[r])
                  .map(([k, v]) => `${RESOURCE_LABELS[k] ?? k}${v === 'read' ? ' (leitura)' : ''}`)
                  .join(' · ')}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
      <UserSheet value={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function UserSheet({ value, onClose }: { value: UserRow | null | 'new'; onClose: () => void }) {
  const isNew = value === 'new';
  const row = value && value !== 'new' ? value : null;
  const { user: me, refreshUser } = useAuth();
  const form = useForm<UserInput>({
    resolver: zodResolver(userSchema),
    values: row
      ? { name: row.name, email: row.email, role: row.role, active: row.active, privateNotesEnabled: row.privateNotesEnabled, password: '' }
      : { name: '', email: '', role: 'VENDEDOR', active: true, privateNotesEnabled: false, password: '' },
  });
  const m = useApiMutation((b: UserInput) => (row ? put(`/users/${row.id}`, b) : post('/users', b)), {
    success: row ? 'Usuário atualizado.' : 'Usuário criado.',
    invalidate: ['users'],
    onSuccess: () => {
      if (row && row.id === me?.id) void refreshUser(); // o próprio admin: atualiza o menu na hora
      onClose();
    },
    setError: form.setError,
  });
  const e = form.formState.errors;
  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        title={isNew ? 'Novo usuário' : 'Editar usuário'}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>Cancelar</Button>
            <Button form="user-form" type="submit" loading={m.isPending}>Salvar</Button>
          </>
        }
      >
        <form id="user-form" className="space-y-4 p-5" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
          <Field label="Nome" required error={e.name?.message}>
            <Input {...form.register('name')} />
          </Field>
          <Field label="E-mail" required error={e.email?.message}>
            <Input type="email" {...form.register('email')} />
          </Field>
          <Field label="Perfil" required error={e.role?.message}>
            <NativeSelect {...form.register('role')}>
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label={isNew ? 'Senha inicial' : 'Nova senha'} required={isNew} error={e.password?.message} hint={isNew ? undefined : 'Deixe em branco para manter a atual'}>
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </Field>
          <Controller
            control={form.control}
            name="active"
            render={({ field }) => (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <Label htmlFor="u-active">Usuário ativo</Label>
                <Switch id="u-active" checked={field.value} onCheckedChange={field.onChange} />
              </div>
            )}
          />
          <Controller
            control={form.control}
            name="privateNotesEnabled"
            render={({ field }) => (
              <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="u-notes">Bloco de notas privado</Label>
                  <p className="text-xs text-muted-foreground">Libera a aba de anotações confidenciais, protegidas por uma senha só do usuário. Ninguém mais consegue ler, nem o administrador.</p>
                </div>
                <Switch id="u-notes" checked={!!field.value} onCheckedChange={field.onChange} />
              </div>
            )}
          />
        </form>
      </SheetContent>
    </Dialog>
  );
}
