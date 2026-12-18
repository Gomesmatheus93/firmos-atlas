import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { addDays, format } from 'date-fns';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatDate } from '@atlas/shared';
import { get } from '@/lib/api';
import { downloadCsv } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ChartTooltip, axisProps, compactBRL, useChartColors } from '@/components/charts/chart-kit';
import type { Cashflow } from './overview';
import { Download } from 'lucide-react';

/** Fluxo diário projetado: saldo de hoje + previstos (vencidos contam hoje). */
export function CashflowTab() {
  const SERIES = useChartColors();
  const [days, setDays] = useState(30);
  const from = format(new Date(), 'yyyy-MM-dd');
  const to = format(addDays(new Date(), days), 'yyyy-MM-dd');
  const q = useQuery({ queryKey: ['finance', 'cashflow', 'day', from, to], queryFn: () => get<Cashflow>('/finance/cashflow', { from, to, group: 'day' }) });
  const rows = useMemo(() => {
    if (!q.data) return [];
    let bal = q.data.opening;
    return q.data.buckets.map((b) => {
      const net = b.in - b.out + b.forecastIn - b.forecastOut;
      bal += net;
      return { ...b, entradas: b.in + b.forecastIn, saidas: b.out + b.forecastOut, net, balance: Math.round(bal * 100) / 100, label: format(new Date(`${b.date}T12:00:00`), 'dd/MM') };
    });
  }, [q.data]);
  const chart = q.data ? [{ label: 'Hoje', balance: q.data.opening }, ...rows] : [];
  const min = rows.reduce((m, r) => Math.min(m, r.balance), q.data?.opening ?? 0);
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold">Saldo projetado</h3>
            <p className="text-xs text-muted-foreground">Saldo atual em contas {formatCurrency(q.data?.opening ?? 0)} + recebimentos − pagamentos previstos. Menor saldo no período: <strong className={min < 0 ? 'text-destructive' : 'text-foreground'}>{formatCurrency(min)}</strong></p>
          </div>
          <div className="flex items-center gap-2">
            <NativeSelect value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-8 w-auto text-xs" aria-label="Horizonte">
              {[15, 30, 60, 90].map((d) => (<option key={d} value={d}>Próximos {d} dias</option>))}
            </NativeSelect>
            <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => downloadCsv(`fluxo-de-caixa-${from}.csv`, [['Data', 'Entradas', 'Saídas', 'Líquido', 'Saldo projetado'], ...rows.map((r) => [formatDate(r.date), r.entradas, r.saidas, r.net, r.balance])])}><Download /> CSV</Button>
          </div>
        </div>
        {q.isLoading ? <Skeleton className="h-56" /> : (
          <div className="h-56" role="img" aria-label="Gráfico do saldo projetado por dia">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <defs><linearGradient id="balFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES.in} stopOpacity={0.25} /><stop offset="100%" stopColor={SERIES.in} stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke={SERIES.grid} />
                <XAxis dataKey="label" {...axisProps(SERIES)} minTickGap={24} />
                <YAxis {...axisProps(SERIES)} tickFormatter={compactBRL} width={64} />
                {min < 0 && <ReferenceLine y={0} stroke="#dc2626" strokeDasharray="4 3" />}
                <Tooltip content={<ChartTooltip />} />
                <Area dataKey="balance" name="Saldo projetado" type="stepAfter" stroke={SERIES.in} strokeWidth={2} fill="url(#balFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
      <Card className="overflow-hidden">
        <div className="max-h-[480px] overflow-auto scrollbar-thin">
          <Table>
            <THead><TR className="hover:bg-transparent"><TH>Data</TH><TH className="text-right">Entradas</TH><TH className="text-right">Saídas</TH><TH className="text-right">Líquido do dia</TH><TH className="text-right">Saldo projetado</TH></TR></THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.date} className="hover:bg-muted/40">
                  <TD>{formatDate(r.date)}{r.date === from && <span className="ml-2 text-xs text-muted-foreground">(inclui vencidos)</span>}</TD>
                  <TD className="text-right tabular-nums">{r.entradas ? formatCurrency(r.entradas) : '—'}</TD>
                  <TD className="text-right tabular-nums">{r.saidas ? formatCurrency(r.saidas) : '—'}</TD>
                  <TD className={`text-right tabular-nums ${r.net < 0 ? 'text-destructive' : ''}`}>{formatCurrency(r.net)}</TD>
                  <TD className={`text-right font-medium tabular-nums ${r.balance < 0 ? 'text-destructive' : ''}`}>{formatCurrency(r.balance)}</TD>
                </TR>
              ))}
              {!q.isLoading && !rows.length && <TR><TD colSpan={5} className="py-8 text-center text-muted-foreground">Nenhum vencimento no período.</TD></TR>}
            </TBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
