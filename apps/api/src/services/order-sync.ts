import type { Db } from '../db';

/**
 * Recalcula o status de um pedido aprovado conforme reservas e OPs:
 * todos os itens reservados → PRONTO; alguma OP iniciada → EM_PRODUCAO; senão APROVADO.
 * Não mexe em pedidos já entregues, concluídos ou cancelados.
 */
export async function syncOrderStatus(tx: Db, orderId: string) {
  const o = await tx.salesOrder.findFirst({ where: { id: orderId }, include: { items: { include: { product: { select: { isService: true } } } }, productionOrders: true } });
  if (!o || !['APROVADO', 'EM_PRODUCAO', 'PRONTO'].includes(o.status)) return o?.status;
  // serviços não dependem de estoque: contam como prontos
  const allReserved = o.items.every((i) => i.product.isService || i.reservedQty + i.deliveredQty >= i.quantity);
  const started = o.productionOrders.some((p) => ['EM_PRODUCAO', 'ACABAMENTO', 'CONCLUIDA'].includes(p.status));
  const status = allReserved ? 'PRONTO' : started ? 'EM_PRODUCAO' : 'APROVADO';
  if (status !== o.status) await tx.salesOrder.update({ where: { id: orderId }, data: { status } });
  return status;
}
