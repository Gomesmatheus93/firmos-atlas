import { useSearchParams } from 'react-router-dom';
import { Building2, Database, HardHat, History, ListChecks, Palette, Puzzle, Trees, Users, Wallet } from 'lucide-react';
import { useAuth, useTenant } from '@/lib/auth';
import { PageHeader } from '@/components/layout/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/misc';
import { BrandingSettings } from './branding';
import { CompanySettings } from './company';
import { UsersSettings } from './users';
import { ModulesSettings } from './modules';
import { PreferencesSettings } from './preferences';
import { EmployeesSettings } from './employees';
import { AuditSettings } from './audit';
import { BackupSettings } from './backup';
import { MaterialsTable } from '../purchases/materials';
import { CategoriesManager } from '../finance/categories';

export default function SettingsPage() {
  const { can } = useAuth();
  const t = useTenant();
  const [params, setParams] = useSearchParams();
  const tabs = [
    { id: 'marca', label: 'Marca e aparência', icon: Palette, el: <BrandingSettings />, ok: can('configuracoes', 'write') },
    { id: 'empresa', label: 'Empresa', icon: Building2, el: <CompanySettings />, ok: can('configuracoes', 'write') },
    { id: 'usuarios', label: 'Usuários e perfis', icon: Users, el: <UsersSettings />, ok: can('usuarios') },
    { id: 'modulos', label: 'Módulos', icon: Puzzle, el: <ModulesSettings />, ok: can('configuracoes', 'write') },
    { id: 'cadastros', label: 'Categorias, unidades e numeração', icon: ListChecks, el: <PreferencesSettings />, ok: can('configuracoes', 'write') },
    { id: 'materiais', label: t.vertical.labels.materials, icon: Trees, el: <MaterialsTable />, ok: can('configuracoes', 'write') },
    { id: 'financeiro', label: 'Categorias financeiras', icon: Wallet, el: <CategoriesManager />, ok: can('configuracoes', 'write') },
    { id: 'funcionarios', label: 'Funcionários', icon: HardHat, el: <EmployeesSettings />, ok: can('configuracoes', 'write') },
    { id: 'auditoria', label: 'Auditoria', icon: History, el: <AuditSettings />, ok: can('auditoria') },
    { id: 'backup', label: 'Backup', icon: Database, el: <BackupSettings />, ok: can('configuracoes', 'write') },
  ].filter((x) => x.ok);
  const current = tabs.find((x) => x.id === params.get('aba'))?.id ?? tabs[0]?.id;

  return (
    <>
      <PageHeader title="Configurações" description="Marca, empresa, usuários, cadastros auxiliares e preferências." breadcrumbs={[{ label: 'Administração' }, { label: 'Configurações' }]} />
      <Tabs value={current} onValueChange={(v) => setParams({ aba: v }, { replace: true })}>
        <TabsList className="h-auto flex-wrap justify-start">
          {tabs.map((x) => (
            <TabsTrigger key={x.id} value={x.id}>
              <x.icon /> {x.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((x) => (
          <TabsContent key={x.id} value={x.id}>
            {x.el}
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}
