import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Area, AreaChart, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, CalendarDays, CircleAlert, Factory, Info, Landmark, Minus, Plus, Receipt, ShoppingBag, ShoppingBasket, TrendingUp, type LucideIcon } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { ORDER_STATUS_META, formatCurrency, formatDate, type OrderStatus } from '@atlas/shared';
import { get } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { cn, greeting } from '@/lib/utils';
import { useAlerts, type AlertItem } from '@/hooks/use-alerts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Skeleton, Tooltip } from '@/components/ui/misc';
import { StatusBadge } from '@/components/ui/badge';
import { ChartTooltip, LegendItems, axisProps, compactBRL, useChartColors } from '@/components/charts/chart-kit';

interface Kpi { key: string; label: string; value: number; format: 'money' | 'int'; previous?: number; spark?: number[]; hint: string; href?: string; tone?: 'danger' }
interface OpItem { key: string; label: string; value: string; hint: string; href?: string; tone?: 'danger' | 'warning' }
interface Dashboard {
  today: string;
  kpis: Kpi[];
  revenue?: { year: number; years: number[]; months: { label: string; current: number | null; previous: number }[]; total: number; previousTotal: number };
  operational: OpItem[];
  latestOrders?: { id: string; number: number; status: OrderStatus; issueDate: string; total: number; customer: { name: string } }[];
}

const fmt = (v: number, f: 'money' | 'int') => (f === 'money' ? formatCurrency(v) : v.toLocaleString('pt-BR'));
const variation = (cur: number, prev?: number) => (prev === undefined || prev === 0 ? null : ((cur - prev) / Math.abs(prev)) * 100);

function Delta({ cur, prev, label, onBrand = false }: { cur: number; prev?: number; label: string; onBrand?: boolean }) {
  const v = variation(cur, prev);
  if (v === null) return <span className={cn('text-xs', onBrand ? 'text-white/70' : 'text-muted-foreground')}>{prev === 0 ? `sem base ${label}` : ''}</span>;
  const up = v > 0.5;
  const down = v < -0.5;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs', onBrand ? 'text-white/75' : 'text-muted-foreground')}>
      <span
        className={cn(
          'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-semibold',
          onBrand ? 'bg-white/15 text-white' : up ? 'bg-success/10 text-success' : down ? 'bg-destructive/10 text-destructive' : 'bg-muted',
        )}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
      </span>
      {label}
    </span>
  );
}

function Sparkline({ data, color, id }: { data: number[]; color: string; id: string }) {
  return (
    <div className="h-10 w-24 shrink-0" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.map((v, i) => ({ i, v }))} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
          <defs>
            <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area dataKey="v" stroke={color} strokeWidth={2} fill={`url(#spark-${id})`} dot={false} isAnimationActive={false} type="monotone" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ícone e cor de cada indicador (pela chave que a API envia). */
const KPI_STYLE: Record<string, { icon: LucideIcon; tile: string }> = {
  revenue: { icon: TrendingUp, tile: 'bg-brand-100 text-brand-700 dark:bg-brand-400/15 dark:text-brand-200' },
  orders: { icon: ShoppingBag, tile: 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-200' },
  ticket: { icon: Receipt, tile: 'bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-200' },
  cash: { icon: Landmark, tile: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-200' },
  overdue: { icon: CircleAlert, tile: 'bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-200' },
  ops: { icon: Factory, tile: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-200' },
};
const kpiStyle = (key: string) => KPI_STYLE[key] ?? { icon: Activity, tile: 'bg-muted text-muted-foreground' };

function KpiCard({ k, color, featured = false }: { k: Kpi; color: string; featured?: boolean }) {
  const st = kpiStyle(k.key);
  const info = (
    <Tooltip content={<span className="block max-w-[240px]">{k.hint}</span>}>
      <span tabIndex={0} className={cn('ml-auto rounded focus-ring', featured ? 'text-white/70 hover:text-white' : 'text-muted-foreground/70 hover:text-foreground')} aria-label={`Como é calculado: ${k.hint}`}>
        <Info className="h-4 w-4" />
      </span>
    </Tooltip>
  );
  const body = featured ? (
    // destaque: cartão na cor da marca (acompanha o white label)
    <div className="relative flex h-full flex-col gap-3 overflow-hidden rounded-xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 p-5 text-white shadow-lg shadow-brand-700/20 transition-transform hover:-translate-y-0.5">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-white/10" />
      <div aria-hidden className="pointer-events-none absolute -bottom-20 right-10 h-40 w-40 rounded-full bg-highlight/25 blur-2xl" />
      <div className="relative flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 ring-1 ring-inset ring-white/20"><st.icon className="h-[18px] w-[18px]" aria-hidden /></span>
        <span className="truncate text-sm font-medium text-white/85">{k.label}</span>
        {info}
      </div>
      <p className="relative truncate font-display text-3xl font-extrabold tabular-nums tracking-tight" title={fmt(k.value, k.format)}>{fmt(k.value, k.format)}</p>
      <div className="relative mt-auto flex min-h-10 items-end justify-between gap-2">
        {k.previous !== undefined ? <Delta cur={k.value} prev={k.previous} label="vs. mês ant." onBrand /> : <span />}
        {k.spark && <Sparkline data={k.spark} color="#ffffff" id={`${k.key}-f`} />}
      </div>
    </div>
  ) : (
    <Card className={cn('flex h-full flex-col gap-3 p-5 transition-all', k.href && 'hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-card')}>
      <div className="flex items-center gap-2.5">
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', st.tile)}><st.icon className="h-[18px] w-[18px]" aria-hidden /></span>
        <span className="truncate text-sm font-medium text-muted-foreground">{k.label}</span>
        {info}
      </div>
      <p className={cn('truncate font-display text-[1.75rem] font-bold leading-tight tabular-nums tracking-tight', k.tone === 'danger' && 'text-destructive')} title={fmt(k.value, k.format)}>{fmt(k.value, k.format)}</p>
      {k.previous !== undefined || k.spark ? (
        <div className="mt-auto flex min-h-10 items-end justify-between gap-2">
          {k.previous !== undefined ? <Delta cur={k.value} prev={k.previous} label="vs. mês ant." /> : <span />}
          {k.spark && <Sparkline data={k.spark} color={color} id={k.key} />}
        </div>
      ) : (
        k.href && (
          <span className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-primary">
            Ver detalhes <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        )
      )}
    </Card>
  );
  return k.href ? <Link to={k.href} className="rounded-xl focus-ring">{body}</Link> : body;
}

function RevenueChart({ data, year, onYear }: { data: NonNullable<Dashboard['revenue']>; year: number; onYear: (y: number) => void }) {
  const c = useChartColors();
  const hasPrev = data.previousTotal > 0;
  return (
    <Card className="flex flex-col p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight">Faturamento mensal</h2>
          <p className="text-sm text-muted-foreground">
            {formatCurrency(data.total)} em {data.year}
            {data.previousTotal > 0 && <> · {formatCurrency(data.previousTotal)} em {data.year - 1}</>}
          </p>
        </div>
        <NativeSelect className="h-9 w-auto rounded-lg text-xs" value={year} onChange={(e) => onYear(Number(e.target.value))} aria-label="Ano">
          {data.years.map((y) => (<option key={y} value={y}>{y}</option>))}
        </NativeSelect>
      </div>
      {hasPrev && <div className="mt-3"><LegendItems items={[{ label: String(data.year), color: c.in }, { label: String(data.year - 1), color: c.muted, line: true, dashed: true }]} /></div>}
      <div className="mt-3 h-64" role="img" aria-label={`Faturamento mensal de ${data.year}${hasPrev ? ` comparado a ${data.year - 1}` : ''}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data.months} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="rev-bar" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={c.in} stopOpacity={1} />
                <stop offset="100%" stopColor={c.in} stopOpacity={0.55} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="label" {...axisProps(c)} />
            <YAxis {...axisProps(c)} tickFormatter={compactBRL} width={72} />
            <RTooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip />} />
            <Bar dataKey="current" name={String(data.year)} fill="url(#rev-bar)" radius={[6, 6, 0, 0]} maxBarSize={34} />
            {hasPrev && <Line dataKey="previous" name={String(data.year - 1)} stroke={c.muted} strokeDasharray="4 4" strokeWidth={2} dot={false} type="monotone" />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

const SEV = {
  danger: { icon: CircleAlert, cls: 'bg-destructive/10 text-destructive' },
  warning: { icon: AlertTriangle, cls: 'bg-warning/10 text-warning' },
  info: { icon: Info, cls: 'bg-muted text-muted-foreground' },
} as const;

function AlertsCard({ items, loading }: { items: AlertItem[]; loading: boolean }) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between border-b px-5 py-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-bold tracking-tight"><Bell className="h-[18px] w-[18px] text-primary" aria-hidden /> Alertas</h2>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', items.length ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success')}>
          {items.length} {items.length === 1 ? 'pendência' : 'pendências'}
        </span>
      </div>
      {loading ? (
        <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-success/10 text-success"><Bell className="h-5 w-5" aria-hidden /></span>
          <p className="text-sm font-medium">Tudo em dia</p>
          <p className="text-xs text-muted-foreground">Nenhuma pendência no momento.</p>
        </div>
      ) : (
        <ul className="max-h-[372px] divide-y overflow-y-auto scrollbar-thin">
          {items.map((a) => {
            const S = SEV[a.severity];
            return (
              <li key={a.id}>
                <Link to={a.href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/50 focus-ring">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', S.cls)}>
                    <S.icon className="h-4 w-4" aria-label={a.severity === 'danger' ? 'Crítico' : a.severity === 'warning' ? 'Atenção' : 'Informativo'} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{a.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{a.description}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function OperationalCard({ items }: { items: OpItem[] }) {
  return (
    <Card>
      <div className="border-b px-5 py-4">
        <h2 className="font-display text-lg font-bold tracking-tight">Resumo operacional</h2>
        <p className="text-xs text-muted-foreground">Passe o mouse no ícone para ver como cada número é calculado.</p>
      </div>
      <dl className="divide-y">
        {items.map((o) => {
          const value = <dd className={cn('text-right text-sm font-semibold tabular-nums', o.tone === 'danger' && 'text-destructive')}>{o.value}</dd>;
          return (
            <div key={o.key} className="flex items-center gap-2 px-5 py-3 transition-colors hover:bg-muted/40">
              <dt className="flex min-w-0 flex-1 items-center gap-1.5 text-sm text-muted-foreground">
                <span className="truncate">{o.href ? <Link to={o.href} className="hover:text-foreground hover:underline">{o.label}</Link> : o.label}</span>
                <Tooltip content={<span className="block max-w-[260px]">{o.hint}</span>}>
                  <span tabIndex={0} className="shrink-0 rounded focus-ring" aria-label={`Fórmula: ${o.hint}`}><Info className="h-3.5 w-3.5" /></span>
                </Tooltip>
              </dt>
              {value}
            </div>
          );
        })}
      </dl>
    </Card>
  );
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const t = useTenant();
  const [year, setYear] = useState<number | undefined>();
  const q = useQuery({ queryKey: ['dashboard', year ?? 'atual'], queryFn: () => get<Dashboard>('/dashboard', year ? { year } : {}), placeholderData: (prev) => prev });
  const alerts = useAlerts();
  const c = useChartColors();
  const d = q.data;

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <CalendarDays className="h-4 w-4" aria-hidden />
            <span className="first-letter:uppercase">{format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR })}</span>
          </p>
          <h1 className="mt-1 truncate font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            {greeting()}, {user?.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.vertical.labels.dashboardSubtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {t.modules.compras && can('compras', 'write') && (
            <Button asChild variant="outline">
              <Link to="/compras?novo=compra"><ShoppingBasket /> Nova compra</Link>
            </Button>
          )}
          {t.modules.vendas && can('vendas', 'write') && (
            <Button asChild>
              <Link to="/vendas?novo=pedido"><Plus /> Novo pedido</Link>
            </Button>
          )}
        </div>
      </div>
      <div className="space-y-5">
        {!d ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        ) : (
          d.kpis.length > 0 && (
            <div className={cn('grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0', d.kpis.length >= 5 ? 'lg:grid-cols-6 2xl:grid-cols-5 lg:[&>*:nth-child(-n+3)]:col-span-2 lg:[&>*:nth-child(n+4)]:col-span-3 2xl:[&>*]:!col-span-1' : d.kpis.length === 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3')}>
              {d.kpis.map((k, i) => <KpiCard key={k.key} k={k} color={c.brand} featured={i === 0 && k.key === 'revenue'} />)}
            </div>
          )
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="min-w-0 lg:col-span-2">{d?.revenue ? <RevenueChart data={d.revenue} year={d.revenue.year} onYear={setYear} /> : !d ? <Skeleton className="h-[360px]" /> : d.operational.length > 0 && <OperationalCard items={d.operational} />}</div>
          <AlertsCard items={alerts.data?.items ?? []} loading={alerts.isLoading} />
        </div>

        {d && (d.revenue || d.latestOrders) && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 [&>*]:min-w-0">
            {d.revenue && d.operational.length > 0 && <OperationalCard items={d.operational} />}
            {d.latestOrders && (
              <Card className={cn(d.revenue && d.operational.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3')}>
                <div className="flex items-center justify-between border-b px-5 py-4">
                  <h2 className="font-display text-lg font-bold tracking-tight">Últimos pedidos</h2>
                  {can('vendas') && <Link to="/vendas" className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-brand-100 dark:bg-brand-400/10">Ver todos <ArrowRight className="h-3.5 w-3.5" /></Link>}
                </div>
                {d.latestOrders.length === 0 ? (
                  <p className="p-8 text-center text-sm text-muted-foreground">Nenhum pedido ainda.</p>
                ) : (
                  <ul className="divide-y">
                    {d.latestOrders.map((o) => (
                      <li key={o.id}>
                        <Link to={`/vendas/pedidos/${o.id}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 px-5 py-3 transition-colors hover:bg-muted/50 focus-ring sm:grid-cols-[36px_1fr_120px_110px]">
                          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700 dark:bg-brand-400/15 dark:text-brand-200">
                            {o.customer.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{o.customer.name}</span>
                            <span className="block text-xs text-muted-foreground">{docNumber(t, 'order', o.number)} · {formatDate(o.issueDate)}</span>
                          </span>
                          <span className="text-right text-sm font-semibold tabular-nums sm:order-last">{formatCurrency(o.total)}</span>
                          <span className="col-span-2 col-start-2 flex items-center gap-2 sm:col-span-1 sm:col-start-auto">
                            <StatusBadge value={o.status} meta={ORDER_STATUS_META} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        )}
      </div>
    </>
  );
}
