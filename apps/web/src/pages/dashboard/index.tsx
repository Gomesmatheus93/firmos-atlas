import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, CircleAlert, Info, Minus } from 'lucide-react';
import { ORDER_STATUS_META, formatCurrency, formatDate, type OrderStatus } from '@atlas/shared';
import { get } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { cn, greeting } from '@/lib/utils';
import { useAlerts, type AlertItem } from '@/hooks/use-alerts';
import { PageHeader } from '@/components/layout/page-header';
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

function Delta({ cur, prev, label }: { cur: number; prev?: number; label: string }) {
  const v = variation(cur, prev);
  if (v === null) return <span className="text-xs text-muted-foreground">{prev === 0 ? `sem base ${label}` : ''}</span>;
  const up = v > 0.5;
  const down = v < -0.5;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
      <span className={cn('inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-medium', up && 'bg-success/10 text-success', down && 'bg-destructive/10 text-destructive')}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
      </span>
      {label}
    </span>
  );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  return (
    <div className="h-8 w-20 shrink-0" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data.map((v, i) => ({ i, v }))} margin={{ top: 4, right: 2, bottom: 4, left: 2 }}>
          <Line dataKey="v" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} type="monotone" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function KpiCard({ k, color }: { k: Kpi; color: string }) {
  const body = (
    <Card className={cn('flex h-full flex-col gap-2 p-4 transition-colors', k.href && 'hover:border-primary/40')}>
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
        {k.tone === 'danger' && <CircleAlert className="h-4 w-4 text-destructive" aria-hidden />}
        <span className="truncate">{k.label}</span>
        <Tooltip content={<span className="block max-w-[240px]">{k.hint}</span>}>
          <span tabIndex={0} className="ml-auto rounded focus-ring" aria-label={`Como é calculado: ${k.hint}`}>
            <Info className="h-3.5 w-3.5" />
          </span>
        </Tooltip>
      </div>
      <p className={cn('truncate text-2xl font-semibold tabular-nums tracking-tight', k.tone === 'danger' && 'text-destructive')} title={fmt(k.value, k.format)}>{fmt(k.value, k.format)}</p>
      <div className="mt-auto flex min-h-8 items-end justify-between gap-2">
        {k.previous !== undefined ? <Delta cur={k.value} prev={k.previous} label="vs. mês ant." /> : <span />}
        {k.spark && <Sparkline data={k.spark} color={color} />}
      </div>
    </Card>
  );
  return k.href ? <Link to={k.href} className="rounded-xl focus-ring">{body}</Link> : body;
}

function RevenueChart({ data, year, onYear }: { data: NonNullable<Dashboard['revenue']>; year: number; onYear: (y: number) => void }) {
  const c = useChartColors();
  const hasPrev = data.previousTotal > 0;
  return (
    <Card className="flex flex-col p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Faturamento mensal</h2>
          <p className="text-sm text-muted-foreground">
            {formatCurrency(data.total)} em {data.year}
            {data.previousTotal > 0 && <> · {formatCurrency(data.previousTotal)} em {data.year - 1}</>}
          </p>
        </div>
        <NativeSelect className="h-8 w-auto text-xs" value={year} onChange={(e) => onYear(Number(e.target.value))} aria-label="Ano">
          {data.years.map((y) => (<option key={y} value={y}>{y}</option>))}
        </NativeSelect>
      </div>
      {hasPrev && <div className="mt-3"><LegendItems items={[{ label: String(data.year), color: c.in }, { label: String(data.year - 1), color: c.muted, line: true, dashed: true }]} /></div>}
      <div className="mt-3 h-64" role="img" aria-label={`Faturamento mensal de ${data.year}${hasPrev ? ` comparado a ${data.year - 1}` : ''}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data.months} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="label" {...axisProps(c)} />
            <YAxis {...axisProps(c)} tickFormatter={compactBRL} width={72} />
            <RTooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip />} />
            <Bar dataKey="current" name={String(data.year)} fill={c.in} radius={[4, 4, 0, 0]} maxBarSize={32} />
            {hasPrev && <Line dataKey="previous" name={String(data.year - 1)} stroke={c.muted} strokeDasharray="4 4" strokeWidth={2} dot={false} type="monotone" />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

const SEV = {
  danger: { icon: CircleAlert, cls: 'text-destructive' },
  warning: { icon: AlertTriangle, cls: 'text-warning' },
  info: { icon: Info, cls: 'text-muted-foreground' },
} as const;

function AlertsCard({ items, loading }: { items: AlertItem[]; loading: boolean }) {
  return (
    <Card className="flex flex-col">
      <div className="flex items-center justify-between border-b px-5 py-4">
        <h2 className="flex items-center gap-2 font-semibold"><Bell className="h-4 w-4" aria-hidden /> Alertas</h2>
        <span className="text-xs text-muted-foreground">{items.length} {items.length === 1 ? 'pendência' : 'pendências'}</span>
      </div>
      {loading ? (
        <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : items.length === 0 ? (
        <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma pendência. Tudo em dia.</p>
      ) : (
        <ul className="max-h-[340px] divide-y overflow-y-auto scrollbar-thin">
          {items.map((a) => {
            const S = SEV[a.severity];
            return (
              <li key={a.id}>
                <Link to={a.href} className="flex gap-3 px-5 py-3 transition-colors hover:bg-muted/50 focus-ring">
                  <S.icon className={cn('mt-0.5 h-4 w-4 shrink-0', S.cls)} aria-label={a.severity === 'danger' ? 'Crítico' : a.severity === 'warning' ? 'Atenção' : 'Informativo'} />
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
        <h2 className="font-semibold">Resumo operacional</h2>
        <p className="text-xs text-muted-foreground">Passe o mouse (ou foque) no ícone para ver como cada número é calculado.</p>
      </div>
      <dl className="divide-y">
        {items.map((o) => {
          const value = <dd className={cn('text-right text-sm font-semibold tabular-nums', o.tone === 'danger' && 'text-destructive')}>{o.value}</dd>;
          return (
            <div key={o.key} className="flex items-center gap-2 px-5 py-2.5">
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
      <PageHeader title={`${greeting()}, ${user?.name.split(' ')[0]} 👋`} description={t.vertical.labels.dashboardSubtitle} />
      <div className="space-y-4">
        {!d ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        ) : (
          d.kpis.length > 0 && (
            <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0', d.kpis.length >= 5 ? 'lg:grid-cols-6 2xl:grid-cols-5 lg:[&>*:nth-child(-n+3)]:col-span-2 lg:[&>*:nth-child(n+4)]:col-span-3 2xl:[&>*]:!col-span-1' : d.kpis.length === 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3')}>
              {d.kpis.map((k) => <KpiCard key={k.key} k={k} color={c.brand} />)}
            </div>
          )
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <div className="min-w-0 lg:col-span-2">{d?.revenue ? <RevenueChart data={d.revenue} year={d.revenue.year} onYear={setYear} /> : !d ? <Skeleton className="h-[360px]" /> : d.operational.length > 0 && <OperationalCard items={d.operational} />}</div>
          <AlertsCard items={alerts.data?.items ?? []} loading={alerts.isLoading} />
        </div>

        {d && (d.revenue || d.latestOrders) && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
            {d.revenue && d.operational.length > 0 && <OperationalCard items={d.operational} />}
            {d.latestOrders && (
              <Card className={cn(d.revenue && d.operational.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3')}>
                <div className="flex items-center justify-between border-b px-5 py-4">
                  <h2 className="font-semibold">Últimos pedidos</h2>
                  {can('vendas') && <Link to="/vendas" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">Ver todos <ArrowRight className="h-3.5 w-3.5" /></Link>}
                </div>
                {d.latestOrders.length === 0 ? (
                  <p className="p-8 text-center text-sm text-muted-foreground">Nenhum pedido ainda.</p>
                ) : (
                  <ul className="divide-y">
                    {d.latestOrders.map((o) => (
                      <li key={o.id}>
                        <Link to={`/vendas/pedidos/${o.id}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-0.5 px-5 py-3 transition-colors hover:bg-muted/50 focus-ring sm:grid-cols-[90px_1fr_120px_110px]">
                          <span className="font-mono text-xs text-muted-foreground">{docNumber(t, 'order', o.number)}</span>
                          <span className="min-w-0 truncate text-sm font-medium">{o.customer.name}</span>
                          <span className="text-right text-sm tabular-nums sm:order-last">{formatCurrency(o.total)}</span>
                          <span className="col-span-3 flex items-center gap-2 sm:col-span-1">
                            <StatusBadge value={o.status} meta={ORDER_STATUS_META} />
                            <span className="text-xs text-muted-foreground sm:hidden">{formatDate(o.issueDate)}</span>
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
