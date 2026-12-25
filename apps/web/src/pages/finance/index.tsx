import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownCircle, ArrowUpCircle, HandCoins, Landmark, LayoutGrid, LineChart, ScrollText } from 'lucide-react';
import { useAuth, useTenant } from '@/lib/auth';
import { PageHeader } from '@/components/layout/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { FinanceOverview } from './overview';
import { CollectionsTab } from './collections-tab';
import { TitlesTab } from './titles-tab';
import { CashflowTab } from './cashflow-tab';
import { StatementTab } from './statement-tab';
import { AccountsTab } from './accounts';
import { TitleSheet } from './title-sheet';
import { PayDialog } from './pay-dialog';
import { TitleFormSheet } from './title-form';
import type { Kind, TitleRow } from './types';

export default function FinancePage() {
  const t = useTenant();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'visao';
  const [openId, setOpenId] = useState<string | null>(null);
  const [paying, setPaying] = useState<TitleRow | null>(null);
  const [form, setForm] = useState<{ open: boolean; kind: Kind; initial?: TitleRow | null }>({ open: false, kind: 'PAGAR' });
  const go = (aba: string, f?: string) => setParams({ aba, ...(f ? { f } : {}) }, { replace: true });
  const title = t.vertical.labels.modules.financeiro;

  useEffect(() => {
    if (params.get('novo') === 'lancamento' && can('financeiro', 'write')) {
      setForm({ open: true, kind: 'PAGAR' });
      params.delete('novo');
      setParams(params, { replace: true });
    }
    const id = params.get('titulo');
    if (id) {
      setOpenId(id);
      params.delete('titulo');
      setParams(params, { replace: true });
    }
  }, [params, setParams, can]);

  const titleProps = (kind: Kind) => ({
    kind,
    initialStatus: params.get('f') ?? undefined,
    onOpen: setOpenId,
    onPay: setPaying,
    onEdit: (x: TitleRow) => setForm({ open: true, kind: x.kind, initial: x }),
    onNew: () => setForm({ open: true, kind }),
  });

  return (
    <>
      <PageHeader title={title} description="Cobranças de clientes, contas a receber e a pagar, baixas com multa e juros, fluxo de caixa e extrato." breadcrumbs={[{ label: 'Administração' }, { label: title }]} />
      <Tabs value={tab} onValueChange={(v) => go(v)}>
        <TabsList>
          <TabsTrigger value="visao"><LayoutGrid /> Visão geral</TabsTrigger>
          <TabsTrigger value="cobrancas"><HandCoins /> Cobranças</TabsTrigger>
          <TabsTrigger value="receber"><ArrowDownCircle /> A receber</TabsTrigger>
          <TabsTrigger value="pagar"><ArrowUpCircle /> A pagar</TabsTrigger>
          <TabsTrigger value="fluxo"><LineChart /> Fluxo de caixa</TabsTrigger>
          <TabsTrigger value="extrato"><ScrollText /> Extrato</TabsTrigger>
          <TabsTrigger value="contas"><Landmark /> Contas</TabsTrigger>
        </TabsList>
        <TabsContent value="visao"><FinanceOverview go={go} /></TabsContent>
        <TabsContent value="cobrancas"><CollectionsTab onPay={setPaying} onOpen={setOpenId} /></TabsContent>
        <TabsContent value="receber"><TitlesTab key={`r${params.get('f') ?? ''}`} {...titleProps('RECEBER')} /></TabsContent>
        <TabsContent value="pagar"><TitlesTab key={`p${params.get('f') ?? ''}`} {...titleProps('PAGAR')} /></TabsContent>
        <TabsContent value="fluxo"><CashflowTab /></TabsContent>
        <TabsContent value="extrato"><StatementTab onOpen={setOpenId} /></TabsContent>
        <TabsContent value="contas"><AccountsTab /></TabsContent>
      </Tabs>
      <TitleSheet id={openId} onClose={() => setOpenId(null)} onPay={setPaying} onEdit={(x) => setForm({ open: true, kind: x.kind, initial: x })} />
      <PayDialog title={paying} onClose={() => setPaying(null)} />
      <TitleFormSheet open={form.open} kind={form.kind} initial={form.initial} onClose={() => setForm({ open: false, kind: form.kind })} />
    </>
  );
}
