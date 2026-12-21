import type { Db } from '../db';
import type { Ctx } from '../context';
import { fgReserve } from './finished-goods';
import { syncOrderStatus } from './order-sync';

type Who = Pick<Ctx, 'tenantId' | 'userId' | 'userName'>;

/**
 * Quando chega estoque de um produto (compra de revenda), reserva para os pedidos aprovados
 * que estão esperando por ele — do mais antigo para o mais novo. A parte já coberta por
 * ordens de produção em aberto não é reservada aqui (a OP vai suprir).
 */
export async function allocatePendingOrders(tx: Db, who: Who, productId: string) {
  const items = await tx.salesOrderItem.findMany({
    where: { productId, order: { deletedAt: null, status: { in: ['APROVADO', 'EM_PRODUCAO'] } } },
    include: { order: { select: { id: true, number: true, approvedAt: true } }, productionOrders: { where: { status: { notIn: ['CANCELADA', 'CONCLUIDA'] } }, select: { quantity: true } } },
  });
  items.sort((a, b) => (a.order.approvedAt?.getTime() ?? 0) - (b.order.approvedAt?.getTime() ?? 0));
  const touched = new Set<string>();
  for (const it of items) {
    const inProduction = it.productionOrders.reduce((s, op) => s + op.quantity, 0);
    const need = it.quantity - it.reservedQty - it.deliveredQty - inProduction;
    if (need <= 0) continue;
    const got = await fgReserve(tx, who, productId, need, `Pedido nº ${it.order.number} (chegada de mercadoria)`, 'ORDER', it.order.id);
    if (got <= 0) break; // acabou o disponível
    await tx.salesOrderItem.update({ where: { id: it.id }, data: { reservedQty: { increment: got } } });
    touched.add(it.order.id);
  }
  for (const id of touched) await syncOrderStatus(tx, id);
  return touched.size;
}
