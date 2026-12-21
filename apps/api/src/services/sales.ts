import type { SalesOrderInput } from '@atlas/shared';
import { D, Prisma, type Db, type TenantDb } from '../db';
import type { Ctx } from '../context';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { nextNumber } from '../lib/sequence';
import { addDays, todayDateOnly, toDateOnly } from '../lib/http';
import { getVertical } from '../verticals';
import { materialCostMap, productCost } from './costs';
import { fgRelease, fgReserve, fgShipReserved } from './finished-goods';
import { createProductionOrder, customScale } from './production';
import { splitInstallments } from './purchases';
import { syncOrderStatus } from './order-sync';
import { assertRefs } from '../lib/refs';

type Who = Pick<Ctx, 'tenantId' | 'userId' | 'userName'>;

export function computeTotals(b: Pick<SalesOrderInput, 'items' | 'discountType' | 'discountValue' | 'freight' | 'hasInstallation' | 'installationValue'>) {
  const subtotal = b.items.reduce((s, i) => s.plus(D(i.unitPrice).times(i.quantity)), D(0)).toDecimalPlaces(2);
  let discount = b.discountType === 'PERCENT' ? subtotal.times(b.discountValue).div(100) : D(b.discountValue);
  discount = Prisma.Decimal.min(discount, subtotal).toDecimalPlaces(2);
  const install = b.hasInstallation ? D(b.installationValue) : D(0);
  return { subtotal, discountAmount: discount, total: subtotal.minus(discount).plus(b.freight).plus(install).toDecimalPlaces(2) };
}

async function buildItems(tx: Db, who: Who, b: SalesOrderInput) {
  await assertRefs(tx, [
    { model: 'customer', ids: b.customerId, label: 'Cliente', where: { deletedAt: null } },
    { model: 'customerAddress', ids: b.deliveryAddressId, label: 'Endereço do cliente', where: { customerId: b.customerId } },
    { model: 'user', ids: b.sellerId, label: 'Vendedor' },
  ]);
  const costs = await materialCostMap(tx);
  const out = [];
  for (const i of b.items) {
    const p = await tx.product.findFirst({ where: { id: i.productId, deletedAt: null }, include: { bom: true, stock: true } });
    if (!p) throw notFound('Produto');
    if (p.isCustom && (!i.customHeightCm || !i.customWidthCm)) throw businessRule(`Informe altura e largura do item sob medida “${p.name}”.`);
    const scale = customScale(p, i.customHeightCm, i.customWidthCm).toNumber();
    const c = productCost(p, costs);
    const unitCost = c.materials * scale + p.laborCost.toNumber();
    const desc = i.description || (p.isCustom ? `${p.name} — ${i.customHeightCm} × ${i.customWidthCm} cm` : p.name);
    out.push({
      tenantId: who.tenantId,
      productId: p.id,
      description: desc,
      quantity: Math.round(i.quantity),
      unitPrice: D(i.unitPrice),
      total: D(i.unitPrice).times(Math.round(i.quantity)).toDecimalPlaces(2),
      unitCost: D(unitCost).toDecimalPlaces(2),
      customHeightCm: p.isCustom ? (i.customHeightCm ?? null) : null,
      customWidthCm: p.isCustom ? (i.customWidthCm ?? null) : null,
    });
  }
  return out;
}

function orderData(b: SalesOrderInput) {
  const t = computeTotals(b);
  return {
    customerId: b.customerId,
    issueDate: toDateOnly(b.issueDate)!,
    validUntil: b.validUntil ? toDateOnly(b.validUntil) : null,
    discountType: b.discountType,
    discountValue: D(b.discountValue),
    freight: D(b.freight),
    hasDelivery: b.hasDelivery,
    deliveryAddressId: b.hasDelivery || b.hasInstallation ? b.deliveryAddressId || null : null,
    hasInstallation: b.hasInstallation,
    installationValue: b.hasInstallation ? D(b.installationValue) : D(0),
    paymentMethod: b.paymentMethod || null,
    installments: b.installments,
    firstDueDays: b.firstDueDays,
    intervalDays: b.intervalDays,
    notes: b.notes || null,
    ...t,
  };
}

async function sellerOf(tx: Db, who: Who, sellerId?: string | null) {
  if (!sellerId) return { sellerId: who.userId, sellerName: who.userName };
  const u = await tx.user.findFirst({ where: { id: sellerId } });
  return { sellerId, sellerName: u?.name ?? who.userName };
}

export async function createOrder(db: TenantDb, who: Who, b: SalesOrderInput) {
  return db.$transaction(async (tx) => {
    const items = await buildItems(tx, who, b);
    const number = await nextNumber(tx, who.tenantId, 'order');
    const o = await tx.salesOrder.create({
      data: { tenantId: who.tenantId, number, ...orderData(b), ...(await sellerOf(tx, who, b.sellerId)), items: { create: items } },
    });
    await audit(tx, who, 'create', 'SalesOrder', o.id, `Criou o orçamento nº ${number} (${o.total.toFixed(2)})`);
    return o;
  });
}

export async function updateOrder(db: TenantDb, who: Who, id: string, b: SalesOrderInput) {
  return db.$transaction(async (tx) => {
    const cur = await tx.salesOrder.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw notFound('Pedido');
    if (cur.status !== 'ORCAMENTO') throw businessRule('Só orçamentos podem ser editados. Pedidos aprovados devem ser cancelados e refeitos.');
    const items = await buildItems(tx, who, b);
    await tx.salesOrderItem.deleteMany({ where: { orderId: id } });
    const o = await tx.salesOrder.update({ where: { id }, data: { ...orderData(b), ...(await sellerOf(tx, who, b.sellerId)), items: { create: items } } });
    await audit(tx, who, 'update', 'SalesOrder', id, `Alterou o orçamento nº ${o.number}`);
    return o;
  });
}

export function addressText(a: { street: string; number: string | null; complement: string | null; district: string | null; city: string; state: string | null } | null | undefined) {
  if (!a) return '';
  return [`${a.street}${a.number ? `, ${a.number}` : ''}`, a.complement, a.district, `${a.city}${a.state ? `/${a.state}` : ''}`].filter(Boolean).join(' — ');
}

/**
 * APROVAÇÃO DO ORÇAMENTO → PEDIDO (transação única):
 * 1) para cada item: reserva o disponível no estoque de acabados; o que faltar (ou item sob medida) vira OP;
 * 2) gera as contas a receber conforme a condição de pagamento;
 * 3) cria os registros de entrega e/ou instalação (a agendar ou agendados);
 * 4) status: PRONTO (tudo reservado) ou EM_PRODUCAO.
 */
export async function approveOrder(db: TenantDb, who: Who & { vertical?: string; production?: boolean }, id: string, opts: { deliveryDate?: string | null; installationDate?: string | null } = {}) {
  return db.$transaction(async (tx) => {
    const o = await tx.salesOrder.findFirst({ where: { id, deletedAt: null }, include: { items: { include: { product: true } }, customer: true, deliveryAddress: true } });
    if (!o) throw notFound('Pedido');
    if (o.status !== 'ORCAMENTO') throw businessRule('Este orçamento já foi aprovado ou cancelado.');
    const locked = await tx.salesOrder.updateMany({ where: { id, status: 'ORCAMENTO' }, data: { status: 'APROVADO', approvedAt: new Date() } });
    if (locked.count === 0) throw businessRule('Este orçamento já foi aprovado.');

    const due = opts.deliveryDate ? toDateOnly(opts.deliveryDate)! : addDays(todayDateOnly(), 15);
    let opsCreated = 0;
    const canProduce = who.production !== false;
    for (const it of o.items) {
      if (it.product.isService) continue; // serviço não tem estoque nem produção
      let reserved = 0;
      if (!it.product.isCustom) {
        reserved = await fgReserve(tx, who, it.productId, it.quantity, `Pedido nº ${o.number}`, 'ORDER', o.id);
        if (reserved) await tx.salesOrderItem.update({ where: { id: it.id }, data: { reservedQty: reserved } });
      }
      const missing = it.quantity - reserved;
      // sem módulo de produção (ex.: comércio) o item aguarda a chegada da mercadoria,
      // que é reservada automaticamente no recebimento da compra
      if (missing > 0 && canProduce) {
        await createProductionOrder(
          tx,
          who,
          {
            productId: it.productId,
            quantity: missing,
            salesOrderId: o.id,
            salesOrderItemId: it.id,
            dueDate: due.toISOString().slice(0, 10),
            priority: 'NORMAL',
            notes: `Gerada automaticamente pelo pedido nº ${o.number} — ${o.customer.name}`,
            customHeightCm: it.customHeightCm?.toNumber() ?? null,
            customWidthCm: it.customWidthCm?.toNumber() ?? null,
          },
          who.vertical,
        );
        opsCreated++;
      }
    }

    const category = await tx.financialCategory.findFirst({ where: { key: 'vendas' } });
    const parts = splitInstallments(o.total, o.installments);
    const base = todayDateOnly();
    for (let i = 0; i < parts.length; i++) {
      await tx.financialTitle.create({
        data: {
          tenantId: who.tenantId,
          kind: 'RECEBER',
          description: `Pedido nº ${o.number} — ${o.customer.name}`,
          customerId: o.customerId,
          salesOrderId: o.id,
          categoryId: category?.id ?? null,
          installment: i + 1,
          installmentsTotal: parts.length,
          issueDate: base,
          dueDate: addDays(base, o.firstDueDays + i * o.intervalDays),
          amount: parts[i]!,
          paymentMethod: o.paymentMethod,
        },
      });
    }

    const addr = addressText(o.deliveryAddress) || 'Endereço a confirmar com o cliente';
    if (o.hasDelivery) {
      await tx.delivery.create({
        data: {
          tenantId: who.tenantId,
          number: await nextNumber(tx, who.tenantId, 'delivery'),
          salesOrderId: o.id,
          address: addr,
          status: opts.deliveryDate ? 'AGENDADA' : 'PENDENTE',
          scheduledAt: opts.deliveryDate ? new Date(`${opts.deliveryDate.slice(0, 10)}T08:00:00`) : null,
        },
      });
    }
    if (o.hasInstallation) {
      await tx.installation.create({
        data: {
          tenantId: who.tenantId,
          number: await nextNumber(tx, who.tenantId, 'installation'),
          salesOrderId: o.id,
          address: addr,
          status: opts.installationDate ? 'AGENDADA' : 'PENDENTE',
          scheduledAt: opts.installationDate ? new Date(`${opts.installationDate.slice(0, 10)}T08:00:00`) : null,
          checklist: getVertical(who.vertical).installationChecklist.map((label) => ({ label, done: false })),
        },
      });
    }
    const status = await syncOrderStatus(tx, o.id);
    await audit(tx, who, 'status', 'SalesOrder', o.id, `Aprovou o pedido nº ${o.number}: ${opsCreated} OP(s) gerada(s), ${parts.length} parcela(s) a receber`);
    return { status, opsCreated, installments: parts.length };
  });
}

/** Entrega (ou retirada) do pedido: baixa as reservas do estoque de acabados e atualiza o pedido. */
export async function markOrderDelivered(tx: Db, who: Who, orderId: string, ref: { refType: string; refId: string }) {
  const o = await tx.salesOrder.findFirst({ where: { id: orderId }, include: { items: { include: { product: { select: { isService: true } } } }, installations: true } });
  if (!o) throw notFound('Pedido');
  if (o.status === 'ENTREGUE' || o.status === 'CONCLUIDO') return o.status;
  if (o.status !== 'PRONTO') throw businessRule(`O pedido nº ${o.number} ainda não está pronto: há itens em produção ou sem reserva no estoque.`);
  for (const it of o.items) {
    if (it.product.isService) {
      await tx.salesOrderItem.update({ where: { id: it.id }, data: { deliveredQty: it.quantity } });
      continue;
    }
    if (it.reservedQty > 0) {
      await fgShipReserved(tx, who, it.productId, it.reservedQty, `Pedido nº ${o.number}`, ref.refType, ref.refId);
      await tx.salesOrderItem.update({ where: { id: it.id }, data: { deliveredQty: { increment: it.reservedQty }, reservedQty: 0 } });
    }
  }
  const installDone = !o.hasInstallation || o.installations.some((i) => i.status === 'CONCLUIDA');
  const status = installDone ? 'CONCLUIDO' : 'ENTREGUE';
  await tx.salesOrder.update({ where: { id: orderId }, data: { status, deliveredAt: new Date(), ...(status === 'CONCLUIDO' ? { completedAt: new Date() } : {}) } });
  await audit(tx, who, 'status', 'SalesOrder', orderId, `Pedido nº ${o.number} ${status === 'CONCLUIDO' ? 'entregue e concluído' : 'entregue (aguardando instalação)'}`);
  return status;
}

/** Instalação concluída: se o pedido já foi entregue, ele é concluído. */
export async function onInstallationDone(tx: Db, who: Who, orderId: string) {
  const o = await tx.salesOrder.findFirst({ where: { id: orderId } });
  if (o?.status === 'ENTREGUE') {
    await tx.salesOrder.update({ where: { id: orderId }, data: { status: 'CONCLUIDO', completedAt: new Date() } });
    await audit(tx, who, 'status', 'SalesOrder', orderId, `Pedido nº ${o.number} concluído após a instalação`);
  }
}

export async function cancelOrder(db: TenantDb, who: Who, id: string) {
  return db.$transaction(async (tx) => {
    const o = await tx.salesOrder.findFirst({ where: { id, deletedAt: null }, include: { items: true, titles: true, productionOrders: true } });
    if (!o) throw notFound('Pedido');
    if (['ENTREGUE', 'CONCLUIDO', 'CANCELADO'].includes(o.status)) throw businessRule('Pedidos entregues, concluídos ou já cancelados não podem ser cancelados.');
    if (o.titles.some((t) => t.paidAmount.gt(0))) throw businessRule('Este pedido tem parcelas recebidas. Estorne os recebimentos no Financeiro antes de cancelar.');
    for (const it of o.items) {
      if (it.reservedQty > 0) await fgRelease(tx, who, it.productId, it.reservedQty, `Cancelamento do pedido nº ${o.number}`, 'ORDER', o.id);
    }
    await tx.salesOrderItem.updateMany({ where: { orderId: id }, data: { reservedQty: 0 } });
    // OPs não iniciadas são canceladas; as já iniciadas seguem e vão para estoque livre
    await tx.productionOrder.updateMany({ where: { salesOrderId: id, status: 'AGUARDANDO' }, data: { status: 'CANCELADA' } });
    await tx.productionOrder.updateMany({ where: { salesOrderId: id, status: { in: ['EM_PRODUCAO', 'ACABAMENTO'] } }, data: { salesOrderItemId: null, notes: `Pedido nº ${o.number} cancelado — produção segue para estoque` } });
    await tx.financialTitle.updateMany({ where: { salesOrderId: id, status: { in: ['ABERTO', 'PARCIAL'] } }, data: { status: 'CANCELADO' } });
    await tx.delivery.updateMany({ where: { salesOrderId: id, status: { notIn: ['ENTREGUE'] } }, data: { status: 'CANCELADA' } });
    await tx.installation.updateMany({ where: { salesOrderId: id, status: { notIn: ['CONCLUIDA'] } }, data: { status: 'CANCELADA' } });
    await tx.salesOrder.update({ where: { id }, data: { status: 'CANCELADO', canceledAt: new Date() } });
    await audit(tx, who, 'status', 'SalesOrder', id, `Cancelou o ${o.status === 'ORCAMENTO' ? 'orçamento' : 'pedido'} nº ${o.number}`);
    return { ok: true };
  });
}
