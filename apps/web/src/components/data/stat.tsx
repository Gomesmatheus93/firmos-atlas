import type { LucideIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

/** Indicador compacto para o topo das páginas de módulo. */
export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  loading,
  onClick,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  loading?: boolean;
  onClick?: () => void;
}) {
  const Comp = onClick ? 'button' : 'div';
  const toneCls = {
    default: 'bg-brand-100 text-brand-700 dark:bg-brand-400/15 dark:text-brand-200',
    warning: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
    danger: 'bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300',
    success: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  }[tone];
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn('card-surface flex items-center gap-3 p-4 text-left animate-fade-up', onClick && 'transition-shadow hover:shadow-lift focus-ring')}
    >
      {Icon && (
        <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', toneCls)}>
          <Icon className="h-5 w-5" aria-hidden />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs font-medium leading-tight text-muted-foreground">{label}</p>
        {loading ? <Skeleton className="mt-1 h-6 w-24" /> : <p className="truncate text-lg font-semibold tabular-nums">{value}</p>}
        {hint && <p className="line-clamp-2 text-xs text-muted-foreground">{hint}</p>}
      </div>
    </Comp>
  );
}
