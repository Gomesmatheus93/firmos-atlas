import * as React from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Bell, KeyRound, LogOut, Menu, Monitor, Moon, Search, Sun, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import { changePasswordSchema, ROLE_LABELS } from '@atlas/shared';
import { useAuth } from '@/lib/auth';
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
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-2 border-b bg-card/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/70 lg:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label="Abrir menu">
        <Menu className="!size-5" />
      </Button>

      <button
        type="button"
        onClick={onSearch}
        className="flex h-9 w-full max-w-md items-center gap-2 rounded-lg border bg-muted/60 px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-ring"
        aria-label="Buscar (Ctrl+K)"
      >
        <Search className="h-4 w-4" aria-hidden />
        <span className="truncate">Buscar ou criar…</span>
        <span className="ml-auto hidden items-center gap-0.5 sm:flex">
          <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <Notifications />
        <DropdownMenu>
          <Tooltip content="Tema">
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Alternar tema">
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
            <button type="button" className="ml-1 flex items-center gap-2 rounded-lg p-1 pr-2 transition-colors hover:bg-accent focus-ring" aria-label="Menu do usuário">
              <Avatar>
                <AvatarFallback>{initials(user?.name ?? '?')}</AvatarFallback>
              </Avatar>
              <span className="hidden text-left md:block">
                <span className="block max-w-[140px] truncate text-sm font-medium leading-tight">{user?.name}</span>
                <span className="block text-xs leading-tight text-muted-foreground">{user ? ROLE_LABELS[user.role] : ''}</span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-medium text-foreground">{user?.name}</p>
              <p className="truncate text-xs">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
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

function Notifications() {
  const { data } = useAlerts();
  const items = data?.items ?? [];
  const Icon = { danger: AlertCircle, warning: AlertTriangle, info: Info };
  const color = { danger: 'text-destructive', warning: 'text-warning', info: 'text-sky-600' };
  return (
    <Popover>
      <Tooltip content="Alertas">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" aria-label={`Alertas (${items.length})`}>
            <Bell />
            {items.length > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">
                {items.length > 9 ? '9+' : items.length}
              </span>
            )}
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="end" className="w-[22rem] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="text-sm font-semibold">Alertas</p>
          <span className="text-xs text-muted-foreground">{items.length} pendente(s)</span>
        </div>
        <ul className="max-h-96 overflow-y-auto p-1 scrollbar-thin">
          {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Tudo em dia por aqui. 🎉</li>}
          {items.slice(0, 30).map((a) => {
            const I = Icon[a.severity];
            return (
              <li key={a.id}>
                <Link to={a.href} className="flex gap-3 rounded-md px-3 py-2 transition-colors hover:bg-accent focus-ring">
                  <I className={cn('mt-0.5 h-4 w-4 shrink-0', color[a.severity])} aria-hidden />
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
