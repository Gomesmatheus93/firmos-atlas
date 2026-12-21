import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { BarChart3, Boxes, Check, Factory, LayoutDashboard, Moon, ShoppingCart, Sun, TrendingUp } from 'lucide-react';
import { brandingSchema, contrastRatio, ensureContrast, type BrandingInput } from '@atlas/shared';
import { useAuth, useTenant } from '@/lib/auth';
import { put } from '@/lib/api';
import { applyBrandTheme } from '@/lib/theme';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch, Label } from '@/components/ui/misc';
import { Field } from '@/components/form/field';
import { ImageUpload } from '@/components/form/image-upload';
import { BrandMark } from '@/components/layout/brand-mark';
import type { TenantConfig } from '@/lib/types';
import { cn } from '@/lib/utils';

const PRESETS: { name: string; primary: string; accent: string }[] = [
  { name: 'Azul Firmus', primary: '#2563eb', accent: '#0ea5e9' },
  { name: 'Índigo', primary: '#4f46e5', accent: '#a855f7' },
  { name: 'Floresta', primary: '#166534', accent: '#84cc16' },
  { name: 'Madeira', primary: '#5b3a1e', accent: '#d4a24c' },
  { name: 'Grafite', primary: '#27272a', accent: '#f97316' },
  { name: 'Vinho', primary: '#7f1d1d', accent: '#f59e0b' },
  { name: 'Petróleo', primary: '#134e4a', accent: '#facc15' },
];

function ColorField({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Field label={label} error={error}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-9 w-12 cursor-pointer rounded-lg border bg-card p-1"
          aria-label={`${label} (seletor)`}
        />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono uppercase" maxLength={7} />
      </div>
    </Field>
  );
}

export function BrandingSettings() {
  const tenant = useTenant();
  const { setTenant } = useAuth();
  const form = useForm<BrandingInput>({
    resolver: zodResolver(brandingSchema),
    defaultValues: {
      systemName: tenant.systemName,
      tagline: tenant.tagline ?? '',
      primaryColor: tenant.primaryColor,
      accentColor: tenant.accentColor,
      themeMode: tenant.themeMode,
      showPoweredBy: tenant.showPoweredBy,
      logoUrl: tenant.logoUrl,
      faviconUrl: tenant.faviconUrl,
    },
  });
  const v = form.watch();
  const [previewMode, setPreviewMode] = React.useState<'light' | 'dark'>('light');
  const m = useApiMutation((b: BrandingInput) => put<TenantConfig>('/tenant/branding', b), {
    success: 'Marca atualizada. O sistema inteiro já está com a nova identidade.',
    onSuccess: (t) => setTenant(t),
    setError: form.setError,
  });

  const validHex = (h: string) => /^#[0-9a-fA-F]{6}$/.test(h);
  const primary = validHex(v.primaryColor) ? v.primaryColor : tenant.primaryColor;
  const ratio = contrastRatio(primary, '#ffffff');
  const adjusted = ensureContrast(primary, '#f8fafc', 4.5);
  const e = form.formState.errors;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Identidade visual</CardTitle>
          <CardDescription>Nome, logo e cores aplicados em todo o sistema, na tela de login, nos PDFs e no título da aba.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={form.handleSubmit((b) => m.mutate(b))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome do sistema" required error={e.systemName?.message} hint="Nome exibido no menu, login e documentos">
                <Input {...form.register('systemName')} />
              </Field>
              <Field label="Slogan / subtítulo" error={e.tagline?.message} hint="Aparece abaixo do nome">
                <Input {...form.register('tagline')} placeholder="Gestão empresarial" />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Logo</Label>
                <Controller control={form.control} name="logoUrl" render={({ field }) => <ImageUpload value={field.value} onChange={field.onChange} label="Enviar logo" />} />
              </div>
              <div className="space-y-1.5">
                <Label>Favicon</Label>
                <Controller
                  control={form.control}
                  name="faviconUrl"
                  render={({ field }) => (
                    <ImageUpload value={field.value} onChange={field.onChange} label="Enviar favicon" accept="image/png,image/x-icon,image/vnd.microsoft.icon" previewClassName="h-12 w-12" />
                  )}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Paletas sugeridas</Label>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => {
                  const active = v.primaryColor.toLowerCase() === p.primary && v.accentColor.toLowerCase() === p.accent;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        form.setValue('primaryColor', p.primary, { shouldDirty: true });
                        form.setValue('accentColor', p.accent, { shouldDirty: true });
                      }}
                      className={cn('flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-3 text-xs font-medium shadow-soft transition-colors hover:bg-accent focus-ring', active && 'ring-2 ring-ring')}
                    >
                      <span className="flex">
                        <span className="h-5 w-5 rounded-full border-2 border-card" style={{ background: p.primary }} />
                        <span className="-ml-2 h-5 w-5 rounded-full border-2 border-card" style={{ background: p.accent }} />
                      </span>
                      {p.name}
                      {active && <Check className="h-3 w-3" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Controller control={form.control} name="primaryColor" render={({ field }) => <ColorField label="Cor primária" value={field.value} onChange={field.onChange} error={e.primaryColor?.message} />} />
              <Controller control={form.control} name="accentColor" render={({ field }) => <ColorField label="Cor de destaque" value={field.value} onChange={field.onChange} error={e.accentColor?.message} />} />
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
              <Badge tone={ratio >= 4.5 ? 'success' : 'warning'}>Contraste {ratio.toFixed(1)}:1</Badge>
              <span>
                {ratio >= 4.5
                  ? 'A cor primária atende ao contraste AA com texto branco.'
                  : `Cor clara: para manter a legibilidade (AA), botões e links usarão o tom ajustado ${adjusted.toUpperCase()}.`}
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tema padrão">
                <NativeSelect {...form.register('themeMode')}>
                  <option value="light">Claro</option>
                  <option value="dark">Escuro</option>
                  <option value="system">Seguir o sistema do usuário</option>
                </NativeSelect>
              </Field>
              <Controller
                control={form.control}
                name="showPoweredBy"
                render={({ field }) => (
                  <div className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:mt-6">
                    <Label htmlFor="powered">Exibir “Powered by Firmus Atlas”</Label>
                    <Switch id="powered" checked={field.value} onCheckedChange={field.onChange} />
                  </div>
                )}
              />
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => form.reset()} disabled={!form.formState.isDirty}>
                Descartar
              </Button>
              <Button type="submit" loading={m.isPending}>
                Salvar marca
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden xl:sticky xl:top-24 xl:self-start">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Pré-visualização ao vivo</CardTitle>
            <CardDescription>Como o sistema vai ficar para a equipe.</CardDescription>
          </div>
          <div className="flex rounded-lg bg-muted p-1" role="group" aria-label="Modo da pré-visualização">
            {(['light', 'dark'] as const).map((md) => (
              <button
                key={md}
                type="button"
                onClick={() => setPreviewMode(md)}
                aria-pressed={previewMode === md}
                className={cn('rounded-md px-2 py-1 text-xs focus-ring', previewMode === md && 'bg-card shadow-soft')}
              >
                {md === 'light' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span className="sr-only">{md === 'light' ? 'Claro' : 'Escuro'}</span>
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <BrandPreview
            mode={previewMode}
            primary={primary}
            accent={validHex(v.accentColor) ? v.accentColor : tenant.accentColor}
            name={v.systemName || 'Firmus Atlas'}
            tagline={v.tagline ?? ''}
            logoUrl={v.logoUrl}
            labels={tenant.vertical.labels.modules}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function BrandPreview({
  mode,
  primary,
  accent,
  name,
  tagline,
  logoUrl,
  labels,
}: {
  mode: 'light' | 'dark';
  primary: string;
  accent: string;
  name: string;
  tagline: string;
  logoUrl?: string | null;
  labels: TenantConfig['vertical']['labels']['modules'];
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (ref.current) applyBrandTheme(primary, accent, mode, ref.current);
  }, [primary, accent, mode]);
  const bars = [38, 44, 41, 52, 49, 58, 63, 61, 70, 74, 79, 86];
  return (
    <div ref={ref} className={cn('overflow-hidden rounded-xl border bg-background text-foreground shadow-card', mode === 'dark' && 'dark')} aria-label="Pré-visualização da marca">
      <div className="flex h-[360px]">
        <div className="flex w-44 shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
          <div className="mb-4 flex items-center gap-2">
            <BrandMark logoUrl={logoUrl} name={name} className="h-7 w-7 text-xs" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">{name}</p>
              <p className="truncate text-[10px] text-sidebar-muted">{tagline}</p>
            </div>
          </div>
          <p className="mb-1 px-2 text-[9px] font-semibold uppercase tracking-wider text-sidebar-muted/80">Menu principal</p>
          <div className="mb-3 flex items-center gap-2 rounded-md bg-sidebar-active/10 px-2 py-1.5 text-[11px] font-medium text-sidebar-active-foreground dark:bg-sidebar-active/15">
            <LayoutDashboard className="h-3.5 w-3.5" /> Visão geral
          </div>
          <p className="mb-1 px-2 text-[9px] font-semibold uppercase tracking-wider text-sidebar-muted/80">Operação</p>
          {[
            [Factory, labels.producao],
            [Boxes, labels.estoque_mp],
            [ShoppingCart, labels.vendas],
            [BarChart3, labels.relatorios],
          ].map(([I, l], i) => {
            const Icon = I as typeof Factory;
            return (
              <div key={i} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-sidebar-foreground/80">
                <Icon className="h-3.5 w-3.5" /> <span className="truncate">{l as string}</span>
              </div>
            );
          })}
        </div>
        <div className="min-w-0 flex-1 space-y-3 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold">Bom dia, Antônio 👋</p>
              <p className="text-[11px] text-muted-foreground">Confira o resumo da sua empresa</p>
            </div>
            <span className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-medium text-primary-foreground">Novo pedido</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['Faturamento do mês', 'R$ 184.320', '+12,4%'],
              ['Pedidos em produção', '18', '4 aguardando'],
            ].map(([t, val, s]) => (
              <div key={t} className="rounded-lg border bg-card p-2.5 shadow-soft">
                <p className="text-[10px] text-muted-foreground">{t}</p>
                <p className="text-sm font-semibold tabular-nums">{val}</p>
                <p className="flex items-center gap-1 text-[10px] text-success">
                  <TrendingUp className="h-3 w-3" /> {s}
                </p>
              </div>
            ))}
          </div>
          <div className="rounded-lg border bg-card p-2.5 shadow-soft">
            <p className="mb-2 text-[10px] font-medium">Faturamento mensal</p>
            <div className="flex h-24 items-end gap-1">
              {bars.map((h, i) => (
                <div key={i} className="flex-1 rounded-t-sm" style={{ height: `${h}%`, background: `linear-gradient(to top, hsl(var(--chart-1)), hsl(var(--chart-1) / 0.65))` }} />
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="brand">Aprovado</Badge>
            <Badge tone="info" dot>Em produção</Badge>
            <Badge tone="success" dot>Entregue</Badge>
            <span className="rounded-full bg-highlight px-2 py-0.5 text-[10px] font-medium text-highlight-foreground">Destaque</span>
          </div>
        </div>
      </div>
    </div>
  );
}
