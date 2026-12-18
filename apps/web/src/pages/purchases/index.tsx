import { useSearchParams } from 'react-router-dom';
import { ShoppingBasket, Trees, Truck } from 'lucide-react';
import { useTenant } from '@/lib/auth';
import { PageHeader } from '@/components/layout/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { PurchasesTab } from './purchases-tab';
import { SuppliersTab } from './suppliers';
import { MaterialsTable } from './materials';

export default function PurchasesPage() {
  const t = useTenant();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'compras';
  return (
    <>
      <PageHeader
        title={t.vertical.labels.modules.compras}
        description="Compras de matéria-prima, fornecedores e espécies. O recebimento alimenta o estoque e o contas a pagar."
        breadcrumbs={[{ label: 'Operação' }, { label: t.vertical.labels.modules.compras }]}
      />
      <Tabs value={tab} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="compras"><ShoppingBasket /> Compras</TabsTrigger>
          <TabsTrigger value="fornecedores"><Truck /> Fornecedores</TabsTrigger>
          <TabsTrigger value="especies"><Trees /> {t.vertical.labels.materials}</TabsTrigger>
        </TabsList>
        <TabsContent value="compras"><PurchasesTab /></TabsContent>
        <TabsContent value="fornecedores"><SuppliersTab /></TabsContent>
        <TabsContent value="especies"><MaterialsTable /></TabsContent>
      </Tabs>
    </>
  );
}
