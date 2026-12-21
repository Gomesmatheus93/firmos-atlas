import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { FileText, Loader2, Plus, Search, User, Tag } from 'lucide-react';
import { useAuth, useTenant } from '@/lib/auth';
import { visibleNav } from '@/lib/nav';
import { get } from '@/lib/api';
import { useDebounced } from '@/hooks/use-list';

interface SearchHit {
  type: 'cliente' | 'produto' | 'pedido' | 'fornecedor';
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}

const itemCls =
  'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground [&_svg]:size-4 [&_svg]:text-muted-foreground';

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const tenant = useTenant();
  const { can, user } = useAuth();
  const [query, setQuery] = React.useState('');
  const q = useDebounced(query, 250);
  const groups = visibleNav(tenant, (r) => can(r), user);
  const L = tenant.vertical.labels.modules;

  const search = useQuery({
    queryKey: ['search', q],
    queryFn: () => get<SearchHit[]>('/search', { q }),
    enabled: open && q.trim().length >= 2,
  });

  const go = (to: string) => {
    onOpenChange(false);
    setQuery('');
    navigate(to);
  };

  const creates = [
    { label: 'Novo pedido / orçamento', to: '/vendas?novo=pedido', ok: can('vendas', 'write') },
    { label: 'Novo cliente', to: '/vendas?aba=clientes&novo=cliente', ok: can('vendas', 'write') },
    { label: `Nova compra (${L.compras.toLowerCase()})`, to: '/compras?novo=compra', ok: can('compras', 'write') },
    { label: 'Nova ordem de produção', to: '/producao?novo=op', ok: can('producao', 'write') },
    { label: 'Novo produto', to: '/catalogo?novo=produto', ok: can('catalogo', 'write') },
    { label: 'Novo lançamento financeiro', to: '/financeiro?novo=lancamento', ok: can('financeiro', 'write') },
  ].filter((c) => c.ok);

  const icon = (t: SearchHit['type']) => (t === 'cliente' || t === 'fornecedor' ? <User /> : t === 'produto' ? <Tag /> : <FileText />);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-lift data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
          <DialogPrimitive.Title className="sr-only">Busca e comandos</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Navegue pelo sistema, busque registros ou crie novos.</DialogPrimitive.Description>
          <Command label="Busca global" shouldFilter={q.trim().length < 2}>
            <div className="flex items-center gap-2 border-b px-4">
              <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder="Buscar clientes, produtos, pedidos ou ir para…"
                className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              {search.isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2 scrollbar-thin">
              <Command.Empty className="py-8 text-center text-sm text-muted-foreground">Nada encontrado.</Command.Empty>
              {q.trim().length >= 2 && search.data && search.data.length > 0 && (
                <Command.Group heading="Resultados" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
                  {search.data.map((h) => (
                    <Command.Item key={`${h.type}-${h.id}`} value={`${h.type} ${h.title} ${h.id}`} onSelect={() => go(h.href)} className={itemCls}>
                      {icon(h.type)}
                      <div className="min-w-0">
                        <p className="truncate">{h.title}</p>
                        {h.subtitle && <p className="truncate text-xs text-muted-foreground">{h.subtitle}</p>}
                      </div>
                      <span className="ml-auto text-xs capitalize text-muted-foreground">{h.type}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              {q.trim().length < 2 && (
                <>
                  {creates.length > 0 && (
                    <Command.Group heading="Criar" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
                      {creates.map((c) => (
                        <Command.Item key={c.to} value={`criar ${c.label}`} onSelect={() => go(c.to)} className={itemCls}>
                          <Plus /> {c.label}
                        </Command.Item>
                      ))}
                    </Command.Group>
                  )}
                  {groups.map((g) => (
                    <Command.Group key={g.label} heading={g.label} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
                      {g.items.map((i) => (
                        <Command.Item key={i.to} value={`ir ${i.label}`} onSelect={() => go(i.to)} className={itemCls}>
                          <i.icon /> {i.label}
                        </Command.Item>
                      ))}
                    </Command.Group>
                  ))}
                </>
              )}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
