import { cn } from '@/lib/utils';

/** Logo do tenant ou monograma gerado com as cores da marca. */
export function BrandMark({ logoUrl, name, className }: { logoUrl?: string | null; name: string; className?: string }) {
  if (logoUrl) {
    return <img src={logoUrl} alt={`Logo ${name}`} className={cn('h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-0.5 ring-1 ring-border', className)} />;
  }
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <div
      aria-hidden
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-highlight text-sm font-bold tracking-tight text-primary-foreground shadow-soft',
        className,
      )}
    >
      {letters}
    </div>
  );
}
