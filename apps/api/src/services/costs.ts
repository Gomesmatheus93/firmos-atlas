import type { Db } from '../db';

/**
 * Custo médio atual por material: média ponderada dos saldos positivos; sem saldo,
 * usa o último preço de compra. Usado no custo estimado dos produtos (ficha técnica).
 */
export async function materialCostMap(db: Db): Promise<Map<string, number>> {
  const stocks = await db.rawMaterialStock.findMany({ select: { materialId: true, quantity: true, avgCost: true } });
  const acc = new Map<string, { q: number; v: number }>();
  for (const s of stocks) {
    const q = s.quantity.toNumber();
    if (q <= 0) continue;
    const a = acc.get(s.materialId) ?? { q: 0, v: 0 };
    a.q += q;
    a.v += q * s.avgCost.toNumber();
    acc.set(s.materialId, a);
  }
  const map = new Map<string, number>();
  for (const [k, a] of acc) map.set(k, a.v / a.q);
  const last = await db.purchaseItem.findMany({ orderBy: { purchase: { date: 'desc' } }, distinct: ['materialId'], select: { materialId: true, unitPrice: true } });
  for (const l of last) if (!map.has(l.materialId)) map.set(l.materialId, l.unitPrice.toNumber());
  return map;
}

export function productCost(p: { laborCost: { toNumber(): number }; bom: { materialId: string; quantity: { toNumber(): number } }[] }, costs: Map<string, number>) {
  const materials = p.bom.reduce((s, b) => s + b.quantity.toNumber() * (costs.get(b.materialId) ?? 0), 0);
  return { materials: Math.round(materials * 100) / 100, total: Math.round((materials + p.laborCost.toNumber()) * 100) / 100 };
}
