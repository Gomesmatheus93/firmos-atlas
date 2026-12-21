import { useEffect, type ReactNode } from 'react';
import { Printer } from 'lucide-react';
import { formatDateTime, formatDocument, formatPhone } from '@atlas/shared';
import { useTenant } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/layout/brand-mark';

/**
 * Documento imprimível com a marca do tenant. O "PDF" é gerado pela impressão do
 * navegador (Salvar como PDF) — decisão registrada no README.
 */
export function PrintLayout({ title, subtitle, children, ready = true, autoPrint }: { title: string; subtitle?: ReactNode; children: ReactNode; ready?: boolean; autoPrint?: boolean }) {
  const t = useTenant();
  useEffect(() => {
    document.title = `${title} — ${t.companyName}`;
    if (ready && autoPrint) {
      const id = setTimeout(() => window.print(), 400);
      return () => clearTimeout(id);
    }
  }, [ready, autoPrint, title, t.companyName]);
  const c = t.company;
  return (
    <div className="min-h-dvh bg-muted/40 py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 px-4 print:hidden">
        <Button variant="outline" onClick={() => window.close()}>Fechar</Button>
        <Button onClick={() => window.print()}><Printer /> Imprimir / salvar PDF</Button>
      </div>
      <article className="mx-auto max-w-[210mm] bg-white p-[14mm] text-[12px] leading-relaxed text-neutral-900 shadow-sm print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 pb-4" style={{ borderColor: t.primaryColor }}>
          <div className="flex items-center gap-3">
            <BrandMark logoUrl={t.logoUrl} name={t.companyName} className="h-14 w-14" />
            <div>
              <p className="text-base font-bold" style={{ color: t.primaryColor }}>{c.companyName || t.companyName}</p>
              {t.tagline && <p className="text-[11px] text-neutral-500">{t.tagline}</p>}
            </div>
          </div>
          <div className="text-right text-[11px] text-neutral-600">
            {c.cnpj && <p>CNPJ {formatDocument(c.cnpj)}</p>}
            {[c.address, [c.city, c.state].filter(Boolean).join('/')].filter(Boolean).map((l) => <p key={l}>{l}</p>)}
            {(c.phone || c.email) && <p>{[formatPhone(c.phone), c.email].filter(Boolean).join(' · ')}</p>}
          </div>
        </header>
        <div className="mt-5 flex items-end justify-between gap-4">
          <h1 className="text-xl font-bold tracking-tight">{title}</h1>
          {subtitle && <div className="text-right text-[11px] text-neutral-600">{subtitle}</div>}
        </div>
        <div className="mt-5 space-y-5">{children}</div>
        <footer className="mt-10 flex justify-between border-t pt-2 text-[10px] text-neutral-400">
          <span>Emitido em {formatDateTime(new Date())}</span>
          {t.showPoweredBy && <span>Gerado com Firmos Atlas</span>}
        </footer>
      </article>
    </div>
  );
}
