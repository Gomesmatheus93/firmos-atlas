import type { ProductionOrderInput, ProductionStatus } from '@atlas/shared';
import { D, Prisma, type Db, type TenantDb } from '../db';
import type { Ctx } from '../context';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { nextNumber } from '../lib/sequence';
import { toDateOnly } from '../lib/http';
import { getVertical } from '../verticals';
import { consumeMaterial, materialBalance } from './raw-stock';
import { fgEntry, fgReserve } from './finished-goods';
import { syncOrderStatus } from './order-sync';
import { assertRefs } from '../lib/refs';

type Who = Pick<Ctx, 'tenantId' | 'userId' | 'userName'> & { tenant?: { vertical: string } };

export interface Requirement {
  materialId: string;
  name: string;
  unit: string;
  required: number;
  available: number;
  missing: number;
}

/** Fator de escala para produto sob medida: área pedida ÷ área de referência do produto. */
export function customScale(
  product: { heightCm: Prisma.Decimal | null; widthCm: Prisma.Decimal | null },
  h?: Prisma.Decimal.Value | null,
  w?: Prisma.Decimal.Value | null,
) {
  if (!h || !w || !product.heightCm || !product.widthCm || product.heightCm.isZero() || product.widthCm.isZero()) return D(1);
  return D(h).times(w).div(product.heightCm.times(product.widthCm));
}

/** Matéria-prima necessária (ficha técnica × quantidade × escala) e o que há em estoque. */
export async function requirementsFor(tx: Db, productId: string, qty: number, h?: Prisma.Decimal.Value | null, w?: Prisma.Decimal.Value | null): Promise<Requirement[]> {
  const product = await tx.product.findFirst({ where: { id: productId }, include: { bom: { include: { material: true } } } });
  if (!product) throw notFound('Produto');
  const scale = customScale(product, h, w);
  const out: Requirement[] = [];
  for (const b of product.bom) {
    const required = b.quantity.times(qty).times(scale).toDecimalPlaces(3);
    const available = await materialBalance(tx, b.materialId);
    out.push({
      materialId: b.materialId,
      name: b.material.name,
      unit: b.material.unit,
      required: required.toNumber(),
      available: available.toNumber(),
      missing: Prisma.Decimal.max(0, required.minus(available)).toNumber(),
    });
  }
  return out;
}

export async function createProductionOrder(tx: Db, who: Who, b: ProductionOrderInput & { salesOrderItemId?: string | null }, vertical = 'serraria') {
  const product = await tx.product.findFirst({ where: { id: b.productId, deletedAt: null } });
  if (!product) throw notFound('Produto');
  if (product.isService) throw businessRule(`“${product.name}” é um serviço e não tem ordem de produção.`);
  await assertRefs(tx, [
    { model: 'employee', ids: b.responsibleId, label: 'Responsável' },
    { model: 'salesOrder', ids: b.salesOrderId, label: 'Pedido', where: { deletedAt: null } },
    { model: 'salesOrderItem', ids: b.salesOrderItemId, label: 'Item do pedido' },
  ]);
  const number = await nextNumber(tx, who.tenantId, 'production');
  const steps = getVertical(vertical).productionSteps;
  const op = await tx.productionOrder.create({
    data: {
      tenantId: who.tenantId,
      number,
      productId: b.productId,
      quantity: b.quantity,
      salesOrderId: b.salesOrderId || null,
      salesOrderItemId: b.salesOrderItemId ?? null,
      dueDate: b.dueDate ? toDateOnly(b.dueDate) : null,
      priority: b.priority ?? 'NORMAL',
      responsibleId: b.responsibleId || null,
      notes: b.notes || null,
      customHeightCm: b.customHeightCm ?? null,
      customWidthCm: b.customWidthCm ?? null,
      createdById: who.userId,
      steps: { create: steps.map((name, i) => ({ tenantId: who.tenantId, name, position: i + 1 })) },
    },
  });
  await audit(tx, who, 'create', 'ProductionOrder', op.id, `Criou a OP nº ${number} (${b.quantity}× ${product.name})`);
  return op;
}

async function startOp(tx: Db, who: Who, op: { id: string; number: number; productId: string; quantity: number; customHeightCm: Prisma.Decimal | null; customWidthCm: Prisma.Decimal | null }, force: boolean) {
  const reqs = await requirementsFor(tx, op.productId, op.quantity, op.customHeightCm, op.customWidthCm);
  const shortages = reqs.filter((r) => r.missing > 0);
  if (shortages.length && !force) {
    throw businessRule('Matéria-prima insuficiente para iniciar esta OP.', { shortages });
  }
  let cost = D(0);
  for (const r of reqs) {
    if (r.required <= 0) continue;
    cost = cost.plus(
      await consumeMaterial(tx, who, {
        materialId: r.materialId,
        quantity: r.required,
        type: 'SAIDA_PRODUCAO',
        reason: `OP nº ${op.number}`,
        refType: 'PRODUCTION',
        refId: op.id,
        allowNegative: force,
      }),
    );
  }
  await tx.productionOrder.update({ where: { id: op.id }, data: { startedAt: new Date(), materialCost: cost.toDecimalPlaces(2) } });
  return shortages;
}

async function completeOp(tx: Db, who: Who, opId: string) {
  const op = await tx.productionOrder.findFirstOrThrow({ where: { id: opId }, include: { product: true, salesOrderItem: true, salesOrder: { select: { status: true } } } });
  await fgEntry(tx, who, op.productId, op.quantity, 'ENTRADA_PRODUCAO', `OP nº ${op.number}`, 'PRODUCTION', op.id);
  // OP vinculada a pedido: as unidades produzidas já ficam reservadas para ele
  if (op.salesOrderItem && op.salesOrder && ['APROVADO', 'EM_PRODUCAO', 'PRONTO'].includes(op.salesOrder.status)) {
    const it = op.salesOrderItem;
    const need = it.quantity - it.reservedQty - it.deliveredQty;
    if (need > 0) {
      const got = await fgReserve(tx, who, op.productId, Math.min(need, op.quantity), `Pedido (OP nº ${op.number})`, 'ORDER', it.orderId);
      await tx.salesOrderItem.update({ where: { id: it.id }, data: { reservedQty: { increment: got } } });
    }
  }
  await tx.productionStep.updateMany({ where: { orderId: op.id, done: false }, data: { done: true, doneAt: new Date(), doneById: who.userId, doneByName: who.userName } });
  await tx.productionOrder.update({ where: { id: op.id }, data: { finishedAt: new Date() } });
  if (op.salesOrderId) await syncOrderStatus(tx, op.salesOrderId);
}


/**
 * Transição de status da OP (kanban):
 * - sair de "Aguardando" baixa a matéria-prima da ficha técnica (bloqueia se faltar, a menos que force=true);
 * - chegar em "Concluída" dá entrada no estoque de acabados (e reserva para o pedido de origem);
 * - OP iniciada não volta para "Aguardando"; OP concluída/cancelada é final.
 */
export async function moveProductionOrder(db: TenantDb, who: Who, id: string, to: ProductionStatus, force = false) {
  return db.$transaction(async (tx) => {
    const op = await tx.productionOrder.findFirst({ where: { id }, include: { product: { select: { name: true } } } });
    if (!op) throw notFound('Ordem de produção');
    const from = op.status;
    if (from === to) return { op, shortages: [] as Requirement[] };
    if (from === 'CONCLUIDA' || from === 'CANCELADA') throw businessRule('OP concluída ou cancelada não pode mudar de status.');
    if (to === 'AGUARDANDO') throw businessRule('Uma OP já iniciada não pode voltar para “Aguardando início” (a matéria-prima já foi baixada).');

    // trava otimista contra cliques duplos
    const locked = await tx.productionOrder.updateMany({ where: { id, status: from }, data: { status: to } });
    if (locked.count === 0) throw businessRule('A OP foi alterada por outra pessoa. Atualize a tela.');

    let shortages: Requirement[] = [];
    if (to === 'CANCELADA') {
      await audit(tx, who, 'status', 'ProductionOrder', id, `Cancelou a OP nº ${op.number}${from !== 'AGUARDANDO' ? ' (matéria-prima já consumida não é devolvida)' : ''}`);
    } else {
      if (from === 'AGUARDANDO') shortages = await startOp(tx, who, op, force);
      if (to === 'CONCLUIDA') await completeOp(tx, who, id);
      await audit(tx, who, 'status', 'ProductionOrder', id, `OP nº ${op.number}: ${from} → ${to}${shortages.length ? ' (iniciada com falta de matéria-prima)' : ''}`);
    }
    if (op.salesOrderId) await syncOrderStatus(tx, op.salesOrderId);
    return { op: await tx.productionOrder.findFirstOrThrow({ where: { id } }), shortages };
  });
}
