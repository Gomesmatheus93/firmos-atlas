import { useSearchParams } from 'react-router-dom';
import { FileText, ReceiptText, Users } from 'lucide-react';
import { useTenant } from '@/lib/auth';
import { PageHeader } from '@/components/layout/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { OrdersTab } from './orders-tab';
import { CustomersTab } from './customers';

export default function SalesPage() {
  const t = useTenant();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? (params.get('novo') === 'pedido' ? 'orcamentos' : 'pedidos');
  const title = t.vertical.labels.modules.vendas;
  return (
    <>
      <PageHeader title={title} description="Do orçamento ao pedido: reserva de estoque, ordens de produção, contas a receber, entregas e instalações." breadcrumbs={[{ label: 'Operação' }, { label: title }]} />
      <Tabs value={tab} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="pedidos"><ReceiptText /> Pedidos</TabsTrigger>
          <TabsTrigger value="orcamentos"><FileText /> Orçamentos</TabsTrigger>
          <TabsTrigger value="clientes"><Users /> Clientes</TabsTrigger>
        </TabsList>
        <TabsContent value="pedidos"><OrdersTab key="p" quotes={false} /></TabsContent>
        <TabsContent value="orcamentos"><OrdersTab key="o" quotes /></TabsContent>
        <TabsContent value="clientes"><CustomersTab /></TabsContent>
      </Tabs>
    </>
  );
}
