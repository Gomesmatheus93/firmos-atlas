import { D, type Db } from '../db';
import type { Ctx } from '../context';
import { businessRule } from '../errors';
import { assertRefs } from '../lib/refs';

type Who = Pick<Ctx, 'tenantId' | 'userId' | 'userName'>;

export async function ensureFgStock(tx: Db, who: Who, productId: string) {
  const s = await tx.finishedGoodStock.findFirst({ where: { productId } });
  if (s) return s;
  await assertRefs(tx, [{ model: 'product', ids: productId, label: 'Produto' }]);
  return tx.finishedGoodStock.create({ data: { tenantId: who.tenantId, productId } });
}

async function move(
  tx: Db,
  who: Who,
  productId: string,
  p: { qtyDelta: number; reservedDelta: number; type: string; reason?: string | null; refType?: string | null; refId?: string | null },
) {
  const s = await ensureFgStock(tx, who, productId);
  const updated = await tx.finishedGoodStock.update({
    where: { id: s.id },
    data: { quantity: { increment: p.qtyDelta }, reserved: { increment: p.reservedDelta } },
  });
  if (updated.reserved < 0 || updated.reserved > Math.max(updated.quantity, 0)) {
    throw businessRule('Movimentação inválida: a reserva ficaria maior que o saldo físico.');
  }
  await tx.finishedGoodMovement.create({
    data: {
      tenantId: who.tenantId,
      productId,
      type: p.type,
      quantity: p.qtyDelta,
      reservedDelta: p.reservedDelta,
      balanceAfter: updated.quantity,
      reason: p.reason ?? null,
      refType: p.refType ?? null,
      refId: p.refId ?? null,
      userName: who.userName,
    },
  });
  return updated;
}

/**
 * Entrada de mercadoria comprada para revenda: atualiza o custo médio ponderado
 * (só sobre o saldo positivo) antes de somar as unidades.
 */
export async function fgPurchaseEntry(tx: Db, who: Who, productId: string, qty: number, unitCost: number, reason: string, refId: string) {
  const s = await ensureFgStock(tx, who, productId);
  const cur = Math.max(0, s.quantity);
  const avg = cur + qty > 0 ? D(s.avgCost).times(cur).plus(D(unitCost).times(qty)).div(cur + qty) : D(unitCost);
  await tx.finishedGoodStock.update({ where: { id: s.id }, data: { avgCost: avg.toDecimalPlaces(4) } });
  return move(tx, who, productId, { qtyDelta: qty, reservedDelta: 0, type: 'ENTRADA_COMPRA', reason, refType: 'PURCHASE', refId });
}

/** Entrada (produção, devolução, ajuste +). */
export const fgEntry = (tx: Db, who: Who, productId: string, qty: number, type: string, reason?: string, refType?: string, refId?: string) =>
  move(tx, who, productId, { qtyDelta: qty, reservedDelta: 0, type, reason, refType, refId });

/** Saída livre (avaria, ajuste −): não pode consumir o que está reservado. */
export async function fgExit(tx: Db, who: Who, productId: string, qty: number, type: string, reason?: string) {
  const s = await ensureFgStock(tx, who, productId);
  if (s.quantity - s.reserved < qty) throw businessRule(`Saldo disponível insuficiente (disponível: ${s.quantity - s.reserved}).`);
  return move(tx, who, productId, { qtyDelta: -qty, reservedDelta: 0, type, reason });
}

/** Reserva até `qty` unidades disponíveis. Retorna quanto conseguiu reservar. */
export async function fgReserve(tx: Db, who: Who, productId: string, qty: number, reason: string, refType: string, refId: string) {
  const s = await ensureFgStock(tx, who, productId);
  const take = Math.max(0, Math.min(qty, s.quantity - s.reserved));
  if (take > 0) await move(tx, who, productId, { qtyDelta: 0, reservedDelta: take, type: 'RESERVA', reason, refType, refId });
  return take;
}

export async function fgRelease(tx: Db, who: Who, productId: string, qty: number, reason: string, refType: string, refId: string) {
  if (qty <= 0) return;
  await move(tx, who, productId, { qtyDelta: 0, reservedDelta: -qty, type: 'LIBERACAO_RESERVA', reason, refType, refId });
}

/** Saída de unidades reservadas (entrega/retirada do pedido). */
export async function fgShipReserved(tx: Db, who: Who, productId: string, qty: number, reason: string, refType: string, refId: string) {
  if (qty <= 0) return;
  await move(tx, who, productId, { qtyDelta: -qty, reservedDelta: -qty, type: 'SAIDA_ENTREGA', reason, refType, refId });
}
