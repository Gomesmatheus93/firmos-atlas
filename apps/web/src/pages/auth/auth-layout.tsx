import type { ReactNode } from 'react';
import { BarChart3, ShieldCheck, Zap } from 'lucide-react';
import { usePublicBranding } from '@/lib/branding';
import { BrandMark } from '@/components/layout/brand-mark';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

const HIGHLIGHTS = [
  { icon: Zap, title: 'Agilidade', text: 'no seu dia a dia' },
  { icon: BarChart3, title: 'Relatórios', text: 'em tempo real' },
  { icon: ShieldCheck, title: 'Segurança', text: 'em cada operação' },
];

/** Nome do sistema com a última palavra na cor da marca (ex.: "Serraria **Pro**"). */
function SystemName({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return <>{name}</>;
  const last = parts.pop();
  return (
    <>
      {parts.join(' ')} <span className="text-primary">{last}</span>
    </>
  );
}

/**
 * Tela de autenticação no padrão SaaS: formulário à esquerda e painel da marca à direita.
 * Sem empresa identificada, mostra a marca da plataforma; com ?empresa= ou domínio próprio, a da empresa (white label).
 * O painel usa só as cores da marca (gradientes e formas em CSS, sem imagens), então acompanha o white label.
 */
export function AuthLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { data: b, isLoading } = usePublicBranding();
  const isPlatform = !b?.slug;
  // logo Firmus Tech no painel: na marca da plataforma, nas empresas com a marca Firmus ou com "Powered by" ligado
  const showFirmus = isPlatform || b?.systemName === 'Firmus Atlas' || !!b?.showPoweredBy;
  return (
    <div className={cn('grid min-h-dvh bg-card', wide ? 'lg:grid-cols-[1.35fr_1fr]' : 'lg:grid-cols-[1fr_1.1fr]')}>
      <main className="flex min-w-0 flex-col px-6 py-8 sm:px-12 lg:py-10">
        <div className="flex items-center gap-3">
          {b ? <BrandMark logoUrl={b.logoUrl} name={b.systemName} className="h-12 w-12 rounded-xl text-base" /> : <Skeleton className="h-12 w-12 rounded-xl" />}
          <div className="min-w-0">
            <p className="truncate font-display text-xl font-bold leading-tight tracking-tight">{b ? <SystemName name={b.systemName} /> : '\u00a0'}</p>
            <p className="truncate text-sm text-muted-foreground">{b?.tagline ?? 'Gestão empresarial'}</p>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className={cn('w-full animate-fade-up', wide ? 'max-w-2xl' : 'max-w-md')}>{isLoading ? <Skeleton className="h-72 w-full" /> : children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground lg:text-left">
          © {new Date().getFullYear()} {b?.companyName}
          {!isPlatform && b?.showPoweredBy && <span> • Powered by Firmus Atlas</span>}
        </p>
      </main>

      <aside className="relative hidden overflow-hidden lg:sticky lg:top-0 lg:h-dvh bg-gradient-to-br from-brand-700 via-brand-800 to-brand-900 text-white lg:flex lg:flex-col lg:justify-center lg:px-14 lg:py-16 xl:px-20">
        {/* formas curvas e brilhos em CSS (sem imagens), na cor da marca */}
        <div aria-hidden className="pointer-events-none absolute -right-[30%] -top-[20%] h-[85%] w-[80%] rotate-12 rounded-[45%] bg-gradient-to-b from-brand-500/60 to-transparent blur-[2px]" />
        <div aria-hidden className="pointer-events-none absolute -right-[15%] -top-[10%] h-[70%] w-[55%] rotate-[24deg] rounded-[45%] bg-gradient-to-b from-highlight/25 to-transparent" />
        {/* arco luminoso no rodapé: elipse clara com outra da cor do fundo por cima, deixando só a borda fina */}
        <div aria-hidden className="pointer-events-none absolute -bottom-[42%] -right-[20%] h-[55%] w-[120%] -rotate-[8deg] rounded-[50%] bg-gradient-to-r from-brand-500/30 via-highlight/70 to-highlight" />
        <div aria-hidden className="pointer-events-none absolute -bottom-[46%] -right-[18%] h-[55%] w-[120%] -rotate-[8deg] rounded-[50%] bg-gradient-to-r from-brand-900 via-brand-800 to-brand-700" />
        <div aria-hidden className="pointer-events-none absolute -left-32 top-1/3 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />

        <div className="relative max-w-xl">
          {showFirmus && <img src="/brand/firmus-logo-horizontal.png" alt="Firmus Tech" className="mb-10 h-14 w-auto" />}
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-sm font-medium ring-1 ring-inset ring-white/15 backdrop-blur">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Sistema seguro
          </span>
          <h2 className={cn('mt-7 font-display font-extrabold leading-[1.1] tracking-tight', wide ? 'text-3xl xl:text-4xl' : 'text-4xl xl:text-5xl')}>
            {isPlatform ? (
              <>
                <span className="block">Um sistema de gestão</span>
                <span className="block">que se adapta</span>
                <span className="block text-highlight-soft">ao seu negócio.</span>
              </>
            ) : (
              <>
                <span className="block">Toda a operação</span>
                <span className="block">da sua empresa,</span>
                <span className="block text-highlight-soft">do pedido ao caixa.</span>
              </>
            )}
          </h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-white/75">
            {isPlatform
              ? 'Escolha o seu nicho e comece em menos de um minuto: vendas, estoque, produção, serviços e financeiro integrados.'
              : 'Solução completa para uma gestão empresarial mais simples e eficiente.'}
          </p>
          <ul className="mt-12 grid grid-cols-3 divide-x divide-white/15">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="px-5 first:pl-0">
                <Icon className="h-7 w-7 text-highlight-soft" aria-hidden />
                <p className="mt-3 font-display text-base font-bold">{title}</p>
                <p className="text-sm text-white/70">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
