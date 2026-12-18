import { D, Prisma, type Db } from '../db';
import type { Ctx } from '../context';
import { businessRule } from '../errors';

type Who = Pick<Ctx, 'tenantId' | 'userId' | 'userName'>;
const num = (v: Prisma.Decimal.Value | null | undefined) => (v === null || v === undefined ? null : D(v));

export function dimKey(form?: string | null, t?: Prisma.Decimal.Value | null, w?: Prisma.Decimal.Value | null, l?: Prisma.Decimal.Value | null) {
  const f = (v: Prisma.Decimal.Value | null | undefined) => (v === null || v === undefined || v === '' ? '' : D(v).toString());
  return `${form ?? '-'}|${f(t)}x${f(w)}x${f(l)}`;
}

/** Entrada de matéria-prima: soma saldo, recalcula custo médio ponderado e registra a movimentação. */
export async function rawEntry(
  tx: Db,
  who: Who,
  p: {
    materialId: string;
    form?: string | null;
    thicknessCm?: Prisma.Decimal.Value | null;
    widthCm?: Prisma.Decimal.Value | null;
    lengthM?: Prisma.Decimal.Value | null;
    quantity: Prisma.Decimal.Value;
    pieces?: Prisma.Decimal.Value;
    unitCost: Prisma.Decimal.Value;
    type: string;
    reason?: string | null;
    refType?: string | null;
    refId?: string | null;
  },
) {
  const key = dimKey(p.form, p.thicknessCm, p.widthCm, p.lengthM);
  const qty = D(p.quantity);
  let stock = await tx.rawMaterialStock.findFirst({ where: { materialId: p.materialId, dimKey: key } });
  if (!stock) {
    stock = await tx.rawMaterialStock.create({
      data: {
        tenantId: who.tenantId,
        materialId: p.materialId,
        form: p.form ?? null,
        thicknessCm: num(p.thicknessCm),
        widthCm: num(p.widthCm),
        lengthM: num(p.lengthM),
        dimKey: key,
      },
    });
  }
  const oldQty = stock.quantity;
  const newQty = oldQty.plus(qty);
  const cost = D(p.unitCost);
  const avg = oldQty.lte(0) || newQty.lte(0) ? cost : oldQty.times(stock.avgCost).plus(qty.times(cost)).div(newQty);
  const updated = await tx.rawMaterialStock.update({
    where: { id: stock.id },
    data: { quantity: newQty, pieces: { increment: D(p.pieces ?? 0) }, avgCost: avg.toDecimalPlaces(4) },
  });
  await tx.rawMaterialMovement.create({
    data: {
      tenantId: who.tenantId,
      stockId: stock.id,
      materialId: p.materialId,
      type: p.type,
      quantity: qty,
      unitCost: cost.toDecimalPlaces(4),
      balanceAfter: updated.quantity,
      reason: p.reason ?? null,
      refType: p.refType ?? null,
      refId: p.refId ?? null,
      userId: who.userId,
      userName: who.userName,
    },
  });
  return updated;
}

/** Saída de uma linha de estoque específica (perda, ajuste negativo, estorno). */
export async function rawExit(
  tx: Db,
  who: Who,
  p: { stockId: string; quantity: Prisma.Decimal.Value; pieces?: Prisma.Decimal.Value; type: string; reason?: string | null; refType?: string | null; refId?: string | null; allowNegative?: boolean },
) {
  const qty = D(p.quantity);
  const stock = await tx.rawMaterialStock.findFirstOrThrow({ where: { id: p.stockId } });
  if (!p.allowNegative && stock.quantity.lt(qty)) {
    throw businessRule(`Saldo insuficiente: disponível ${stock.quantity.toFixed(3)}, solicitado ${qty.toFixed(3)}.`);
  }
  const updated = await tx.rawMaterialStock.update({
    where: { id: stock.id },
    data: { quantity: { decrement: qty }, pieces: { decrement: D(p.pieces ?? 0) } },
  });
  if (updated.pieces.lt(0)) await tx.rawMaterialStock.update({ where: { id: stock.id }, data: { pieces: 0 } });
  await tx.rawMaterialMovement.create({
    data: {
      tenantId: who.tenantId,
      stockId: stock.id,
      materialId: stock.materialId,
      type: p.type,
      quantity: qty.negated(),
      unitCost: stock.avgCost,
      balanceAfter: updated.quantity,
      reason: p.reason ?? null,
      refType: p.refType ?? null,
      refId: p.refId ?? null,
      userId: who.userId,
      userName: who.userName,
    },
  });
  return { stock: updated, cost: qty.times(stock.avgCost) };
}

export async function materialBalance(tx: Db, materialId: string) {
  const agg = await tx.rawMaterialStock.aggregate({ where: { materialId }, _sum: { quantity: true } });
  return agg._sum.quantity ?? D(0);
}

/**
 * Consome uma quantidade de um material distribuindo entre as linhas de estoque
 * (primeiro as de maior saldo). Com allowNegative, o que faltar fica negativo na
 * linha principal (registrado como saída — rastreável). Retorna o custo total.
 */
export async function consumeMaterial(
  tx: Db,
  who: Who,
  p: { materialId: string; quantity: Prisma.Decimal.Value; type: string; reason: string; refType: string; refId: string; allowNegative?: boolean },
) {
  let remaining = D(p.quantity);
  let cost = D(0);
  const lines = await tx.rawMaterialStock.findMany({ where: { materialId: p.materialId }, orderBy: [{ quantity: 'desc' }, { createdAt: 'asc' }] });
  for (const l of lines) {
    if (remaining.lte(0)) break;
    if (l.quantity.lte(0)) continue;
    const take = Prisma.Decimal.min(l.quantity, remaining);
    const r = await rawExit(tx, who, { stockId: l.id, quantity: take, type: p.type, reason: p.reason, refType: p.refType, refId: p.refId });
    cost = cost.plus(r.cost);
    remaining = remaining.minus(take);
  }
  if (remaining.gt(0)) {
    if (!p.allowNegative) throw businessRule('Saldo insuficiente de matéria-prima.');
    let line = lines[0];
    if (!line) {
      line = await tx.rawMaterialStock.create({ data: { tenantId: who.tenantId, materialId: p.materialId, dimKey: dimKey(null) } });
    }
    const r = await rawExit(tx, who, { stockId: line.id, quantity: remaining, type: p.type, reason: `${p.reason} (sem saldo — estoque negativo)`, refType: p.refType, refId: p.refId, allowNegative: true });
    cost = cost.plus(r.cost);
  }
  return cost;
}
