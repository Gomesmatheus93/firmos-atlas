import type { Db } from '../db';

/** Próximo número sequencial por tenant (pedido, compra, OP, entrega...). Seguro dentro de transação. */
export async function nextNumber(db: Db, tenantId: string, key: string): Promise<number> {
  const row = await db.sequenceCounter.upsert({
    where: { tenantId_key: { tenantId, key } },
    create: { tenantId, key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return row.value;
}
