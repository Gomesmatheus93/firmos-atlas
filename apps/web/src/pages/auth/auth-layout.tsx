import type { ReactNode } from 'react';
import { BarChart3, CheckCircle2, Factory, ShoppingCart, Store, Wallet, Wrench } from 'lucide-react';
import { usePublicBranding } from '@/lib/branding';
import { BrandMark } from '@/components/layout/brand-mark';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

const FEATURES = [
  'Configurado para o seu nicho em menos de um minuto',
  'Vendas, estoque, produção e serviços integrados',
  'Financeiro e relatórios em tempo real, no computador ou no celular',
];

const NICHES = [
  { icon: Factory, label: 'Indústria' },
  { icon: Store, label: 'Comércio' },
  { icon: Wrench, label: 'Serviços' },
  { icon: ShoppingCart, label: 'Alimentos' },
];

/**
 * Tela de autenticação no padrão SaaS: formulário à esquerda e painel da marca à direita.
 * Sem empresa identificada, mostra a marca da plataforma; com ?empresa= ou domínio próprio, a da empresa (white label).
 */
export function AuthLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { data: b, isLoading } = usePublicBranding();
  const isPlatform = !b?.slug;
  return (
    <div className={cn('grid min-h-dvh bg-card', wide ? 'lg:grid-cols-[1.35fr_1fr]' : 'lg:grid-cols-[1fr_1.1fr]')}>
      <main className="flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center gap-2.5">
          {b ? <BrandMark logoUrl={b.logoUrl} name={b.systemName} className="h-9 w-9" /> : <Skeleton className="h-9 w-9" />}
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">{b?.systemName ?? '\u00a0'}</p>
            {!isPlatform && b?.tagline && <p className="truncate text-xs text-muted-foreground">{b.tagline}</p>}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className={cn('w-full animate-fade-up', wide ? 'max-w-2xl' : 'max-w-sm')}>{isLoading ? <Skeleton className="h-72 w-full" /> : children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground lg:text-left">
          © {new Date().getFullYear()} {b?.companyName}
          {b?.showPoweredBy && <span> · Powered by Firmus Atlas</span>}
        </p>
      </main>

      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 text-white lg:flex lg:flex-col lg:justify-center lg:p-14">
        {/* grade de pontos e brilhos sutis (só CSS, sem imagens) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.14]"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '22px 22px' }}
        />
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-highlight/40 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-white/10 blur-3xl" />

        <div className="relative max-w-lg space-y-8">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium ring-1 ring-inset ring-white/20 backdrop-blur">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden /> Sistema de gestão empresarial
          </span>
          <h2 className="text-4xl font-semibold leading-[1.15] tracking-tight">
            {isPlatform ? 'Um sistema de gestão que se adapta ao seu negócio.' : 'Toda a operação da sua empresa, do pedido ao caixa.'}
          </h2>
          <ul className="space-y-3 text-[15px] text-white/85">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-white" aria-hidden /> {f}
              </li>
            ))}
          </ul>
          {isPlatform && (
            <div className="rounded-2xl bg-white/10 p-5 ring-1 ring-inset ring-white/15 backdrop-blur">
              <p className="text-xs font-medium uppercase tracking-wider text-white/70">Feito para</p>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {NICHES.map(({ icon: Icon, label }) => (
                  <div key={label} className="flex flex-col items-center gap-2 rounded-xl bg-white/10 px-2 py-3 text-center text-xs font-medium">
                    <Icon className="h-5 w-5" aria-hidden />
                    {label}
                  </div>
                ))}
              </div>
            </div>
          )}
          {!isPlatform && (
            <div className="flex items-center gap-3 rounded-2xl bg-white/10 p-4 ring-1 ring-inset ring-white/15 backdrop-blur">
              <Wallet className="h-5 w-5 shrink-0" aria-hidden />
              <p className="text-sm text-white/85">Acesso exclusivo da equipe {b?.companyName}.</p>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
