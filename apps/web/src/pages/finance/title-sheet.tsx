import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, Banknote, MessageCircle, Pencil, Undo2 } from 'lucide-react';
import { TITLE_STATUS_META, formatCurrency, formatDate } from '@atlas/shared';
import { del, get, post } from '@/lib/api';
import { useAuth, useTenant } from '@/lib/auth';
import { docNumber } from '@/lib/nav';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/misc';
import { useConfirm } from '@/components/ui/confirm';
import { waLink } from '../sales/customers';
import { FINANCE_INVALIDATE } from './pay-dialog';
import { displayStatus, type TitleDetail, type TitleRow } from './types';

export function TitleSheet({ id, onClose, onPay, onEdit }: { id: string | null; onClose: () => void; onPay: (t: TitleRow) => void; onEdit: (t: TitleRow) => void }) {
  const t = useTenant();
  const { can } = useAuth();
  const canWrite = can('financeiro', 'write');
  const confirm = useConfirm();
  const { data: x } = useQuery({ queryKey: ['title', id], queryFn: () => get<TitleDetail>(`/titles/${id}`), enabled: !!id });
  const reverse = useApiMutation((pid: string) => del(`/payments/${pid}`), { success: 'Pagamento estornado.', invalidate: FINANCE_INVALIDATE });
  const cancel = useApiMutation((tid: string) => post(`/titles/${tid}/cancel`), { success: 'Título cancelado.', invalidate: FINANCE_INVALIDATE, onSuccess: onClose });
  const open = x && ['ABERTO', 'PARCIAL'].includes(x.status);
  const remaining = x ? x.amount - x.paidAmount : 0;
  const wa = x?.kind === 'RECEBER' && x.customer && open
    ? waLink(x.customer.whatsapp ?? x.customer.phone, `Olá ${x.customer.name.split(' ')[0]}! Aqui é da ${t.companyName}. Lembramos da parcela ${x.installment}/${x.installmentsTotal} de ${formatCurrency(remaining)}, com vencimento em ${formatDate(x.dueDate)}.`)
    : null;
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        size="md"
        title={x?.description ?? 'Título'}
        description={x ? `${x.kind === 'RECEBER' ? 'Conta a receber' : 'Conta a pagar'} · parcela ${x.installment}/${x.installmentsTotal}` : undefined}
        footer={
          x && canWrite && open && (
            <>
              {x.paidAmount === 0 && <Button variant="ghost" className="mr-auto text-destructive" onClick={async () => (await confirm({ title: 'Cancelar este título?', description: 'Ele deixa de contar no fluxo de caixa e nos relatórios.', destructive: true, confirmText: 'Cancelar título', cancelText: 'Voltar' })) && cancel.mutate(x.id)}><Ban /> Cancelar</Button>}
              {wa && <Button variant="outline" asChild><a href={wa} target="_blank" rel="noreferrer"><MessageCircle /> Cobrar</a></Button>}
              <Button variant="outline" onClick={() => onEdit(x)}><Pencil /> Editar</Button>
              <Button onClick={() => onPay(x)}><Banknote /> {x.kind === 'RECEBER' ? 'Receber' : 'Pagar'}</Button>
            </>
          )
        }
      >
        {!x ? (
          <div className="p-5"><Skeleton className="h-60" /></div>
        ) : (
          <div className="space-y-5 p-5 text-sm">
            <div className="flex items-center gap-2"><StatusBadge value={displayStatus(x)} meta={TITLE_STATUS_META} />{x.overdue && x.suggestion.days > 0 && <span className="text-xs text-destructive">{x.suggestion.days} dia(s) em atraso</span>}</div>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Valor</p><p className="font-semibold tabular-nums">{formatCurrency(x.amount)}</p></div>
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Pago</p><p className="font-semibold tabular-nums">{formatCurrency(x.paidAmount)}</p></div>
              <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Saldo</p><p className={`font-semibold tabular-nums ${x.overdue ? 'text-destructive' : ''}`}>{formatCurrency(remaining)}</p></div>
            </div>
            {x.overdue && (x.suggestion.fine > 0 || x.suggestion.interest > 0) && (
              <p className="rounded-md bg-red-50 p-2 text-xs text-red-800 dark:bg-red-400/10 dark:text-red-200">Se pago hoje: multa {formatCurrency(x.suggestion.fine)} + juros {formatCurrency(x.suggestion.interest)} = {formatCurrency(remaining + x.suggestion.fine + x.suggestion.interest)}</p>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-muted-foreground">{x.kind === 'RECEBER' ? 'Cliente' : 'Fornecedor'}</dt><dd>{x.customer?.name ?? x.supplier?.name ?? '—'}</dd>
              <dt className="text-muted-foreground">Categoria</dt><dd>{x.category?.name ?? '—'}</dd>
              <dt className="text-muted-foreground">Emissão</dt><dd>{formatDate(x.issueDate)}</dd>
              <dt className="text-muted-foreground">Vencimento</dt><dd>{formatDate(x.dueDate)}</dd>
              <dt className="text-muted-foreground">Forma</dt><dd>{x.paymentMethod ?? '—'}</dd>
              {x.documentNumber && (<><dt className="text-muted-foreground">Documento</dt><dd>{x.documentNumber}</dd></>)}
              {x.salesOrder && (<><dt className="text-muted-foreground">Origem</dt><dd><Link className="text-primary hover:underline" to={`/vendas/pedidos/${x.salesOrder.id}`}>Pedido {docNumber(t, 'order', x.salesOrder.number)}</Link></dd></>)}
              {x.purchase && (<><dt className="text-muted-foreground">Origem</dt><dd>Compra {docNumber(t, 'purchase', x.purchase.number)}</dd></>)}
            </dl>
            {x.notes && <p className="whitespace-pre-wrap text-muted-foreground">{x.notes}</p>}
            <section>
              <h4 className="mb-2 font-semibold">Pagamentos</h4>
              {x.payments.length ? (
                <ul className="divide-y rounded-lg border">
                  {x.payments.map((p) => (
                    <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2">
                      <div>
                        <p className="font-medium tabular-nums">{formatCurrency(p.total)} <span className="font-normal text-muted-foreground">· {formatDate(p.date)} · {p.account.name}</span></p>
                        <p className="text-xs text-muted-foreground">
                          Abatido {formatCurrency(p.amount)}{p.fine > 0 && ` · multa ${formatCurrency(p.fine)}`}{p.interest > 0 && ` · juros ${formatCurrency(p.interest)}`}{p.discount > 0 && ` · desconto ${formatCurrency(p.discount)}`}{p.method && ` · ${p.method}`}
                        </p>
                        {p.userName && <p className="text-xs text-muted-foreground">por {p.userName}</p>}
                      </div>
                      {canWrite && x.status !== 'CANCELADO' && (
                        <Button variant="ghost" size="sm" onClick={async () => (await confirm({ title: 'Estornar este pagamento?', description: `${formatCurrency(p.total)} em ${formatDate(p.date)} volta a ficar em aberto.`, confirmText: 'Estornar' })) && reverse.mutate(p.id)}><Undo2 /> Estornar</Button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">Nenhum pagamento registrado.</p>
              )}
            </section>
          </div>
        )}
      </SheetContent>
    </Dialog>
  );
}
