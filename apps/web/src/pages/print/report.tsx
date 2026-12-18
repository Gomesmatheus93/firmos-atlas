import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDate } from '@atlas/shared';
import { get } from '@/lib/api';
import { PrintLayout } from '@/components/print/print-layout';
import { defaultRange, reportMeta } from '../reports/catalog';
import { ReportChart, ReportTable, type ReportData } from '../reports/report-view';

export default function PrintReportPage() {
  const { key = '' } = useParams();
  const [params] = useSearchParams();
  const meta = reportMeta(key);
  const from = params.get('de') ?? defaultRange()[0];
  const to = params.get('ate') ?? defaultRange()[1];
  const { data } = useQuery({ queryKey: ['reports', key, meta.period ? from : '', meta.period ? to : ''], queryFn: () => get<ReportData>(`/reports/${key}`, meta.period ? { from, to } : {}) });
  return (
    <PrintLayout
      title={data?.title ?? meta.label}
      subtitle={meta.period && from && to ? <p>Período: {formatDate(from)} a {formatDate(to)}</p> : <p>Posição em {formatDate(new Date().toISOString())}</p>}
      ready={!!data}
      autoPrint={params.has('auto')}
    >
      {!data ? <p className="text-center text-sm text-neutral-500">Carregando…</p> : (
        <>
          <p className="text-[11px] text-neutral-600">{data.description}</p>
          {data.chart && <div className="break-inside-avoid"><ReportChart report={data} height={200} /></div>}
          <ReportTable report={data} print />
          {data.notes && <p className="text-[10px] text-neutral-500">{data.notes}</p>}
        </>
      )}
    </PrintLayout>
  );
}
