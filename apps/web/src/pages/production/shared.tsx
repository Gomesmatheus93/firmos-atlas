import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle } from 'lucide-react';
import { PRODUCTION_STATUS_META, formatQty, type Priority, type ProductionStatus } from '@atlas/shared';
import { ApiError, post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Table, TBody, TD, TH, THead, TR } from '@/components/ui/table';

export interface OpRow {
  id: string;
  number: number;
  quantity: number;
  status: ProductionStatus;
  priority: Priority;
  dueDate: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  notes: string | null;
  customHeightCm: number | null;
  customWidthCm: number | null;
  materialCost: number;
  product: { id: string; sku: string; name: string; category: string; photoUrl: string | null; isCustom: boolean };
  responsible: { id: string; name: string } | null;
  salesOrder: { id: string; number: number; customer: { name: string } } | null;
  steps: { id: string; name: string; position: number; done: boolean; doneAt: string | null; doneByName: string | null }[];
}

export interface Shortage {
  materialId: string;
  name: string;
  unit: string;
  required: number;
  available: number;
  missing: number;
}

export const NEXT_STATUS: Partial<Record<ProductionStatus, { to: ProductionStatus; label: string }>> = {
  AGUARDANDO: { to: 'EM_PRODUCAO', label: 'Iniciar produção' },
  EM_PRODUCAO: { to: 'ACABAMENTO', label: 'Enviar para acabamento' },
  ACABAMENTO: { to: 'CONCLUIDA', label: 'Concluir OP' },
};

/** Mutação de status com tratamento da falta de matéria-prima (abre diálogo para forçar). */
export function useMoveOp() {
  const qc = useQueryClient();
  const [shortage, setShortage] = useState<{ id: string; to: ProductionStatus; items: Shortage[] } | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const move = async (id: string, to: ProductionStatus, force = false) => {
    setPending(id);
    try {
      const r = await post<{ shortages: Shortage[] }>(`/production-orders/${id}/move`, { status: to, force });
      toast.success(
        to === 'CONCLUIDA'
          ? 'OP concluída: produtos lançados no estoque de acabados.'
          : r.shortages.length
            ? 'OP iniciada com falta de matéria-prima (saldo ficou negativo).'
            : `OP movida para “${PRODUCTION_STATUS_META[to].label}”.${to === 'EM_PRODUCAO' ? ' Matéria-prima baixada do estoque.' : ''}`,
      );
      setShortage(null);
    } catch (e) {
      const err = e as ApiError;
      const items = (err.details as { shortages?: Shortage[] } | undefined)?.shortages;
      if (items?.length) setShortage({ id, to, items });
      else toast.error(err.message);
    } finally {
      setPending(null);
      for (const k of ['production-orders', 'production-order', 'production-stats', 'raw-stock', 'fg-stock', 'alerts', 'sales-orders', 'sales-order', 'options']) qc.invalidateQueries({ queryKey: [k] });
    }
  };

  const dialog = (
    <Dialog open={!!shortage} onOpenChange={(o) => !o && setShortage(null)}>
      <DialogContent title="Matéria-prima insuficiente" description="A ficha técnica desta OP exige mais material do que há em estoque." size="lg">
        <div className="space-y-4 p-5">
          <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p>Compre ou ajuste o estoque antes de iniciar, ou inicie mesmo assim: a baixa será feita e o saldo ficará <strong>negativo</strong> (registrado nas movimentações).</p>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <THead><TR><TH>Material</TH><TH className="text-right">Necessário</TH><TH className="text-right">Em estoque</TH><TH className="text-right">Falta</TH></TR></THead>
              <TBody>
                {shortage?.items.map((s) => (
                  <TR key={s.materialId}>
                    <TD className="font-medium">{s.name}</TD>
                    <TD className="text-right">{formatQty(s.required, s.unit)}</TD>
                    <TD className="text-right">{formatQty(s.available, s.unit)}</TD>
                    <TD className="text-right font-semibold text-destructive">{formatQty(s.missing, s.unit)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShortage(null)}>Voltar</Button>
            <Button variant="destructive" loading={!!pending} onClick={() => shortage && move(shortage.id, shortage.to, true)}>Iniciar mesmo assim</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );

  return { move, pending, dialog };
}
