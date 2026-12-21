import * as React from 'react';
import { Label } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

/**
 * Campo de formulário acessível: associa label, dica e erro ao controle filho
 * (id, aria-invalid, aria-describedby) automaticamente.
 */
export function Field({
  label,
  error,
  hint,
  required,
  className,
  children,
  prefix,
  suffix,
}: {
  label?: React.ReactNode;
  error?: string;
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
  children: React.ReactElement;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
}) {
  const id = React.useId();
  const descId = `${id}-desc`;
  const child = React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error || hint ? descId : undefined,
    // padding do prefixo/sufixo primeiro: a classe do próprio campo pode sobrescrever
    className: cn(prefix && 'pl-9', suffix && 'pr-12', (children.props as { className?: string }).className),
  });
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <Label htmlFor={id}>
          {label}
          {required && <span className="ml-0.5 text-destructive" aria-hidden>*</span>}
        </Label>
      )}
      {prefix || suffix ? (
        <div className="relative">
          {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-muted-foreground">{prefix}</span>}
          {child}
          {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-medium text-muted-foreground">{suffix}</span>}
        </div>
      ) : (
        child
      )}
      {(error || hint) && (
        <p id={descId} className={cn('text-xs', error ? 'font-medium text-destructive' : 'text-muted-foreground')} role={error ? 'alert' : undefined}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function FormSection({ title, description, children, className }: { title: string; description?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('space-y-4', className)}>
      <div>
        <h4 className="text-sm font-semibold">{title}</h4>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
