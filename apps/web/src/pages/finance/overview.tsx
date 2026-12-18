import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { addMonths, endOfMonth, format, startOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, Building2, CalendarClock, Landmark, Wallet } from 'lucide-react';
import { formatCurrency } from '@atlas/shared';
import { get } from '@/lib/api';
import { Stat } from '@/components/data/stat';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/misc';
import { ChartTooltip, LegendItems, axisProps, compactBRL, useChartColors } from '@/components/charts/chart-kit';
import type { Account } from './types';

interface Summary {
  receivable: { value: number; count: number };
  receivableOverdue: { value: number; count: number };
  receivableWeek: { value: number; count: number };
  payable: { value: number; count: number };
  payableOverdue: { value: number; count: number };
  payableWeek: { value: number; count: number };
  receivedMonth: number;
  paidMonth: number;
  balance: number;
}
export interface Cashflow { opening: number; buckets: { date: string; in: number; out: number; forecastIn: number; forecastOut: number }[] }

export function FinanceOverview({ go }: { go: (tab: string, status?: string) => void }) {
  const s = useQuery({ queryKey: ['finance', 'summary'], queryFn: () => get<Summary>('/finance/summary') });
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: () => get<Account[]>('/finance/accounts') });
  const L = s.isLoading;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Saldo em contas" value={formatCurrency(s.data?.balance ?? 0)} icon={Wallet} loading={L} hint="Soma das contas ativas" />
        <Stat label="A receber" value={formatCurrency(s.data?.receivable.value ?? 0)} icon={ArrowDownCircle} loading={L} hint={`${s.data?.receivable.count ?? 0} título(s) · ${formatCurrency(s.data?.receivableWeek.value ?? 0)} nos próximos 7 dias`} onClick={() => go('receber')} />
        <Stat label="A pagar" value={formatCurrency(s.data?.payable.value ?? 0)} icon={ArrowUpCircle} loading={L} hint={`${s.data?.payable.count ?? 0} título(s) · ${formatCurrency(s.data?.payableWeek.value ?? 0)} nos próximos 7 dias`} onClick={() => go('pagar')} />
        <Stat label="Recebido − pago no mês" value={formatCurrency((s.data?.receivedMonth ?? 0) - (s.data?.paidMonth ?? 0))} icon={CalendarClock} loading={L} hint={`Entradas ${formatCurrency(s.data?.receivedMonth ?? 0)} · saídas ${formatCurrency(s.data?.paidMonth ?? 0)}`} />
        <Stat label="Recebíveis vencidos" value={formatCurrency(s.data?.receivableOverdue.value ?? 0)} icon={AlertTriangle} tone={s.data?.receivableOverdue.count ? 'danger' : 'default'} loading={L} hint={`${s.data?.receivableOverdue.count ?? 0} título(s) — cobrar clientes`} onClick={() => go('receber', 'VENCIDO')} />
        <Stat label="Contas vencidas" value={formatCurrency(s.data?.payableOverdue.value ?? 0)} icon={AlertTriangle} tone={s.data?.payableOverdue.count ? 'warning' : 'default'} loading={L} hint={`${s.data?.payableOverdue.count ?? 0} título(s) a pagar em atraso`} onClick={() => go('pagar', 'VENCIDO')} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <MonthlyCashflow />
        <Card className="p-4">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><Landmark className="h-4 w-4 text-muted-foreground" /> Contas</h3>
          {accounts.isLoading ? <Skeleton className="h-32" /> : (
            <ul className="divide-y">
              {accounts.data?.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2">{a.type === 'CAIXA' ? <Wallet className="h-4 w-4 text-muted-foreground" /> : <Building2 className="h-4 w-4 text-muted-foreground" />}<span><span className="font-medium">{a.name}</span>{!a.active && <span className="text-xs text-muted-foreground"> (inativa)</span>}<br /><span className="text-xs text-muted-foreground">{a.bankName ?? (a.type === 'CAIXA' ? 'Caixa físico' : 'Banco')}</span></span></span>
                  <span className={`font-semibold tabular-nums ${a.balance < 0 ? 'text-destructive' : ''}`}>{formatCurrency(a.balance)}</span>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => go('contas')} className="mt-2 text-xs font-medium text-primary hover:underline">Gerenciar contas e categorias</button>
        </Card>
      </div>
    </div>
  );
}

/** Entradas × saídas por mês: 6 meses realizados + 3 previstos, com saldo projetado no fim de cada mês. */
function MonthlyCashflow() {
  const SERIES = useChartColors();
  const now = new Date();
  const from = format(startOfMonth(addMonths(now, -5)), 'yyyy-MM-dd');
  const to = format(endOfMonth(addMonths(now, 3)), 'yyyy-MM-dd');
  const q = useQuery({ queryKey: ['finance', 'cashflow', 'month', from, to], queryFn: () => get<Cashflow>('/finance/cashflow', { from, to, group: 'month' }) });
  const data = useMemo(() => {
    if (!q.data) return [];
    let bal = q.data.opening;
    return Array.from({ length: 9 }, (_, i) => {
      const m = startOfMonth(addMonths(now, i - 5));
      const key = format(m, 'yyyy-MM-dd');
      const b = q.data.buckets.find((x) => x.date === key) ?? { in: 0, out: 0, forecastIn: 0, forecastOut: 0 };
      bal += b.in - b.out + b.forecastIn - b.forecastOut;
      return { label: format(m, 'MMM/yy', { locale: ptBR }), in: b.in, out: b.out, inF: b.forecastIn || undefined, outF: b.forecastOut || undefined, balance: Math.round(bal * 100) / 100 };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);
  return (
    <Card className="p-4 xl:col-span-2">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">Fluxo de caixa mensal</h3>
          <p className="text-xs text-muted-foreground">Realizado nos últimos 6 meses e previsto (títulos em aberto) para os próximos 3. Vencidos entram no mês atual.</p>
        </div>
        <LegendItems items={[{ label: 'Entradas', color: SERIES.in }, { label: 'Saídas', color: SERIES.out }, { label: 'Previsto', color: SERIES.muted, dashed: true }, { label: 'Saldo projetado', color: SERIES.text, line: true }]} />
      </div>
      {q.isLoading ? <Skeleton className="h-72" /> : (
        <div className="h-72" role="img" aria-label="Gráfico de entradas e saídas por mês com saldo projetado">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke={SERIES.grid} />
              <XAxis dataKey="label" {...axisProps(SERIES)} />
              <YAxis {...axisProps(SERIES)} tickFormatter={compactBRL} width={64} />
              <Tooltip cursor={{ fill: SERIES.grid, opacity: 0.5 }} content={<ChartTooltip />} />
              <Bar dataKey="in" name="Entradas" stackId="in" fill={SERIES.in} stroke={SERIES.card} strokeWidth={1} maxBarSize={22} />
              <Bar dataKey="inF" name="Entradas previstas" stackId="in" fill={SERIES.in} fillOpacity={0.28} stroke={SERIES.in} strokeDasharray="3 2" radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Bar dataKey="out" name="Saídas" stackId="out" fill={SERIES.out} stroke={SERIES.card} strokeWidth={1} maxBarSize={22} />
              <Bar dataKey="outF" name="Saídas previstas" stackId="out" fill={SERIES.out} fillOpacity={0.28} stroke={SERIES.out} strokeDasharray="3 2" radius={[4, 4, 0, 0]} maxBarSize={22} />
              <Line dataKey="balance" name="Saldo projetado" type="monotone" stroke={SERIES.text} strokeWidth={2} dot={{ r: 3, fill: SERIES.text, stroke: SERIES.card, strokeWidth: 2 }} activeDot={{ r: 5 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
