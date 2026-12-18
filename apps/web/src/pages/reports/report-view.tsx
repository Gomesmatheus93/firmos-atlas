import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCurrency, formatDate } from '@atlas/shared';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';
import { ChartTooltip, LegendItems, axisProps, compactBRL, useChartColors } from '@/components/charts/chart-kit';
import { cn } from '@/lib/utils';

export type ColType = 'text' | 'int' | 'money' | 'percent' | 'qty' | 'date';
export interface ReportData {
  title: string;
  description: string;
  columns: { key: string; label: string; type: ColType }[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number | null>;
  chart?: { type: 'bar' | 'line'; x: string; series: { key: string; label: string }[] };
  notes?: string;
}

export function formatCell(v: string | number | null | undefined, type: ColType): string {
  if (v === null || v === undefined || v === '') return '—';
  switch (type) {
    case 'money': return formatCurrency(Number(v));
    case 'percent': return `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    case 'qty': return Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
    case 'int': return Number(v).toLocaleString('pt-BR');
    case 'date': return formatDate(String(v));
    default: return String(v);
  }
}
const numeric = (t: ColType) => t !== 'text' && t !== 'date';

export function csvRows(r: ReportData) {
  const raw = (v: string | number | null | undefined, t: ColType) => (v === null || v === undefined ? '' : t === 'date' ? formatDate(String(v)) : typeof v === 'string' ? v.replace(/\u2003/g, '  ') : v);
  return [r.columns.map((c) => c.label), ...r.rows.map((row) => r.columns.map((c) => raw(row[c.key], c.type))), ...(r.totals ? [r.columns.map((c) => raw(r.totals![c.key], c.type))] : [])];
}

export function ReportTable({ report, print }: { report: ReportData; print?: boolean }) {
  return (
    <Table className={cn(print && 'text-[11px]')}>
      <THead>
        <TR className="hover:bg-transparent">
          {report.columns.map((c) => (<TH key={c.key} className={cn(numeric(c.type) && 'text-right', print && 'h-7 px-2 text-[10px]')}>{c.label}</TH>))}
        </TR>
      </THead>
      <TBody>
        {report.rows.map((row, i) => (
          <TR key={i} className={cn('hover:bg-muted/40', row.strong ? 'bg-muted/40 font-semibold' : '')}>
            {report.columns.map((c) => {
              const v = row[c.key];
              const neg = c.type === 'money' && typeof v === 'number' && v < 0;
              return (
                <TD key={c.key} className={cn(numeric(c.type) && 'text-right tabular-nums', c.key === 'abc' && 'font-semibold', neg && 'text-destructive', print && 'whitespace-normal px-2 py-1')}>
                  {c.key === 'abc' ? <span className={cn('inline-flex h-5 w-5 items-center justify-center rounded text-[11px]', v === 'A' ? 'bg-brand-100 text-brand-800 dark:bg-brand-400/20 dark:text-brand-100' : 'bg-muted')}>{v}</span> : <span className="whitespace-pre">{formatCell(v, c.type)}</span>}
                </TD>
              );
            })}
          </TR>
        ))}
        {!report.rows.length && <TR><TD colSpan={report.columns.length} className="py-10 text-center text-muted-foreground">Sem dados no período.</TD></TR>}
        {report.totals && (
          <TR className="border-t-2 bg-muted/50 font-semibold hover:bg-muted/50">
            {report.columns.map((c) => (<TD key={c.key} className={cn(numeric(c.type) && 'text-right tabular-nums', print && 'px-2 py-1')}>{report.totals![c.key] === undefined ? '' : formatCell(report.totals![c.key], c.type)}</TD>))}
          </TR>
        )}
      </TBody>
    </Table>
  );
}

/** Gráfico do relatório: colunas por período, barras horizontais (top 10) por nome, ou linhas (≤ 3 séries). */
export function ReportChart({ report, height = 260 }: { report: ReportData; height?: number }) {
  const c = useChartColors();
  const ch = report.chart;
  if (!ch || !report.rows.length) return null;
  const colType = (k: string) => report.columns.find((x) => x.key === k)?.type ?? 'money';
  const fmt = (k: string) => (v: number) => formatCell(v, colType(k));
  const yFmt = colType(ch.series[0]!.key) === 'money' ? compactBRL : (v: number) => formatCell(v, colType(ch.series[0]!.key));
  const colors = ch.series.length === 1 ? [c.brand] : [c.in, c.out, c.third];
  const legend = ch.series.length > 1 && <LegendItems items={ch.series.map((s, i) => ({ label: s.label, color: colors[i]!, line: ch.type === 'line' }))} />;
  const periodX = ['month', 'range'].includes(ch.x);

  if (ch.type === 'line') {
    return (
      <div className="space-y-2">
        {legend}
        <div style={{ height }} role="img" aria-label={`Gráfico: ${report.title}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={report.rows} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey={ch.x} {...axisProps(c)} minTickGap={16} />
              <YAxis {...axisProps(c)} tickFormatter={yFmt} width={64} />
              <Tooltip content={<ChartTooltip format={fmt(ch.series[0]!.key)} />} />
              {ch.series.map((s, i) => (<Line key={s.key} dataKey={s.key} name={s.label} stroke={colors[i]} strokeWidth={2} dot={{ r: 3, fill: colors[i], stroke: c.card, strokeWidth: 2 }} connectNulls type="monotone" />))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }
  if (periodX) {
    return (
      <div className="space-y-2">
        {legend}
        <div style={{ height }} role="img" aria-label={`Gráfico: ${report.title}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={report.rows} margin={{ top: 8, right: 12, left: 4, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey={ch.x} {...axisProps(c)} />
              <YAxis {...axisProps(c)} tickFormatter={yFmt} width={64} />
              <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip format={fmt(ch.series[0]!.key)} />} />
              {ch.series.map((s, i) => (<Bar key={s.key} dataKey={s.key} name={s.label} fill={colors[i]} radius={[4, 4, 0, 0]} maxBarSize={36} />))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    );
  }
  const top = [...report.rows].sort((a, b) => Number(b[ch.series[0]!.key] ?? 0) - Number(a[ch.series[0]!.key] ?? 0)).slice(0, 10);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">Top {top.length} por {ch.series[0]!.label.toLowerCase()}</p>
      <div style={{ height: Math.max(160, top.length * 30) }} role="img" aria-label={`Gráfico: ${report.title}`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={top} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }}>
            <CartesianGrid horizontal={false} stroke={c.grid} />
            <XAxis type="number" {...axisProps(c)} tickFormatter={yFmt} />
            <YAxis type="category" dataKey={ch.x} {...axisProps(c)} width={190} tickFormatter={(v: string) => (v.length > 28 ? `${v.slice(0, 27)}…` : v)} />
            <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip format={fmt(ch.series[0]!.key)} />} />
            <Bar dataKey={ch.series[0]!.key} name={ch.series[0]!.label} fill={colors[0]} radius={[0, 4, 4, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
