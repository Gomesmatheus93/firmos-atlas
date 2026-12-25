import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, CalendarDays, ChevronDown, HandCoins, MessageCircle, Search, Users } from 'lucide-react';
import { formatCurrency, formatDate } from '@atlas/shared';
import { get } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { Stat } from '@/components/data/stat';
import { EmptyState } from '@/components/data/empty-state';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import type { TitleRow } from './types';

type Status = 'ATRASADO' | 'HOJE' | 'SEMANA' | 'EM_DIA';
interface CustomerDebt {
  customer: { id: string; name: string; whatsapp: string | null; phone: string | null };
  open: number;
  overdue: number;
  dueToday: number;
  dueWeek: number;
  daysLate: number;
  nextDue: string | null;
  status: Status;
  titles: TitleRow[];
}
interface Collections {
  summary: { open: number; overdue: number; overdueCustomers: number; dueToday: number; dueWeek: number; customers: number };
  customers: CustomerDebt[];
}

const STATUS: Record<Status, { label: string; tone: 'danger' | 'warning' | 'brand' | 'neutral' }> = {
  ATRASADO: { label: 'Em atraso', tone: 'danger' },
  HOJE: { label: 'Vence hoje', tone: 'warning' },
  SEMANA: { label: 'Vence na semana', tone: 'brand' },
  EM_DIA: { label: 'Em dia', tone: 'neutral' },
};
const FILTERS: { value: 'todos' | Status; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'ATRASADO', label: 'Em atraso' },
  { value: 'HOJE', label: 'Vence hoje' },
  { value: 'SEMANA', label: 'Próximos 7 dias' },
];

const remaining = (t: TitleRow) => Math.round((t.amount - t.paidAmount) * 100) / 100;

/** Número no formato do wa.me (com DDI 55). Vazio se o cliente não tem telefone. */
function waNumber(c: CustomerDebt['customer']) {
  const d = (c.whatsapp || c.phone || '').replace(/\D/g, '');
  if (d.length < 10) return '';
  return d.startsWith('55') && d.length >= 12 ? d : `55${d}`;
}

function chargeMessage(c: CustomerDebt, company: string) {
  const first = c.customer.name.split(' ')[0];
  const lines = c.titles.map((t) => {
    const parc = t.installmentsTotal > 1 ? ` (parcela ${t.installment}/${t.installmentsTotal})` : '';
    const when = t.overdue ? `venceu em ${formatDate(t.dueDate)}` : `vence em ${formatDate(t.dueDate)}`;
    return `• ${formatCurrency(remaining(t))}${parc}, ${when}`;
  });
  return [
    `Olá, ${first}! Tudo bem?`,
    `Passando para lembrar ${c.titles.length > 1 ? 'dos valores em aberto' : 'do valor em aberto'} com a ${company}:`,
    ...lines,
    `Total: ${formatCurrency(c.open)}.`,
    'Se já pagou, desconsidere esta mensagem. Obrigado!',
  ].join('\n');
}

export function CollectionsTab({ onPay, onOpen }: { onPay: (t: TitleRow) => void; onOpen: (id: string) => void }) {
  const t = useTenant();
  const { can } = useAuth();
  const q = useQuery({ queryKey: ['finance', 'collections'], queryFn: () => get<Collections>('/finance/collections') });
  const [filter, setFilter] = useState<'todos' | Status>('todos');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const s = q.data?.summary;

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (q.data?.customers ?? []).filter((c) => (filter === 'todos' || c.status === filter) && (!term || c.customer.name.toLowerCase().includes(term)));
  }, [q.data, filter, search]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Em atraso" value={formatCurrency(s?.overdue ?? 0)} icon={AlertTriangle} tone={s?.overdue ? 'danger' : 'default'} loading={q.isLoading} hint={`${s?.overdueCustomers ?? 0} cliente(s) para cobrar`} onClick={() => setFilter('ATRASADO')} />
        <Stat label="Vence hoje" value={formatCurrency(s?.dueToday ?? 0)} icon={CalendarClock} tone={s?.dueToday ? 'warning' : 'default'} loading={q.isLoading} onClick={() => setFilter('HOJE')} />
        <Stat label="Próximos 7 dias" value={formatCurrency(s?.dueWeek ?? 0)} icon={CalendarDays} loading={q.isLoading} onClick={() => setFilter('SEMANA')} />
        <Stat label="Total a receber" value={formatCurrency(s?.open ?? 0)} icon={Users} loading={q.isLoading} hint={`${s?.customers ?? 0} cliente(s) com valores em aberto`} onClick={() => setFilter('todos')} />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar cliente…" aria-label="Buscar cliente" className="h-10 rounded-xl bg-muted/40 pl-9" />
          </div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filtrar cobranças">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-ring', filter === f.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:text-foreground')}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {q.isLoading ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={HandCoins}
            title={q.data?.customers.length ? 'Nenhum cliente neste filtro' : 'Ninguém devendo'}
            description={q.data?.customers.length ? 'Troque o filtro para ver os demais clientes.' : 'Vendas a prazo ou no fiado aparecem aqui até serem recebidas.'}
          />
        ) : (
          <ul className="divide-y">
            {rows.map((c) => {
              const st = STATUS[c.status];
              const wa = waNumber(c.customer);
              const expanded = open === c.customer.id;
              return (
                <li key={c.customer.id}>
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                    <button type="button" onClick={() => setOpen(expanded ? null : c.customer.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left focus-ring rounded-lg" aria-expanded={expanded}>
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold', c.status === 'ATRASADO' ? 'bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300' : 'bg-brand-100 text-brand-700 dark:bg-brand-400/15 dark:text-brand-200')}>
                        {c.customer.name.split(' ').slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-semibold">{c.customer.name}</span>
                          <Badge tone={st.tone} dot>{st.label}</Badge>
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">
                          {c.status === 'ATRASADO'
                            ? `${formatCurrency(c.overdue)} em atraso há ${c.daysLate} dia(s)`
                            : c.nextDue
                              ? `Próximo vencimento: ${formatDate(c.nextDue)}`
                              : ''}
                          {' · '}
                          {c.titles.length} parcela(s)
                        </span>
                      </span>
                      <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')} />
                    </button>
                    <div className="flex items-center gap-2 sm:justify-end">
                      <div className="mr-auto text-left sm:mr-2 sm:text-right">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Em aberto</p>
                        <p className={cn('font-display text-lg font-bold tabular-nums', c.status === 'ATRASADO' && 'text-destructive')}>{formatCurrency(c.open)}</p>
                      </div>
                      {wa ? (
                        <Button asChild variant="outline" size="sm" className="border-emerald-300 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/10">
                          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(chargeMessage(c, t.companyName))}`} target="_blank" rel="noopener noreferrer">
                            <MessageCircle /> Cobrar
                          </a>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground" title="Cadastre o WhatsApp ou telefone do cliente">sem telefone</span>
                      )}
                    </div>
                  </div>
                  {expanded && (
                    <div className="bg-muted/30 px-4 pb-4 sm:pl-[4.25rem]">
                      <ul className="divide-y rounded-xl border bg-card">
                        {c.titles.map((x) => (
                          <li key={x.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                            <button type="button" className="min-w-0 flex-1 text-left hover:text-primary" onClick={() => onOpen(x.id)}>
                              <span className="block truncate font-medium">{x.description}</span>
                              <span className="text-xs text-muted-foreground">
                                {x.installmentsTotal > 1 ? `Parcela ${x.installment}/${x.installmentsTotal} · ` : ''}
                                <span className={cn(x.overdue && 'font-semibold text-destructive')}>{x.overdue ? 'Venceu' : 'Vence'} em {formatDate(x.dueDate)}</span>
                                {x.paidAmount > 0 && ` · já pago ${formatCurrency(x.paidAmount)}`}
                              </span>
                            </button>
                            <span className="font-semibold tabular-nums">{formatCurrency(remaining(x))}</span>
                            {can('financeiro', 'write') && (
                              <Button size="sm" variant="secondary" onClick={() => onPay(x)}>
                                <HandCoins /> Receber
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">
        O botão “Cobrar” abre o WhatsApp com a mensagem pronta para você revisar e enviar. Nada é enviado automaticamente.
      </p>
    </div>
  );
}
