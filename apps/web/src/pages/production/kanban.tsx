import { useState } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { CalendarClock, GripVertical, Loader2, User } from 'lucide-react';
import { PRIORITY_META, PRODUCTION_STATUS_META, formatDate, type ProductionStatus } from '@atlas/shared';
import { useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import type { OpRow } from './shared';

const COLUMNS: ProductionStatus[] = ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO', 'CONCLUIDA'];
const COL_ACCENT: Record<string, string> = {
  AGUARDANDO: 'bg-slate-400',
  EM_PRODUCAO: 'bg-sky-500',
  ACABAMENTO: 'bg-violet-500',
  CONCLUIDA: 'bg-emerald-500',
};

export function Kanban({ ops, onOpen, onMove, pendingId, canWrite }: { ops: OpRow[]; onOpen: (id: string) => void; onMove: (id: string, to: ProductionStatus) => void; pendingId: string | null; canWrite: boolean }) {
  const [active, setActive] = useState<OpRow | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const op = ops.find((o) => o.id === e.active.id);
    const to = e.over?.id as ProductionStatus | undefined;
    if (op && to && to !== op.status) onMove(op.id, to);
  };
  return (
    <DndContext sensors={sensors} onDragStart={(e) => setActive(ops.find((o) => o.id === e.active.id) ?? null)} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
      <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4 scrollbar-thin lg:mx-0 lg:grid lg:grid-cols-4 lg:px-0">
        {COLUMNS.map((c) => {
          const items = ops.filter((o) => o.status === c);
          return (
            <Column key={c} id={c} count={items.length}>
              {items.map((o) => (
                <Card key={o.id} op={o} onOpen={onOpen} pending={pendingId === o.id} draggable={canWrite} />
              ))}
            </Column>
          );
        })}
      </div>
      <DragOverlay dropAnimation={null}>{active ? <CardBody op={active} className="rotate-2 shadow-lift" /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({ id, count, children }: { id: ProductionStatus; count: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} aria-label={PRODUCTION_STATUS_META[id].label} className={cn('flex min-h-[420px] w-[85vw] max-w-[340px] shrink-0 snap-start flex-col rounded-xl border bg-muted/40 transition-colors sm:w-[320px] lg:w-auto lg:max-w-none', isOver && 'border-primary/50 bg-brand-50 dark:bg-brand-400/10')}>
      <header className="flex items-center gap-2 px-3 py-3">
        <span className={cn('h-2 w-2 rounded-full', COL_ACCENT[id])} aria-hidden />
        <h3 className="text-sm font-semibold">{PRODUCTION_STATUS_META[id].label}</h3>
        <span className="ml-auto rounded-full bg-card px-2 py-0.5 text-xs font-medium tabular-nums shadow-soft">{count}</span>
      </header>
      <div className="flex flex-1 flex-col gap-2 px-2 pb-2">
        {children}
        {count === 0 && <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">Arraste uma OP para cá</p>}
      </div>
    </section>
  );
}

function Card({ op, onOpen, pending, draggable }: { op: OpRow; onOpen: (id: string) => void; pending: boolean; draggable: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: op.id, disabled: !draggable || op.status === 'CONCLUIDA' });
  return (
    <div ref={setNodeRef} className={cn(isDragging && 'opacity-40')}>
      <CardBody op={op} pending={pending} onClick={() => onOpen(op.id)} handle={draggable && op.status !== 'CONCLUIDA' ? { ...attributes, ...listeners } : undefined} />
    </div>
  );
}

function CardBody({ op, className, onClick, pending, handle }: { op: OpRow; className?: string; onClick?: () => void; pending?: boolean; handle?: Record<string, unknown> }) {
  const t = useTenant();
  const done = op.steps.filter((s) => s.done).length;
  const late = op.dueDate && op.status !== 'CONCLUIDA' && new Date(op.dueDate) < new Date(new Date().toDateString());
  const pr = PRIORITY_META[op.priority];
  return (
    <article className={cn('group relative rounded-lg border bg-card p-3 shadow-soft transition-shadow hover:shadow-card', late && 'border-l-4 border-l-destructive', className)}>
      <div className="flex items-start gap-2">
        {handle && (
          <button type="button" className="-ml-1 mt-0.5 cursor-grab touch-none rounded p-0.5 text-muted-foreground/60 hover:bg-accent hover:text-foreground focus-ring active:cursor-grabbing" aria-label={`Mover OP ${op.number}`} {...handle}>
            <GripVertical className="h-4 w-4" />
          </button>
        )}
        <button type="button" onClick={onClick} className="min-w-0 flex-1 text-left focus-ring rounded">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-medium text-muted-foreground">{docNumber(t, 'production', op.number)}</span>
            {op.priority !== 'NORMAL' && <Badge tone={pr.tone}>{pr.label}</Badge>}
          </div>
          <p className="mt-1 line-clamp-2 text-sm font-medium leading-snug">
            <span className="tabular-nums">{op.quantity}×</span> {op.product.name}
          </p>
          {op.customHeightCm && op.customWidthCm && <p className="text-xs text-violet-600 dark:text-violet-300">Sob medida: {op.customHeightCm} × {op.customWidthCm} cm</p>}
          {op.salesOrder && <p className="mt-0.5 truncate text-xs text-muted-foreground">Pedido {docNumber(t, 'order', op.salesOrder.number)} · {op.salesOrder.customer.name}</p>}
          {op.status !== 'AGUARDANDO' && (
            <div className="mt-2 flex items-center gap-2">
              <Progress value={(done / Math.max(1, op.steps.length)) * 100} className="h-1.5" aria-label="Etapas concluídas" />
              <span className="text-[11px] tabular-nums text-muted-foreground">{done}/{op.steps.length}</span>
            </div>
          )}
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="flex min-w-0 items-center gap-1 truncate"><User className="h-3 w-3 shrink-0" /> {op.responsible?.name ?? 'Sem responsável'}</span>
            {op.dueDate && (
              <span className={cn('flex shrink-0 items-center gap-1', late && 'font-semibold text-destructive')}>
                <CalendarClock className="h-3 w-3" /> {formatDate(op.dueDate)}
              </span>
            )}
          </div>
        </button>
      </div>
      {pending && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-card/70">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      )}
    </article>
  );
}
