import * as React from 'react';
import * as AD from '@radix-ui/react-alert-dialog';
import { AlertTriangle } from 'lucide-react';
import { Button } from './button';

interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}
type Resolver = (v: boolean) => void;
const Ctx = React.createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

/** Diálogo de confirmação global: `const confirm = useConfirm(); if (await confirm({...}))` */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: Resolver }) | null>(null);
  const confirm = React.useCallback(
    (o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })),
    [],
  );
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <AD.Root open={!!state} onOpenChange={(o) => !o && close(false)}>
        <AD.Portal>
          <AD.Overlay className="fixed inset-0 z-50 bg-stone-950/40 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <AD.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-card p-5 shadow-lift data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95">
            <div className="flex gap-4">
              {state?.destructive && (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              )}
              <div className="space-y-2">
                <AD.Title className="text-base font-semibold">{state?.title}</AD.Title>
                <AD.Description className="text-sm text-muted-foreground">{state?.description ?? 'Deseja continuar?'}</AD.Description>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <AD.Cancel asChild>
                <Button variant="outline">{state?.cancelText ?? 'Cancelar'}</Button>
              </AD.Cancel>
              <AD.Action asChild>
                <Button variant={state?.destructive ? 'destructive' : 'default'} onClick={() => close(true)}>
                  {state?.confirmText ?? 'Confirmar'}
                </Button>
              </AD.Action>
            </div>
          </AD.Content>
        </AD.Portal>
      </AD.Root>
    </Ctx.Provider>
  );
}

export const useConfirm = () => React.useContext(Ctx);
