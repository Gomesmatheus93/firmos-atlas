import { useMemo } from 'react';
import { addDays, format, isSameDay, isToday, startOfWeek } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Tone } from '@atlas/shared';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

export interface CalendarEvent {
  id: string;
  at: Date;
  title: string;
  subtitle?: string;
  meta?: string;
  tone: Tone;
  statusLabel: string;
  warning?: boolean;
}

const BAR: Record<Tone, string> = {
  neutral: 'border-l-muted-foreground/40',
  info: 'border-l-sky-500',
  warning: 'border-l-amber-500',
  success: 'border-l-emerald-500',
  danger: 'border-l-red-500',
  violet: 'border-l-violet-500',
  brand: 'border-l-brand-500',
};

export const weekStart = (d: Date) => startOfWeek(d, { weekStartsOn: 1 });

/** Agenda semanal (seg–dom). Desktop: 7 colunas; mobile: lista por dia. */
export function WeekCalendar({ start, onStartChange, events, loading, onSelect }: { start: Date; onStartChange: (d: Date) => void; events: CalendarEvent[]; loading?: boolean; onSelect: (id: string) => void }) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const byDay = (d: Date) => events.filter((e) => isSameDay(e.at, d)).sort((a, b) => a.at.getTime() - b.at.getTime());
  const end = days[6]!;
  const label = start.getMonth() === end.getMonth() ? `${format(start, 'd')} a ${format(end, "d 'de' MMMM 'de' yyyy", { locale: ptBR })}` : `${format(start, "d 'de' MMM", { locale: ptBR })} a ${format(end, "d 'de' MMM 'de' yyyy", { locale: ptBR })}`;

  const card = (e: CalendarEvent) => (
    <button
      key={e.id}
      type="button"
      onClick={() => onSelect(e.id)}
      className={cn('w-full rounded-md border border-l-4 bg-card p-2 text-left text-xs shadow-sm transition-shadow hover:shadow-lift focus-ring', BAR[e.tone], e.warning && 'ring-1 ring-amber-500/50')}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="font-semibold tabular-nums">{format(e.at, 'HH:mm')}</span>
        <span className="truncate text-[10px] text-muted-foreground">{e.statusLabel}</span>
      </div>
      <p className="mt-0.5 line-clamp-2 font-medium leading-snug">{e.title}</p>
      {e.subtitle && <p className="mt-0.5 line-clamp-2 text-muted-foreground">{e.subtitle}</p>}
      {e.meta && <p className="mt-1 truncate text-[10px] text-muted-foreground">{e.meta}</p>}
    </button>
  );

  return (
    <div className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" onClick={() => onStartChange(addDays(start, -7))} aria-label="Semana anterior"><ChevronLeft /></Button>
          <Button variant="outline" size="sm" onClick={() => onStartChange(weekStart(new Date()))}><CalendarDays /> Hoje</Button>
          <Button variant="outline" size="icon-sm" onClick={() => onStartChange(addDays(start, 7))} aria-label="Próxima semana"><ChevronRight /></Button>
        </div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="text-xs text-muted-foreground">{events.length} agendamento(s) na semana</p>
      </div>
      {/* desktop */}
      <div className="hidden grid-cols-7 divide-x md:grid">
        {days.map((d) => (
          <div key={d.toISOString()} className={cn('min-h-[360px]', isToday(d) && 'bg-brand-50/60 dark:bg-brand-400/5')}>
            <div className="sticky top-0 border-b px-2 py-2 text-center">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{format(d, 'EEE', { locale: ptBR })}</p>
              <p className={cn('mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold', isToday(d) && 'bg-primary text-primary-foreground')}>{format(d, 'd')}</p>
            </div>
            <div className="space-y-1.5 p-1.5">
              {loading ? <Skeleton className="h-16" /> : byDay(d).map(card)}
            </div>
          </div>
        ))}
      </div>
      {/* mobile */}
      <div className="divide-y md:hidden">
        {days.map((d) => {
          const list = byDay(d);
          return (
            <div key={d.toISOString()} className={cn('p-3', isToday(d) && 'bg-brand-50/60 dark:bg-brand-400/5')}>
              <p className="mb-2 text-xs font-semibold first-letter:uppercase">
                {format(d, "EEEE, d 'de' MMM", { locale: ptBR })} {isToday(d) && <span className="ml-1 rounded bg-primary px-1.5 py-0.5 text-[10px] text-primary-foreground">Hoje</span>}
              </p>
              {loading ? <Skeleton className="h-14" /> : list.length ? <div className="space-y-2">{list.map(card)}</div> : <p className="text-xs text-muted-foreground">Sem agendamentos.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
