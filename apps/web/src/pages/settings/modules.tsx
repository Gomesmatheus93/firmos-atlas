import { useState } from 'react';
import { MODULE_KEYS, type ModuleFlags } from '@atlas/shared';
import { useAuth, useTenant } from '@/lib/auth';
import { put } from '@/lib/api';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/misc';
import type { TenantConfig } from '@/lib/types';

const DESCRIPTIONS: Record<string, string> = {
  compras: 'Fornecedores, compras de matéria-prima e recebimento com contas a pagar.',
  catalogo: 'Catálogo de produtos com ficha técnica (lista de materiais).',
  producao: 'Ordens de produção em kanban com baixa de matéria-prima.',
  estoque_mp: 'Saldos, movimentações e inventário de matéria-prima.',
  estoque_acabados: 'Produtos prontos, reservas para pedidos e movimentações.',
  vendas: 'Clientes, orçamentos e pedidos de venda.',
  entregas: 'Agenda de entregas, motoristas e comprovantes.',
  instalacoes: 'Agenda de instalações, equipes, checklist e aceite.',
  financeiro: 'Contas a pagar e a receber, baixas e fluxo de caixa.',
  relatorios: 'Relatórios gerenciais com exportação CSV/PDF.',
};

export function ModulesSettings() {
  const t = useTenant();
  const { setTenant } = useAuth();
  const [mods, setMods] = useState<ModuleFlags>(t.modules);
  const m = useApiMutation((b: ModuleFlags) => put<TenantConfig>('/tenant/modules', b), { success: 'Módulos atualizados.', onSuccess: setTenant });
  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Módulos ativos</CardTitle>
        <CardDescription>Desative os módulos que esta empresa não usa: eles somem do menu e a API passa a bloqueá-los.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {MODULE_KEYS.map((k) => (
          <label key={k} className="flex cursor-pointer items-center justify-between gap-4 rounded-lg px-3 py-3 transition-colors hover:bg-muted/50">
            <span>
              <span className="block text-sm font-medium">{t.vertical.labels.modules[k]}</span>
              <span className="block text-xs text-muted-foreground">{DESCRIPTIONS[k]}</span>
            </span>
            <Switch checked={mods[k]} onCheckedChange={(v) => setMods((s) => ({ ...s, [k]: v }))} aria-label={t.vertical.labels.modules[k]} />
          </label>
        ))}
        <div className="flex justify-end pt-3">
          <Button onClick={() => m.mutate(mods)} loading={m.isPending}>Salvar módulos</Button>
        </div>
      </CardContent>
    </Card>
  );
}
