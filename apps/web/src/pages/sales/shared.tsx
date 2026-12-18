import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { CheckCircle2 } from 'lucide-react';
import { del, post } from '@/lib/api';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { useConfirm } from '@/components/ui/confirm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/form/field';

const INVALIDATE = ['sales-orders', 'sales-order', 'customers', 'customer', 'production-orders', 'fg-stock', 'products', 'options', 'deliveries', 'installations', 'titles'];

/** Ações de ciclo de vida do pedido, compartilhadas entre lista e detalhe. */
export function useOrderActions() {
  const confirm = useConfirm();
  const [approving, setApproving] = useState<{ id: string; number: string; hasDelivery: boolean; hasInstallation: boolean } | null>(null);
  const cancel = useApiMutation((id: string) => post(`/sales-orders/${id}/cancel`), { success: 'Pedido cancelado. Reservas liberadas e títulos em aberto cancelados.', invalidate: INVALIDATE });
  const pickup = useApiMutation((id: string) => post(`/sales-orders/${id}/pickup`), { success: 'Retirada registrada e estoque baixado.', invalidate: INVALIDATE });
  const complete = useApiMutation((id: string) => post(`/sales-orders/${id}/complete`), { success: 'Pedido concluído.', invalidate: INVALIDATE });
  const remove = useApiMutation((id: string) => del(`/sales-orders/${id}`), { success: 'Excluído.', invalidate: INVALIDATE });
  return {
    approving,
    approve: (o: { id: string; number: string; hasDelivery: boolean; hasInstallation: boolean }) => setApproving(o),
    closeApprove: () => setApproving(null),
    cancel: async (id: string, label: string) => {
      if (await confirm({ title: `Cancelar ${label}?`, description: 'Reservas de estoque são liberadas, OPs aguardando são canceladas e títulos em aberto são cancelados. Pedidos com recebimento registrado não podem ser cancelados.', destructive: true, confirmText: 'Cancelar pedido', cancelText: 'Voltar' })) cancel.mutate(id);
    },
    pickup: async (id: string, label: string) => {
      if (await confirm({ title: `Registrar retirada do ${label}?`, description: 'Os itens reservados saem do estoque de acabados.', confirmText: 'Registrar retirada' })) pickup.mutate(id);
    },
    complete: (id: string) => complete.mutate(id),
    remove: async (id: string, label: string, onDone?: () => void) => {
      if (await confirm({ title: `Excluir ${label}?`, description: 'Esta ação não pode ser desfeita.', destructive: true, confirmText: 'Excluir' })) remove.mutate(id, { onSuccess: onDone });
    },
  };
}

export function ApproveDialog({ order, onClose }: { order: { id: string; number: string; hasDelivery: boolean; hasInstallation: boolean } | null; onClose: () => void }) {
  const form = useForm({ defaultValues: { deliveryDate: '', installationDate: '' } });
  const m = useApiMutation((v: { deliveryDate: string; installationDate: string }) => post<{ opsCreated: number; installments: number }>(`/sales-orders/${order!.id}/approve`, v), {
    success: (r) => `Pedido aprovado. ${r.opsCreated ? `${r.opsCreated} OP(s) criada(s). ` : 'Itens reservados do estoque. '}${r.installments} título(s) a receber gerado(s).`,
    invalidate: INVALIDATE,
    onSuccess: () => (form.reset(), onClose()),
  });
  return (
    <Dialog open={!!order} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Aprovar orçamento ${order?.number ?? ''}`} description="Ao aprovar: itens em estoque são reservados, o que faltar vira ordem de produção, as parcelas entram no contas a receber e a entrega/instalação é criada.">
        <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
          {order?.hasDelivery && <Field label="Data prevista da entrega" hint="Opcional — sem data, a entrega fica pendente de agendamento."><Input type="date" {...form.register('deliveryDate')} /></Field>}
          {order?.hasInstallation && <Field label="Data prevista da instalação" hint="Opcional."><Input type="date" {...form.register('installationDate')} /></Field>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Voltar</Button>
            <Button type="submit" loading={m.isPending}><CheckCircle2 /> Aprovar pedido</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
