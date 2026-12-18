import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { usePublicBranding } from '@/lib/branding';
import { BrandMark } from '@/components/layout/brand-mark';
import { Skeleton } from '@/components/ui/misc';

const FEATURES = ['Compras, estoque e produção integrados', 'Vendas, entregas e instalações no celular', 'Financeiro e relatórios em tempo real'];

export function AuthLayout({ children }: { children: ReactNode }) {
  const { data: b, isLoading } = usePublicBranding();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar text-sidebar-foreground lg:flex lg:flex-col lg:justify-between lg:p-12">
        {/* veios de madeira sutis, gerados por gradientes (sem imagens) */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'repeating-radial-gradient(ellipse at 20% 120%, transparent 0 18px, hsl(var(--sidebar-foreground)) 19px 20px), repeating-linear-gradient(100deg, transparent 0 46px, hsl(var(--sidebar-foreground)) 47px 48px)',
          }}
        />
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-highlight/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          {b ? <BrandMark logoUrl={b.logoUrl} name={b.systemName} className="h-11 w-11" /> : <Skeleton className="h-11 w-11 bg-white/10" />}
          <div>
            <p className="text-lg font-semibold">{b?.systemName ?? '\u00a0'}</p>
            <p className="text-sm text-sidebar-muted">{b?.tagline ?? '\u00a0'}</p>
          </div>
        </div>
        <div className="relative max-w-md space-y-6">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">
            Toda a operação da sua empresa, <span className="text-highlight">do pedido ao caixa</span>.
          </h2>
          <ul className="space-y-3 text-sm text-sidebar-foreground/85">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-highlight" aria-hidden /> {f}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-sidebar-muted">
          {b?.companyName}
          {b?.showPoweredBy && <span> · Powered by Firmus Atlas</span>}
        </p>
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            {b && <BrandMark logoUrl={b.logoUrl} name={b.systemName} />}
            <div>
              <p className="font-semibold">{b?.systemName}</p>
              <p className="text-xs text-muted-foreground">{b?.tagline}</p>
            </div>
          </div>
          {isLoading ? <Skeleton className="h-72 w-full" /> : children}
        </div>
      </main>
    </div>
  );
}
