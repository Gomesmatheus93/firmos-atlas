import { useEffect, useState, type ReactNode } from 'react';
import { formatCurrency } from '@atlas/shared';

type Palette = { in: string; out: string; third: string; brand: string; text: string; muted: string; grid: string; card: string };

function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  const hsl = (n: string) => `hsl(${v(n)})`;
  return { in: v('--viz-1'), out: v('--viz-2'), third: v('--viz-3'), grid: v('--viz-grid'), brand: hsl('--primary'), text: hsl('--foreground'), muted: hsl('--muted-foreground'), card: hsl('--card') };
}

/**
 * Cores por papel, resolvidas a partir das variáveis CSS (atributos SVG não aceitam var()).
 * Recalcula quando o tema (classe/estilo do <html>) muda.
 */
export function useChartColors(): Palette {
  const [p, setP] = useState(readPalette);
  useEffect(() => {
    const obs = new MutationObserver(() => setP(readPalette()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    return () => obs.disconnect();
  }, []);
  return p;
}

export const axisProps = (c: Palette) => ({ tick: { fill: c.muted, fontSize: 11 }, axisLine: false, tickLine: false }) as const;

export const compactBRL = (v: number) =>
  Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}k` : `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;

interface TipRow { name?: string | number; value?: number | string; color?: string; dataKey?: string | number; payload?: unknown }

/** Tooltip padrão: título + linhas com amostra de cor, nome e valor (texto em tinta neutra). */
export function ChartTooltip({ active, payload, label, format = formatCurrency, labelFormat }: { active?: boolean; payload?: TipRow[]; label?: string | number; format?: (v: number) => string; labelFormat?: (l: string | number) => ReactNode }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[180px] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lift">
      {label !== undefined && <p className="mb-1.5 font-semibold">{labelFormat ? labelFormat(label) : label}</p>}
      <ul className="space-y-1">
        {payload.filter((p) => p.value !== undefined && p.value !== null).map((p) => (
          <li key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground"><span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.name}</span>
            <span className="font-medium tabular-nums">{format(Number(p.value))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LegendItems({ items }: { items: { label: string; color: string; dashed?: boolean; line?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.line ? (
            <span className="h-0 w-4 border-t-2" style={{ borderColor: i.color, borderStyle: i.dashed ? 'dashed' : 'solid' }} />
          ) : (
            <span className="h-2.5 w-2.5 rounded-sm" style={i.dashed ? { border: `1.5px dashed ${i.color}`, background: 'transparent' } : { background: i.color }} />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}
