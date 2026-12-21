import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { purchaseReceiveSchema, purchaseSchema, rawAdjustSchema, rawStockSettingsSchema, supplierSchema } from '@atlas/shared';
import { guard, guardAny } from '../context';
import { D } from '../db';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { contains, orderBy, pageArgs, parseList, toDateOnly } from '../lib/http';
import { cancelPurchase, createPurchase, receivePurchase, updatePurchase } from '../services/purchases';
import { rawEntry, rawExit } from '../services/raw-stock';
import { assertRefs } from '../lib/refs';

export async function purchasingRoutes(app: FastifyInstance) {
  // ───────── Fornecedores ─────────
  app.get('/suppliers', { preHandler: guard('compras') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.SupplierWhereInput = {
      deletedAt: null,
      ...(q.q ? { OR: [{ name: contains(q.q) }, { document: contains(q.q) }, { city: contains(q.q) }, { contactName: contains(q.q) }] } : {}),
    };
    const [rows, total] = await Promise.all([
      req.ctx.db.supplier.findMany({ where, orderBy: orderBy(q, ['name', 'city', 'createdAt'], { name: 'asc' }), ...pageArgs(q) }),
      req.ctx.db.supplier.count({ where }),
    ]);
    const stats = await req.ctx.db.purchase.groupBy({
      by: ['supplierId'],
      where: { supplierId: { in: rows.map((r) => r.id) }, status: 'RECEBIDO', deletedAt: null },
      _sum: { total: true },
      _count: true,
      _max: { date: true },
    });
    const data = rows.map((r) => {
      const s = stats.find((x) => x.supplierId === r.id);
      return { ...r, totalPurchased: s?._sum.total ?? 0, purchases: s?._count ?? 0, lastPurchase: s?._max.date ?? null };
    });
    return { data, total, page: q.page, pageSize: q.pageSize };
  });
  app.get('/suppliers/options', { preHandler: guardAny(['compras', 'financeiro', 'relatorios']) }, async (req) =>
    req.ctx.db.supplier.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  );
  app.post('/suppliers', { preHandler: guard('compras', 'write') }, async (req) => {
    const b = supplierSchema.parse(req.body);
    const s = await req.ctx.db.supplier.create({ data: { ...b, email: b.email || null, tenantId: req.ctx.tenantId } });
    await audit(req.ctx.db, req.ctx, 'create', 'Supplier', s.id, `Cadastrou o fornecedor ${s.name}`);
    return s;
  });
  app.put('/suppliers/:id', { preHandler: guard('compras', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = supplierSchema.parse(req.body);
    const s = await req.ctx.db.supplier.update({ where: { id }, data: { ...b, email: b.email || null } });
    await audit(req.ctx.db, req.ctx, 'update', 'Supplier', s.id, `Alterou o fornecedor ${s.name}`);
    return s;
  });
  app.delete('/suppliers/:id', { preHandler: guard('compras', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const s = await req.ctx.db.supplier.findFirst({ where: { id, deletedAt: null } });
    if (!s) throw notFound('Fornecedor');
    const open = await req.ctx.db.purchase.count({ where: { supplierId: id, status: 'PEDIDO', deletedAt: null } });
    if (open) throw businessRule('Este fornecedor tem compras em aberto. Receba ou cancele-as antes de excluir.');
    await req.ctx.db.supplier.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'delete', 'Supplier', id, `Excluiu o fornecedor ${s.name}`);
    return { ok: true };
  });

  // ───────── Compras ─────────
  app.get('/purchases', { preHandler: guard('compras') }, async (req) => {
    const q = parseList(req.query);
    const n = Number(q.q);
    const where: Prisma.PurchaseWhereInput = {
      deletedAt: null,
      ...(q.f.status ? { status: q.f.status as Prisma.EnumPurchaseStatusFilter['equals'] } : {}),
      ...(q.f.supplierId ? { supplierId: q.f.supplierId } : {}),
      ...(q.f.from || q.f.to ? { date: { ...(q.f.from ? { gte: toDateOnly(q.f.from)! } : {}), ...(q.f.to ? { lte: toDateOnly(q.f.to)! } : {}) } } : {}),
      ...(q.q
        ? { OR: [{ supplier: { name: contains(q.q) } }, { invoiceNumber: contains(q.q) }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : [])] }
        : {}),
    };
    const [data, total, sum] = await Promise.all([
      req.ctx.db.purchase.findMany({
        where,
        orderBy: orderBy(q, ['number', 'date', 'total', 'status'], { date: 'desc' }),
        ...pageArgs(q),
        include: { supplier: { select: { id: true, name: true } }, items: { select: { volume: true, material: { select: { name: true, unit: true } }, product: { select: { name: true } } } } },
      }),
      req.ctx.db.purchase.count({ where }),
      req.ctx.db.purchase.aggregate({ where, _sum: { total: true } }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize, sumTotal: sum._sum.total ?? 0 };
  });

  app.get('/purchases/:id', { preHandler: guard('compras') }, async (req) => {
    const { id } = req.params as { id: string };
    const p = await req.ctx.db.purchase.findFirst({
      where: { id, deletedAt: null },
      include: {
        supplier: true,
        items: { include: { material: { select: { id: true, name: true, unit: true, kind: true } }, product: { select: { id: true, sku: true, name: true } } } },
        titles: { orderBy: { installment: 'asc' } },
      },
    });
    if (!p) throw notFound('Compra');
    return p;
  });

  app.post('/purchases', { preHandler: guard('compras', 'write') }, async (req) => createPurchase(req.ctx.db, req.ctx, purchaseSchema.parse(req.body)));
  app.put('/purchases/:id', { preHandler: guard('compras', 'write') }, async (req) =>
    updatePurchase(req.ctx.db, req.ctx, (req.params as { id: string }).id, purchaseSchema.parse(req.body)),
  );
  app.post('/purchases/:id/receive', { preHandler: guard('compras', 'write') }, async (req) =>
    receivePurchase(req.ctx.db, req.ctx, (req.params as { id: string }).id, purchaseReceiveSchema.parse(req.body ?? {}).receivedAt),
  );
  app.post('/purchases/:id/cancel', { preHandler: guard('compras', 'write') }, async (req) => cancelPurchase(req.ctx.db, req.ctx, (req.params as { id: string }).id));
  app.delete('/purchases/:id', { preHandler: guard('compras', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const p = await req.ctx.db.purchase.findFirst({ where: { id, deletedAt: null } });
    if (!p) throw notFound('Compra');
    if (p.status === 'RECEBIDO') throw businessRule('Compra recebida não pode ser excluída. Cancele-a para estornar estoque e contas.');
    await req.ctx.db.purchase.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'delete', 'Purchase', id, `Excluiu a compra nº ${p.number}`);
    return { ok: true };
  });

  // ───────── Estoque de matéria-prima ─────────
  app.get('/raw-stock', { preHandler: guard('estoque_mp') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.RawMaterialStockWhereInput = {
      material: { deletedAt: null, ...(q.f.kind ? { kind: q.f.kind } : {}), ...(q.q ? { name: contains(q.q) } : {}) },
      ...(q.f.materialId ? { materialId: q.f.materialId } : {}),
      ...(q.f.form ? { form: q.f.form } : {}),
      ...(q.f.zero === '1' ? {} : { OR: [{ quantity: { not: 0 } }, { minQuantity: { gt: 0 } }] }),
    };
    const rows = await req.ctx.db.rawMaterialStock.findMany({
      where,
      include: { material: { select: { id: true, name: true, unit: true, kind: true } } },
      orderBy: [{ material: { name: 'asc' } }, { dimKey: 'asc' }],
    });
    let data = rows.map((r) => {
      const status = r.quantity.lte(0) ? 'ZERADO' : r.minQuantity.gt(0) && r.quantity.lte(r.minQuantity) ? 'BAIXO' : 'OK';
      return { ...r, value: r.quantity.gt(0) ? r.quantity.times(r.avgCost).toDecimalPlaces(2) : D(0), status };
    });
    if (q.f.status) data = data.filter((r) => (q.f.status === 'ALERTA' ? r.status !== 'OK' : r.status === q.f.status));
    if (q.sort === 'quantity') data.sort((a, b) => a.quantity.cmp(b.quantity) * (q.dir === 'desc' ? -1 : 1));
    if (q.sort === 'value') data.sort((a, b) => a.value.cmp(b.value) * (q.dir === 'desc' ? -1 : 1));
    const total = data.length;
    const summary = {
      totalValue: data.reduce((s, r) => s.plus(r.value), D(0)),
      totalVolume: data.filter((r) => r.material.unit === 'm3').reduce((s, r) => s.plus(r.quantity.gt(0) ? r.quantity : 0), D(0)),
      materials: new Set(data.filter((r) => r.quantity.gt(0)).map((r) => r.materialId)).size,
      lowCount: data.filter((r) => r.status !== 'OK').length,
      lines: total,
    };
    const start = (q.page - 1) * q.pageSize;
    return { data: data.slice(start, start + q.pageSize), total, page: q.page, pageSize: q.pageSize, summary };
  });

  app.get('/raw-stock/by-material', { preHandler: guard('estoque_mp') }, async (req) => {
    const rows = await req.ctx.db.rawMaterialStock.findMany({ where: { material: { deletedAt: null } }, include: { material: true } });
    const map = new Map<string, { materialId: string; name: string; unit: string; kind: string; quantity: number; value: number; minQuantity: number }>();
    for (const r of rows) {
      const m = map.get(r.materialId) ?? { materialId: r.materialId, name: r.material.name, unit: r.material.unit, kind: r.material.kind, quantity: 0, value: 0, minQuantity: 0 };
      m.quantity += r.quantity.toNumber();
      m.value += Math.max(0, r.quantity.toNumber()) * r.avgCost.toNumber();
      m.minQuantity += r.minQuantity.toNumber();
      map.set(r.materialId, m);
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
  });

  app.get('/raw-stock/movements', { preHandler: guard('estoque_mp') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.RawMaterialMovementWhereInput = {
      ...(q.f.type ? { type: q.f.type } : {}),
      ...(q.f.materialId ? { materialId: q.f.materialId } : {}),
      ...(q.f.stockId ? { stockId: q.f.stockId } : {}),
      ...(q.q ? { OR: [{ material: { name: contains(q.q) } }, { reason: contains(q.q) }, { userName: contains(q.q) }] } : {}),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.rawMaterialMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(q),
        include: { material: { select: { name: true, unit: true } }, stock: { select: { form: true, thicknessCm: true, widthCm: true, lengthM: true } } },
      }),
      req.ctx.db.rawMaterialMovement.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  /** Ajuste manual, inventário ou perda — nunca se edita o saldo diretamente. */
  app.post('/raw-stock/adjust', { preHandler: guard('estoque_mp', 'write') }, async (req) => {
    const b = rawAdjustSchema.parse(req.body);
    return req.ctx.db.$transaction(async (tx) => {
      await assertRefs(tx, [{ model: 'rawMaterialStock', ids: b.stockId, label: 'Linha de estoque' }, { model: 'material', ids: b.materialId, label: 'Material' }]);
      let stockId = b.stockId ?? null;
      if (!stockId) {
        // ajuste numa dimensão nova: cria a linha via entrada zero
        const line = await rawEntry(tx, req.ctx, {
          materialId: b.materialId!,
          form: b.form,
          thicknessCm: b.thicknessCm,
          widthCm: b.widthCm,
          lengthM: b.lengthM,
          quantity: 0,
          unitCost: b.unitCost ?? 0,
          type: 'AJUSTE',
          reason: 'Abertura de linha de estoque',
        });
        await tx.rawMaterialMovement.deleteMany({ where: { stockId: line.id, quantity: 0 } });
        stockId = line.id;
      }
      const stock = await tx.rawMaterialStock.findFirst({ where: { id: stockId }, include: { material: true } });
      if (!stock) throw notFound('Linha de estoque');
      let delta = D(b.quantity);
      if (b.type === 'INVENTARIO') delta = D(b.quantity).minus(stock.quantity);
      if (b.type === 'PERDA') delta = D(b.quantity).abs().negated();
      if (delta.isZero()) throw businessRule('O saldo informado é igual ao atual — nada a ajustar.');
      if (delta.gt(0)) {
        await rawEntry(tx, req.ctx, {
          materialId: stock.materialId,
          form: stock.form,
          thicknessCm: stock.thicknessCm,
          widthCm: stock.widthCm,
          lengthM: stock.lengthM,
          quantity: delta,
          unitCost: b.unitCost ?? stock.avgCost,
          type: b.type,
          reason: b.reason,
        });
      } else {
        await rawExit(tx, req.ctx, { stockId: stock.id, quantity: delta.negated(), type: b.type, reason: b.reason, allowNegative: b.type === 'INVENTARIO' });
      }
      await audit(tx, req.ctx, 'update', 'RawMaterialStock', stock.id, `${b.type === 'INVENTARIO' ? 'Inventário' : b.type === 'PERDA' ? 'Perda' : 'Ajuste'} de ${stock.material.name}: ${delta.toFixed(3)} (${b.reason})`);
      return { ok: true, delta };
    });
  });

  app.put('/raw-stock/:id', { preHandler: guard('estoque_mp', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = rawStockSettingsSchema.parse(req.body);
    const s = await req.ctx.db.rawMaterialStock.update({ where: { id }, data: { minQuantity: b.minQuantity, location: b.location || null } });
    await audit(req.ctx.db, req.ctx, 'update', 'RawMaterialStock', id, `Alterou estoque mínimo/localização`);
    return s;
  });
}
