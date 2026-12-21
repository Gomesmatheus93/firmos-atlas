import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bell, BellRing, ChevronDown, Factory, FileText, KeyRound, LogOut, Menu, Monitor, Moon, Plus, Search, ShoppingBasket, Sun, Tag, UserPlus, Wallet, AlertTriangle, AlertCircle, Info, type LucideIcon } from 'lucide-react';
import { changePasswordSchema, ROLE_LABELS } from '@atlas/shared';
import { useAuth, useTenant } from '@/lib/auth';
import { useThemeMode } from '@/lib/theme-mode';
import { useAlerts } from '@/hooks/use-alerts';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, Kbd, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui/misc';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { Field } from '@/components/form/field';
import { cn, initials } from '@/lib/utils';

export function Header({ onMenu, onSearch }: { onMenu: () => void; onSearch: () => void }) {
  const { user, logout } = useAuth();
  const { mode, pref, setPref } = useThemeMode();
  const [pwOpen, setPwOpen] = React.useState(false);
  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b bg-card/80 px-4 backdrop-blur-md supports-[backdrop-filter]:bg-card/70 sm:gap-3 lg:px-8">
      <Button variant="ghost" size="icon" className="rounded-xl lg:hidden" onClick={onMenu} aria-label="Abrir menu">
        <Menu className="!size-5" />
      </Button>

      <button
        type="button"
        onClick={onSearch}
        className="group flex h-10 w-full min-w-0 max-w-md items-center gap-2.5 rounded-xl border border-transparent bg-muted/70 px-3.5 text-sm text-muted-foreground transition-all hover:border-border hover:bg-card hover:shadow-soft focus-ring"
        aria-label="Buscar (Ctrl+K)"
      >
        <Search className="h-4 w-4 shrink-0 transition-colors group-hover:text-primary" aria-hidden />
        <span className="truncate">Buscar clientes, pedidos, produtos…</span>
        <span className="ml-auto hidden items-center gap-0.5 lg:flex">
          <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-1.5">
        <QuickCreate />
        <Notifications />
        <DropdownMenu>
          <Tooltip content="Tema">
            {/* no celular o tema fica no menu do usuário */}
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="hidden h-10 w-10 rounded-xl text-muted-foreground hover:text-foreground sm:inline-flex" aria-label="Alternar tema">
                {mode === 'dark' ? <Moon /> : <Sun />}
              </Button>
            </DropdownMenuTrigger>
          </Tooltip>
          <DropdownMenuContent>
            <DropdownMenuLabel>Aparência</DropdownMenuLabel>
            {(
              [
                ['light', 'Claro', Sun],
                ['dark', 'Escuro', Moon],
                ['system', 'Seguir o sistema', Monitor],
              ] as const
            ).map(([v, l, Icon]) => (
              <DropdownMenuItem key={v} onSelect={() => setPref(v)} className={cn(pref === v && 'font-semibold')}>
                <Icon /> {l}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setPref(null)}>Usar padrão da empresa</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ml-1 flex items-center gap-2.5 rounded-xl border border-transparent p-1 pr-2 transition-all hover:border-border hover:bg-card hover:shadow-soft focus-ring sm:border-l-border sm:pl-3" aria-label="Menu do usuário">
              <Avatar className="h-9 w-9">
                <AvatarFallback className="bg-gradient-to-br from-primary to-highlight text-white">{initials(user?.name ?? '?')}</AvatarFallback>
              </Avatar>
              <span className="hidden text-left md:block">
                <span className="block max-w-[140px] truncate text-sm font-semibold leading-tight">{user?.name}</span>
                <span className="block text-xs leading-tight text-muted-foreground">{user ? ROLE_LABELS[user.role] : ''}</span>
              </span>
              <ChevronDown className="hidden h-4 w-4 text-muted-foreground md:block" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuLabel className="flex items-center gap-3 font-normal">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary to-highlight text-xs font-bold text-white" aria-hidden>
                {initials(user?.name ?? '?')}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-foreground">{user?.name}</span>
                <span className="block truncate text-xs">{user?.email}</span>
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="sm:hidden" onSelect={() => setPref(mode === 'dark' ? 'light' : 'dark')}>
              {mode === 'dark' ? <Sun /> : <Moon />} {mode === 'dark' ? 'Tema claro' : 'Tema escuro'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setPwOpen(true)}>
              <KeyRound /> Alterar senha
            </DropdownMenuItem>
            <DropdownMenuItem destructive onSelect={() => logout()}>
              <LogOut /> Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </header>
  );
}

/** Botão "Novo": atalhos de criação conforme permissões e módulos ligados da empresa. */
function QuickCreate() {
  const { can } = useAuth();
  const t = useTenant();
  const navigate = useNavigate();
  const m = t.modules;
  const L = t.vertical.labels;
  const items: { label: string; to: string; icon: LucideIcon; ok: boolean }[] = [
    { label: 'Novo pedido / orçamento', to: '/vendas?novo=pedido', icon: FileText, ok: m.vendas && can('vendas', 'write') },
    { label: 'Novo cliente', to: '/vendas?aba=clientes&novo=cliente', icon: UserPlus, ok: m.vendas && can('vendas', 'write') },
    { label: `Nova ${L.purchase.toLowerCase()}`, to: '/compras?novo=compra', icon: ShoppingBasket, ok: m.compras && can('compras', 'write') },
    { label: 'Nova ordem de produção', to: '/producao?novo=op', icon: Factory, ok: m.producao && can('producao', 'write') },
    { label: `Novo ${L.product.toLowerCase()}`, to: '/catalogo?novo=produto', icon: Tag, ok: m.catalogo && can('catalogo', 'write') },
    { label: 'Novo lançamento financeiro', to: '/financeiro?novo=lancamento', icon: Wallet, ok: m.financeiro && can('financeiro', 'write') },
  ].filter((i) => i.ok);
  if (!items.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="h-10 rounded-xl px-3 sm:px-4" aria-label="Criar novo">
          <Plus /> <span className="hidden sm:inline">Novo</span>
          <ChevronDown className="hidden opacity-80 sm:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Criar</DropdownMenuLabel>
        {items.map((i) => (
          <DropdownMenuItem key={i.to} onSelect={() => navigate(i.to)}>
            <i.icon /> {i.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Notifications() {
  const { data } = useAlerts();
  const items = data?.items ?? [];
  const Icon = { danger: AlertCircle, warning: AlertTriangle, info: Info };
  const color = { danger: 'bg-destructive/10 text-destructive', warning: 'bg-warning/10 text-warning', info: 'bg-sky-500/10 text-sky-600' };
  return (
    <Popover>
      <Tooltip content="Alertas">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative h-10 w-10 rounded-xl text-muted-foreground hover:text-foreground" aria-label={`Alertas (${items.length})`}>
            {items.length > 0 ? <BellRing /> : <Bell />}
            {items.length > 0 && (
              <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white ring-2 ring-card">
                {items.length > 9 ? '9+' : items.length}
              </span>
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl p-0">
        <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
          <p className="font-display text-base font-bold">Alertas</p>
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', items.length ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success')}>
            {items.length} {items.length === 1 ? 'pendência' : 'pendências'}
          </span>
        </div>
        <ul className="max-h-96 overflow-y-auto p-1 scrollbar-thin">
          {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Tudo em dia por aqui.</li>}
          {items.slice(0, 30).map((a) => {
            const I = Icon[a.severity];
            return (
              <li key={a.id}>
                <Link to={a.href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent focus-ring">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', color[a.severity])}>
                    <I className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{a.title}</span>
                    <span className="block text-xs text-muted-foreground">{a.description}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

const pwSchema = changePasswordSchema.extend({ confirm: z.string() }).refine((v) => v.confirm === v.newPassword, {
  message: 'As senhas não conferem',
  path: ['confirm'],
});

function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const form = useForm<z.infer<typeof pwSchema>>({ resolver: zodResolver(pwSchema), defaultValues: { currentPassword: '', newPassword: '', confirm: '' } });
  const m = useApiMutation((v: z.infer<typeof pwSchema>) => post('/auth/change-password', v), {
    success: 'Senha alterada com sucesso.',
    onSuccess: () => {
      form.reset();
      onOpenChange(false);
    },
  });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Alterar senha" size="sm">
        <form className="space-y-4 p-5" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          <Field label="Senha atual" error={e.currentPassword?.message}>
            <Input type="password" autoComplete="current-password" {...form.register('currentPassword')} />
          </Field>
          <Field label="Nova senha" error={e.newPassword?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('newPassword')} />
          </Field>
          <Field label="Confirmar nova senha" error={e.confirm?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" loading={m.isPending}>
              Salvar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
