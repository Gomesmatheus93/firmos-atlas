import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { tenantSettingsSchema, type TenantSettings } from '@atlas/shared';
import { useAuth, useTenant } from '@/lib/auth';
import { put } from '@/lib/api';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/form/field';
import type { TenantConfig } from '@/lib/types';
import { docNumber } from '@/lib/nav';

function TagList({ values, onChange, placeholder }: { values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if (values.some((x) => x.toLowerCase() === v.toLowerCase())) return toast.error('Item já existe.');
    onChange([...values, v]);
    setDraft('');
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs font-medium">
            {v}
            <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="rounded-full p-0.5 hover:bg-destructive/10 hover:text-destructive focus-ring" aria-label={`Remover ${v}`}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <Button type="button" variant="outline" onClick={add}>
          <Plus /> Adicionar
        </Button>
      </div>
    </div>
  );
}

export function PreferencesSettings() {
  const t = useTenant();
  const { setTenant } = useAuth();
  const [s, setS] = useState<TenantSettings>(t.settings);
  const [unitDraft, setUnitDraft] = useState({ code: '', name: '' });
  const m = useApiMutation((b: TenantSettings) => put<TenantConfig>('/tenant/settings', b), { success: 'Preferências salvas.', onSuccess: setTenant });
  const save = () => {
    const r = tenantSettingsSchema.safeParse(s);
    if (!r.success) return toast.error(r.error.issues[0]?.message ?? 'Verifique os dados');
    m.mutate(r.data);
  };
  const preview = { ...t, settings: s };

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Categorias de produto</CardTitle>
          <CardDescription>Usadas no catálogo e nos relatórios.</CardDescription>
        </CardHeader>
        <CardContent>
          <TagList values={s.productCategories} onChange={(v) => setS({ ...s, productCategories: v })} placeholder="Nova categoria" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Formas de pagamento</CardTitle>
          <CardDescription>Disponíveis em compras, vendas e baixas.</CardDescription>
        </CardHeader>
        <CardContent>
          <TagList values={s.paymentMethods} onChange={(v) => setS({ ...s, paymentMethods: v })} placeholder="Ex.: Pix" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Unidades de medida</CardTitle>
          <CardDescription>Unidades disponíveis para materiais e insumos.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y rounded-lg border">
            {s.units.map((u) => (
              <li key={u.code} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>
                  <span className="font-mono font-medium">{u.code}</span> — {u.name}
                </span>
                <Button variant="ghost" size="icon-sm" onClick={() => setS({ ...s, units: s.units.filter((x) => x.code !== u.code) })} aria-label={`Remover ${u.name}`}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Input placeholder="Código" className="w-24" value={unitDraft.code} onChange={(e) => setUnitDraft({ ...unitDraft, code: e.target.value })} />
            <Input placeholder="Nome" value={unitDraft.name} onChange={(e) => setUnitDraft({ ...unitDraft, name: e.target.value })} />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!unitDraft.code || !unitDraft.name) return;
                setS({ ...s, units: [...s.units, unitDraft] });
                setUnitDraft({ code: '', name: '' });
              }}
            >
              <Plus />
            </Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Numeração e encargos</CardTitle>
          <CardDescription>Prefixo e dígitos dos documentos; multa e juros sugeridos na baixa de títulos vencidos.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(
            [
              ['order', 'Pedidos de venda'],
              ['purchase', 'Compras'],
              ['production', 'Ordens de produção'],
            ] as const
          ).map(([k, label]) => (
            <div key={k} className="grid grid-cols-[1fr_80px_80px] items-end gap-2">
              <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">Exemplo: {docNumber(preview, k, 42)}</p>
              </div>
              <Field label="Prefixo">
                <Input value={s.numbering[k].prefix} onChange={(e) => setS({ ...s, numbering: { ...s.numbering, [k]: { ...s.numbering[k], prefix: e.target.value } } })} />
              </Field>
              <Field label="Dígitos">
                <Input type="number" min={1} max={10} value={s.numbering[k].padding} onChange={(e) => setS({ ...s, numbering: { ...s.numbering, [k]: { ...s.numbering[k], padding: Number(e.target.value) } } })} />
              </Field>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-3 border-t pt-4">
            <Field label="Multa por atraso" suffix="%">
              <Input type="number" step="0.1" value={s.finance.lateFeePercent} onChange={(e) => setS({ ...s, finance: { ...s.finance, lateFeePercent: Number(e.target.value) } })} />
            </Field>
            <Field label="Juros ao mês" suffix="%">
              <Input type="number" step="0.1" value={s.finance.interestMonthlyPercent} onChange={(e) => setS({ ...s, finance: { ...s.finance, interestMonthlyPercent: Number(e.target.value) } })} />
            </Field>
          </div>
        </CardContent>
      </Card>
      <div className="flex justify-end lg:col-span-2">
        <Button onClick={save} loading={m.isPending}>Salvar preferências</Button>
      </div>
    </div>
  );
}
