import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { addMonths, endOfMonth, format, startOfMonth, startOfQuarter, startOfYear, subMonths } from 'date-fns';
import { Download, Printer } from 'lucide-react';
import { get } from '@/lib/api';
import { useTenant } from '@/lib/auth';
import { downloadCsv, cn } from '@/lib/utils';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/misc';
import { EmptyState } from '@/components/data/empty-state';
import { availableReports, defaultRange, reportMeta } from './catalog';
import { ReportChart, ReportTable, csvRows, type ReportData } from './report-view';

const ymd = (d: Date) => format(d, 'yyyy-MM-dd');
const PRESETS = [
  { key: '12m', label: 'Últimos 12 meses', range: () => [startOfMonth(subMonths(new Date(), 11)), new Date()] },
  { key: 'ano', label: 'Este ano', range: () => [startOfYear(new Date()), new Date()] },
  { key: 'tri', label: 'Este trimestre', range: () => [startOfQuarter(new Date()), new Date()] },
  { key: 'mes', label: 'Este mês', range: () => [startOfMonth(new Date()), new Date()] },
  { key: 'mesant', label: 'Mês anterior', range: () => [startOfMonth(addMonths(new Date(), -1)), endOfMonth(addMonths(new Date(), -1))] },
] as const;

export default function ReportsPage() {
  const t = useTenant();
  const REPORTS = availableReports(t.modules, t.vertical);
  const [params, setParams] = useSearchParams();
  const asked = params.get('r');
  const key = asked && REPORTS.some((r) => r.key === asked) ? asked : REPORTS[0]!.key;
  const meta = reportMeta(key);
  const from = params.get('de') ?? defaultRange()[0];
  const to = params.get('ate') ?? defaultRange()[1];
  const set = (patch: Record<string, string>) => setParams({ r: key, de: from, ate: to, ...patch }, { replace: true });
  const q = useQuery({ queryKey: ['reports', key, meta.period ? from : '', meta.period ? to : ''], queryFn: () => get<ReportData>(`/reports/${key}`, meta.period ? { from, to } : {}) });
  const title = t.vertical.labels.modules.relatorios;
  const groups = [...new Set(REPORTS.map((r) => r.group))];
  const printUrl = `/imprimir/relatorio/${key}?de=${from}&ate=${to}&auto=1`;

  return (
    <>
      <PageHeader title={title} description="Indicadores gerenciais com exportação em CSV e PDF (com a marca da empresa)." breadcrumbs={[{ label: 'Administração' }, { label: title }]} />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Relatórios" className="space-y-4">
          <NativeSelect className="lg:hidden" value={key} onChange={(e) => set({ r: e.target.value })} aria-label="Relatório">
            {REPORTS.map((r) => (<option key={r.key} value={r.key}>{r.group} — {r.label}</option>))}
          </NativeSelect>
          <div className="hidden space-y-4 lg:block">
            {groups.map((g) => (
              <div key={g}>
                <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
                <ul className="space-y-0.5">
                  {REPORTS.filter((r) => r.group === g).map((r) => (
                    <li key={r.key}>
                      <button type="button" onClick={() => set({ r: r.key })} aria-current={r.key === key ? 'page' : undefined} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors focus-ring', r.key === key ? 'bg-brand-100 font-medium text-brand-900 dark:bg-brand-400/15 dark:text-brand-100' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                        <r.icon className="h-4 w-4 shrink-0" /> {r.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </nav>
        <div className="min-w-0 space-y-4">
          <Card className="p-4">
            <div className="flex flex-col gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">{q.data?.title ?? meta.label}</h2>
                <p className="text-sm text-muted-foreground">{q.data?.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                {meta.period && (
                  <>
                    <NativeSelect className="h-8 w-auto text-xs" value="" onChange={(e) => { const p = PRESETS.find((x) => x.key === e.target.value); if (p) { const [a, b] = p.range(); set({ de: ymd(a), ate: ymd(b) }); } }} aria-label="Período rápido">
                      <option value="">Período…</option>
                      {PRESETS.map((p) => (<option key={p.key} value={p.key}>{p.label}</option>))}
                    </NativeSelect>
                    <Input type="date" aria-label="De" className="h-8 w-[140px] text-xs" value={from} onChange={(e) => e.target.value && set({ de: e.target.value })} />
                    <span className="text-xs text-muted-foreground">até</span>
                    <Input type="date" aria-label="Até" className="h-8 w-[140px] text-xs" value={to} onChange={(e) => e.target.value && set({ ate: e.target.value })} />
                  </>
                )}
                <span className="flex-1" />
                <Button size="sm" variant="outline" disabled={!q.data} onClick={() => q.data && downloadCsv(`${key}${meta.period ? `_${from}_${to}` : ''}.csv`, csvRows(q.data))}><Download /> CSV</Button>
                <Button size="sm" variant="outline" asChild><a href={printUrl} target="_blank" rel="noreferrer"><Printer /> PDF</a></Button>
              </div>
            </div>
            {q.data?.chart && <div className="mt-4 border-t pt-4"><ReportChart report={q.data} /></div>}
          </Card>
          {q.isLoading ? <Skeleton className="h-72" /> : q.error ? <EmptyState title="Não foi possível gerar o relatório" description={(q.error as Error).message} /> : q.data && (
            <Card className="overflow-hidden">
              <div className="max-h-[640px] overflow-auto scrollbar-thin"><ReportTable report={q.data} /></div>
              {q.data.notes && <p className="border-t px-4 py-2 text-xs text-muted-foreground">{q.data.notes}</p>}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
