import type { PurchaseInput } from '@atlas/shared';
import { D, Prisma, type TenantDb, type Tx } from '../db';
import type { Ctx } from '../context';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { nextNumber } from '../lib/sequence';
import { addDays, toDateOnly } from '../lib/http';
import { rawEntry, rawExit } from './raw-stock';
import { fgExit, fgPurchaseEntry } from './finished-goods';
import { allocatePendingOrders } from './order-allocation';
import { assertRefs } from '../lib/refs';

type Who = Pick<Ctx, 'tenantId' | 'userId' | 'userName'>;

function computeItems(tenantId: string, items: PurchaseInput['items']) {
  return items.map((i) => {
    const volume = D(i.volume).toDecimalPlaces(3);
    return {
      tenantId,
      materialId: i.materialId || null,
      productId: i.productId || null,
      form: i.productId ? null : i.form || null,
      thicknessCm: i.productId ? null : (i.thicknessCm ?? null),
      widthCm: i.productId ? null : (i.widthCm ?? null),
      lengthM: i.productId ? null : (i.lengthM ?? null),
      quantity: D(i.quantity),
      volume,
      unitPrice: D(i.unitPrice),
      total: volume.times(i.unitPrice).toDecimalPlaces(2),
    };
  });
}

async function checkPurchaseRefs(tx: Tx, b: PurchaseInput) {
  await assertRefs(tx, [
    { model: 'supplier', ids: b.supplierId, label: 'Fornecedor', where: { deletedAt: null } },
    { model: 'material', ids: b.items.map((i) => i.materialId), label: 'Material', where: { deletedAt: null } },
    { model: 'product', ids: b.items.map((i) => i.productId), label: 'Mercadoria', where: { deletedAt: null, isService: false } },
  ]);
  for (const i of b.items) {
    if (i.productId && !Number.isInteger(Number(i.quantity))) throw businessRule('Mercadorias são compradas em unidades inteiras.');
  }
}

export async function createPurchase(db: TenantDb, who: Who, b: PurchaseInput) {
  return db.$transaction(async (tx) => {
    await checkPurchaseRefs(tx, b);
    const items = computeItems(who.tenantId, b.items);
    const itemsTotal = items.reduce((s, i) => s.plus(i.total), D(0));
    const number = await nextNumber(tx, who.tenantId, 'purchase');
    const p = await tx.purchase.create({
      data: {
        tenantId: who.tenantId,
        number,
        supplierId: b.supplierId,
        date: toDateOnly(b.date)!,
        invoiceNumber: b.invoiceNumber || null,
        freight: D(b.freight),
        itemsTotal,
        total: itemsTotal.plus(b.freight),
        paymentMethod: b.paymentMethod || null,
        installments: b.installments,
        firstDueDate: toDateOnly(b.firstDueDate)!,
        intervalDays: b.intervalDays,
        notes: b.notes || null,
        createdById: who.userId,
        items: { create: items.map(({ tenantId: _t, ...i }) => ({ ...i, tenantId: who.tenantId })) },
      },
    });
    await audit(tx, who, 'create', 'Purchase', p.id, `Registrou a compra nº ${number}`);
    return p;
  });
}

export async function updatePurchase(db: TenantDb, who: Who, id: string, b: PurchaseInput) {
  return db.$transaction(async (tx) => {
    const cur = await tx.purchase.findFirst({ where: { id, deletedAt: null } });
    if (!cur) throw notFound('Compra');
    if (cur.status !== 'PEDIDO') throw businessRule('Só é possível editar compras com status "Pedido".');
    await checkPurchaseRefs(tx, b);
    const items = computeItems(who.tenantId, b.items);
    const itemsTotal = items.reduce((s, i) => s.plus(i.total), D(0));
    await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
    const p = await tx.purchase.update({
      where: { id },
      data: {
        supplierId: b.supplierId,
        date: toDateOnly(b.date)!,
        invoiceNumber: b.invoiceNumber || null,
        freight: D(b.freight),
        itemsTotal,
        total: itemsTotal.plus(b.freight),
        paymentMethod: b.paymentMethod || null,
        installments: b.installments,
        firstDueDate: toDateOnly(b.firstDueDate)!,
        intervalDays: b.intervalDays,
        notes: b.notes || null,
        items: { create: items },
      },
    });
    await audit(tx, who, 'update', 'Purchase', id, `Alterou a compra nº ${p.number}`);
    return p;
  });
}

/** Divide um valor em N parcelas (centavos de diferença vão para a última). */
export function splitInstallments(total: Prisma.Decimal, n: number): Prisma.Decimal[] {
  const base = total.div(n).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
  const parts = Array.from({ length: n }, () => base);
  parts[n - 1] = total.minus(base.times(n - 1));
  return parts;
}

/**
 * RECEBIMENTO DA COMPRA (transação única):
 * 1) entrada no estoque de matéria-prima de cada item (frete rateado no custo unitário);
 * 2) geração das contas a pagar (parcelas) no financeiro;
 * 3) status → Recebido.
 */
export async function receivePurchase(db: TenantDb, who: Who, id: string, receivedAt?: string) {
  return db.$transaction(async (tx: Tx) => {
    const p = await tx.purchase.findFirst({ where: { id, deletedAt: null }, include: { items: true, supplier: true } });
    if (!p) throw notFound('Compra');
    if (p.status !== 'PEDIDO') throw businessRule(p.status === 'RECEBIDO' ? 'Esta compra já foi recebida.' : 'Compra cancelada não pode ser recebida.');
    // marca primeiro (evita recebimento duplo em requisições concorrentes)
    const locked = await tx.purchase.updateMany({ where: { id, status: 'PEDIDO' }, data: { status: 'RECEBIDO', receivedAt: receivedAt ? toDateOnly(receivedAt) : new Date() } });
    if (locked.count === 0) throw businessRule('Esta compra já foi recebida.');

    const freightFactor = p.itemsTotal.gt(0) ? D(1).plus(p.freight.div(p.itemsTotal)) : D(1);
    for (const it of p.items) {
      const unitCost = it.unitPrice.times(freightFactor);
      if (it.productId) {
        // mercadoria para revenda: entra direto no estoque de produtos (custo médio com frete rateado)
        await fgPurchaseEntry(tx, who, it.productId, it.quantity.toNumber(), unitCost.toNumber(), `Compra nº ${p.number}${p.invoiceNumber ? ` · NF ${p.invoiceNumber}` : ''}`, p.id);
        continue;
      }
      await rawEntry(tx, who, {
        materialId: it.materialId!,
        form: it.form,
        thicknessCm: it.thicknessCm,
        widthCm: it.widthCm,
        lengthM: it.lengthM,
        quantity: it.volume,
        pieces: it.form ? it.quantity : 0,
        unitCost,
        type: 'ENTRADA_COMPRA',
        reason: `Compra nº ${p.number}${p.invoiceNumber ? ` · NF ${p.invoiceNumber}` : ''}`,
        refType: 'PURCHASE',
        refId: p.id,
      });
    }

    // mercadoria que chegou atende os pedidos que estavam aguardando estoque
    for (const productId of new Set(p.items.map((i) => i.productId).filter((x): x is string => !!x))) await allocatePendingOrders(tx, who, productId);

    const category = await tx.financialCategory.findFirst({ where: { key: 'compras' } });
    const parts = splitInstallments(p.total, p.installments);
    for (let i = 0; i < parts.length; i++) {
      await tx.financialTitle.create({
        data: {
          tenantId: who.tenantId,
          kind: 'PAGAR',
          description: `Compra nº ${p.number} — ${p.supplier.name}`,
          supplierId: p.supplierId,
          purchaseId: p.id,
          categoryId: category?.id ?? null,
          documentNumber: p.invoiceNumber,
          installment: i + 1,
          installmentsTotal: parts.length,
          issueDate: p.date,
          dueDate: addDays(p.firstDueDate, i * p.intervalDays),
          amount: parts[i]!,
          paymentMethod: p.paymentMethod,
        },
      });
    }
    await audit(tx, who, 'status', 'Purchase', p.id, `Recebeu a compra nº ${p.number}: estoque atualizado e ${parts.length} conta(s) a pagar geradas`);
    return tx.purchase.findFirstOrThrow({ where: { id } });
  });
}

/**
 * Cancelamento. Compra "Pedido": só muda o status. Compra "Recebida": estorna o estoque
 * (se ainda houver saldo) e cancela as contas a pagar — desde que nenhuma tenha sido paga.
 */
export async function cancelPurchase(db: TenantDb, who: Who, id: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.purchase.findFirst({ where: { id, deletedAt: null }, include: { titles: true } });
    if (!p) throw notFound('Compra');
    if (p.status === 'CANCELADO') throw businessRule('Compra já está cancelada.');
    if (p.status === 'RECEBIDO') {
      if (p.titles.some((t) => t.paidAmount.gt(0))) {
        throw businessRule('Há parcelas desta compra já pagas. Estorne os pagamentos no Financeiro antes de cancelar.');
      }
      const movs = await tx.rawMaterialMovement.findMany({ where: { refType: 'PURCHASE', refId: p.id, type: 'ENTRADA_COMPRA' } });
      for (const m of movs) {
        await rawExit(tx, who, { stockId: m.stockId, quantity: m.quantity, type: 'ESTORNO', reason: `Cancelamento da compra nº ${p.number}`, refType: 'PURCHASE', refId: p.id, allowNegative: true });
      }
      // mercadorias: só estorna o que ainda está livre (não reservado/vendido)
      const fgMovs = await tx.finishedGoodMovement.findMany({ where: { refType: 'PURCHASE', refId: p.id, type: 'ENTRADA_COMPRA' } });
      for (const m of fgMovs) await fgExit(tx, who, m.productId, m.quantity, 'ESTORNO', `Cancelamento da compra nº ${p.number}`);
      await tx.financialTitle.updateMany({ where: { purchaseId: p.id }, data: { status: 'CANCELADO' } });
    }
    const r = await tx.purchase.update({ where: { id }, data: { status: 'CANCELADO' } });
    await audit(tx, who, 'status', 'Purchase', id, `Cancelou a compra nº ${p.number}`);
    return r;
  });
}
