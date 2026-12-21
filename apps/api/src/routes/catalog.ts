import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { fgAdjustSchema, fgSettingsSchema, productSchema } from '@atlas/shared';
import { guard, guardAny } from '../context';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { contains, orderBy, pageArgs, parseList } from '../lib/http';
import { materialCostMap, productCost } from '../services/costs';
import { ensureFgStock, fgEntry, fgExit } from '../services/finished-goods';
import { assertRefs } from '../lib/refs';

export async function catalogRoutes(app: FastifyInstance) {
  // ───────── Produtos (portas, janelas...) ─────────
  app.get('/products', { preHandler: guardAny(['catalogo', 'vendas', 'producao']) }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      ...(q.f.category ? { category: q.f.category } : {}),
      ...(q.f.active ? { active: q.f.active === '1' } : {}),
      ...(q.f.custom ? { isCustom: q.f.custom === '1' } : {}),
      ...(q.q ? { OR: [{ name: contains(q.q) }, { sku: contains(q.q) }, { model: contains(q.q) }] } : {}),
    };
    const [rows, total, costs] = await Promise.all([
      req.ctx.db.product.findMany({
        where,
        orderBy: orderBy(q, ['name', 'sku', 'category', 'salePrice'], { name: 'asc' }),
        ...pageArgs(q),
        include: { bom: true, stock: true, mainMaterial: { select: { name: true } } },
      }),
      req.ctx.db.product.count({ where }),
      materialCostMap(req.ctx.db),
    ]);
    const data = rows.map(({ bom, stock, ...p }) => {
      const c = productCost({ laborCost: p.laborCost, bom, stock }, costs);
      const price = p.salePrice.toNumber();
      return {
        ...p,
        bomCount: bom.length,
        estimatedCost: c.total,
        margin: price > 0 ? ((price - c.total) / price) * 100 : 0,
        stockQty: stock?.quantity ?? 0,
        available: (stock?.quantity ?? 0) - (stock?.reserved ?? 0),
      };
    });
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  app.get('/products/options', { preHandler: guard() }, async (req) => {
    const rows = await req.ctx.db.product.findMany({
      where: { deletedAt: null, active: true },
      orderBy: { name: 'asc' },
      select: { id: true, sku: true, name: true, category: true, salePrice: true, isCustom: true, isService: true, heightCm: true, widthCm: true, stock: { select: { quantity: true, reserved: true } } },
    });
    return rows.map(({ stock, ...p }) => ({ ...p, available: (stock?.quantity ?? 0) - (stock?.reserved ?? 0) }));
  });

  app.get('/products/:id', { preHandler: guardAny(['catalogo', 'vendas', 'producao']) }, async (req) => {
    const { id } = req.params as { id: string };
    const p = await req.ctx.db.product.findFirst({
      where: { id, deletedAt: null },
      include: { bom: { include: { material: { select: { id: true, name: true, unit: true, kind: true } } } }, stock: true, mainMaterial: true },
    });
    if (!p) throw notFound('Produto');
    const costs = await materialCostMap(req.ctx.db);
    const c = productCost(p, costs);
    return {
      ...p,
      bom: p.bom.map((b) => ({ ...b, unitCost: costs.get(b.materialId) ?? 0, cost: b.quantity.toNumber() * (costs.get(b.materialId) ?? 0) })),
      materialsCost: c.materials,
      estimatedCost: c.total,
    };
  });

  async function saveProduct(db: import('../db').TenantDb, tenantId: string, id: string | null, raw: unknown) {
    const b = productSchema.parse(raw);
    const { bom, minStock, location, ...data } = b;
    const clean = { ...data, mainMaterialId: data.mainMaterialId || null, photoUrl: data.photoUrl || null };
    return db.$transaction(async (tx) => {
      await assertRefs(tx, [{ model: 'material', ids: [clean.mainMaterialId, ...bom.map((x) => x.materialId)], label: 'Material', where: { deletedAt: null } }]);
      const p = id
        ? await tx.product.update({ where: { id }, data: clean })
        : await tx.product.create({ data: { ...clean, tenantId } });
      await tx.bomItem.deleteMany({ where: { productId: p.id } });
      if (bom.length) await tx.bomItem.createMany({ data: bom.map((x) => ({ tenantId, productId: p.id, materialId: x.materialId, quantity: x.quantity, notes: x.notes || null })) });
      const s = await tx.finishedGoodStock.findFirst({ where: { productId: p.id } });
      if (s) await tx.finishedGoodStock.update({ where: { id: s.id }, data: { minQuantity: minStock, location: location || null } });
      else await tx.finishedGoodStock.create({ data: { tenantId, productId: p.id, minQuantity: minStock, location: location || null } });
      return p;
    });
  }

  app.post('/products', { preHandler: guard('catalogo', 'write') }, async (req) => {
    const p = await saveProduct(req.ctx.db, req.ctx.tenantId, null, req.body);
    await audit(req.ctx.db, req.ctx, 'create', 'Product', p.id, `Cadastrou o produto ${p.sku} — ${p.name}`);
    return p;
  });
  app.put('/products/:id', { preHandler: guard('catalogo', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const p = await saveProduct(req.ctx.db, req.ctx.tenantId, id, req.body);
    await audit(req.ctx.db, req.ctx, 'update', 'Product', p.id, `Alterou o produto ${p.sku} — ${p.name}`);
    return p;
  });
  app.delete('/products/:id', { preHandler: guard('catalogo', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const p = await req.ctx.db.product.findFirst({ where: { id, deletedAt: null }, include: { stock: true } });
    if (!p) throw notFound('Produto');
    const openOps = await req.ctx.db.productionOrder.count({ where: { productId: id, status: { in: ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO'] } } });
    if (openOps) throw businessRule('Há ordens de produção abertas para este produto.');
    if ((p.stock?.quantity ?? 0) > 0) throw businessRule('O produto ainda tem saldo no estoque de acabados. Desative-o em vez de excluir.');
    await req.ctx.db.product.update({ where: { id }, data: { deletedAt: new Date(), active: false, sku: `${p.sku}#${Date.now()}` } });
    await audit(req.ctx.db, req.ctx, 'delete', 'Product', id, `Excluiu o produto ${p.name}`);
    return { ok: true };
  });

  // ───────── Estoque de acabados ─────────
  app.get('/fg-stock', { preHandler: guard('estoque_acabados') }, async (req) => {
    const q = parseList(req.query);
    const rows = await req.ctx.db.finishedGoodStock.findMany({
      where: {
        product: {
          deletedAt: null,
          isService: false,
          ...(q.f.category ? { category: q.f.category } : {}),
          ...(q.q ? { OR: [{ name: contains(q.q) }, { sku: contains(q.q) }] } : {}),
        },
      },
      include: { product: { select: { id: true, sku: true, name: true, category: true, salePrice: true, laborCost: true, isCustom: true, photoUrl: true, bom: true } } },
    });
    const costs = await materialCostMap(req.ctx.db);
    let data = rows.map(({ product: { bom, ...product }, ...s }) => {
      const available = s.quantity - s.reserved;
      const status = s.quantity <= 0 ? 'ZERADO' : s.minQuantity > 0 && available <= s.minQuantity ? 'BAIXO' : 'OK';
      const unitCost = productCost({ laborCost: product.laborCost, bom, stock: s }, costs).total;
      return { ...s, product, available, status, unitCost, value: Math.max(0, s.quantity) * unitCost, saleValue: Math.max(0, s.quantity) * product.salePrice.toNumber() };
    });
    if (q.f.only !== 'all') data = data.filter((r) => r.quantity !== 0 || r.minQuantity > 0 || r.reserved > 0);
    if (q.f.status) data = data.filter((r) => (q.f.status === 'ALERTA' ? r.status !== 'OK' : r.status === q.f.status));
    const dir = q.dir === 'desc' ? -1 : 1;
    if (q.sort === 'quantity') data.sort((a, b) => (a.quantity - b.quantity) * dir);
    else if (q.sort === 'available') data.sort((a, b) => (a.available - b.available) * dir);
    else if (q.sort === 'value') data.sort((a, b) => (a.value - b.value) * dir);
    else data.sort((a, b) => a.product.name.localeCompare(b.product.name, 'pt-BR'));
    const summary = {
      units: data.reduce((s, r) => s + Math.max(0, r.quantity), 0),
      reserved: data.reduce((s, r) => s + r.reserved, 0),
      value: data.reduce((s, r) => s + r.value, 0),
      saleValue: data.reduce((s, r) => s + r.saleValue, 0),
      lowCount: data.filter((r) => r.status !== 'OK').length,
    };
    const start = (q.page - 1) * q.pageSize;
    return { data: data.slice(start, start + q.pageSize), total: data.length, page: q.page, pageSize: q.pageSize, summary };
  });

  app.get('/fg-stock/movements', { preHandler: guard('estoque_acabados') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.FinishedGoodMovementWhereInput = {
      ...(q.f.type ? { type: q.f.type } : {}),
      ...(q.f.productId ? { productId: q.f.productId } : {}),
      ...(q.q ? { OR: [{ product: { name: contains(q.q) } }, { reason: contains(q.q) }] } : {}),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.finishedGoodMovement.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q), include: { product: { select: { name: true, sku: true } } } }),
      req.ctx.db.finishedGoodMovement.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  app.post('/fg-stock/adjust', { preHandler: guard('estoque_acabados', 'write') }, async (req) => {
    const b = fgAdjustSchema.parse(req.body);
    if (b.quantity === 0) throw businessRule('Informe uma quantidade diferente de zero.');
    return req.ctx.db.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: b.productId } });
      if (!product) throw notFound('Produto');
      if (b.type === 'AVARIA') await fgExit(tx, req.ctx, b.productId, Math.abs(b.quantity), 'AVARIA', b.reason);
      else if (b.type === 'DEVOLUCAO') await fgEntry(tx, req.ctx, b.productId, Math.abs(b.quantity), 'DEVOLUCAO', b.reason);
      else if (b.quantity > 0) await fgEntry(tx, req.ctx, b.productId, b.quantity, 'AJUSTE', b.reason);
      else await fgExit(tx, req.ctx, b.productId, -b.quantity, 'AJUSTE', b.reason);
      await audit(tx, req.ctx, 'update', 'FinishedGoodStock', b.productId, `${b.type === 'AVARIA' ? 'Avaria' : b.type === 'DEVOLUCAO' ? 'Devolução' : 'Ajuste'} de ${product.name}: ${b.quantity} (${b.reason})`);
      return { ok: true };
    });
  });

  app.put('/fg-stock/:productId', { preHandler: guard('estoque_acabados', 'write') }, async (req) => {
    const { productId } = req.params as { productId: string };
    const b = fgSettingsSchema.parse(req.body);
    const s = await ensureFgStock(req.ctx.db, req.ctx, productId);
    return req.ctx.db.finishedGoodStock.update({ where: { id: s.id }, data: { minQuantity: b.minQuantity, location: b.location || null } });
  });
}
