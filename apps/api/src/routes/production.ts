import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { productionLossSchema, productionMoveSchema, productionOrderSchema, productionStepSchema } from '@atlas/shared';
import { guard } from '../context';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { contains, orderBy, pageArgs, parseList, todayDateOnly, toDateOnly } from '../lib/http';
import { createProductionOrder, moveProductionOrder, requirementsFor } from '../services/production';
import { consumeMaterial } from '../services/raw-stock';
import { assertRefs } from '../lib/refs';

const include = {
  product: { select: { id: true, sku: true, name: true, category: true, photoUrl: true, isCustom: true } },
  responsible: { select: { id: true, name: true } },
  salesOrder: { select: { id: true, number: true, customer: { select: { name: true } } } },
  steps: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.ProductionOrderInclude;

export async function productionRoutes(app: FastifyInstance) {
  app.get('/production-orders', { preHandler: guard('producao') }, async (req) => {
    const q = parseList(req.query);
    const n = Number(q.q);
    const today = todayDateOnly();
    const where: Prisma.ProductionOrderWhereInput = {
      ...(q.f.status ? { status: q.f.status as Prisma.EnumProductionStatusFilter['equals'] } : q.f.board ? { OR: [{ status: { in: ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO'] } }, { status: 'CONCLUIDA', finishedAt: { gte: new Date(Date.now() - 14 * 864e5) } }] } : {}),
      ...(q.f.priority ? { priority: q.f.priority as Prisma.EnumPriorityFilter['equals'] } : {}),
      ...(q.f.responsibleId ? { responsibleId: q.f.responsibleId } : {}),
      ...(q.f.late === '1' ? { dueDate: { lt: today }, status: { in: ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO'] } } : {}),
      ...(q.f.salesOrderId ? { salesOrderId: q.f.salesOrderId } : {}),
      ...(q.q ? { OR: [{ product: { name: contains(q.q) } }, { product: { sku: contains(q.q) } }, { salesOrder: { customer: { name: contains(q.q) } } }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : [])] } : {}),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.productionOrder.findMany({ where, include, orderBy: orderBy(q, ['number', 'dueDate', 'priority', 'status', 'createdAt'], { createdAt: 'desc' }), ...pageArgs(q) }),
      req.ctx.db.productionOrder.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  app.get('/production-orders/stats', { preHandler: guard('producao') }, async (req) => {
    const db = req.ctx.db;
    const today = todayDateOnly();
    const byStatus = await db.productionOrder.groupBy({ by: ['status'], _count: true });
    const late = await db.productionOrder.count({ where: { dueDate: { lt: today }, status: { in: ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO'] } } });
    const done = await db.productionOrder.findMany({
      where: { status: 'CONCLUIDA', finishedAt: { gte: new Date(Date.now() - 90 * 864e5) }, startedAt: { not: null } },
      select: { startedAt: true, finishedAt: true, quantity: true, responsible: { select: { name: true } } },
    });
    const avgDays = done.length ? done.reduce((s, o) => s + (o.finishedAt!.getTime() - o.startedAt!.getTime()) / 864e5, 0) / done.length : 0;
    const prod = new Map<string, { name: string; ops: number; units: number }>();
    for (const o of done) {
      const k = o.responsible?.name ?? 'Sem responsável';
      const p = prod.get(k) ?? { name: k, ops: 0, units: 0 };
      p.ops += 1;
      p.units += o.quantity;
      prod.set(k, p);
    }
    return {
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      late,
      avgDays: Math.round(avgDays * 10) / 10,
      productivity: [...prod.values()].sort((a, b) => b.units - a.units),
    };
  });

  app.get('/production-orders/:id', { preHandler: guard('producao') }, async (req) => {
    const { id } = req.params as { id: string };
    const op = await req.ctx.db.productionOrder.findFirst({
      where: { id },
      include: { ...include, losses: { include: { material: { select: { name: true, unit: true } } }, orderBy: { createdAt: 'desc' } } },
    });
    if (!op) throw notFound('Ordem de produção');
    const requirements = await requirementsFor(req.ctx.db, op.productId, op.quantity, op.customHeightCm, op.customWidthCm);
    const consumed = await req.ctx.db.rawMaterialMovement.findMany({ where: { refType: 'PRODUCTION', refId: op.id }, include: { material: { select: { name: true, unit: true } } } });
    return { ...op, requirements, consumed };
  });

  /** Prévia da matéria-prima necessária (usada no formulário antes de criar/iniciar). */
  app.post('/production-orders/requirements', { preHandler: guard('producao') }, async (req) => {
    const b = z.object({ productId: z.string(), quantity: z.coerce.number().int().min(1), customHeightCm: z.coerce.number().nullish(), customWidthCm: z.coerce.number().nullish() }).parse(req.body);
    return requirementsFor(req.ctx.db, b.productId, b.quantity, b.customHeightCm, b.customWidthCm);
  });

  app.post('/production-orders', { preHandler: guard('producao', 'write') }, async (req) => {
    const b = productionOrderSchema.parse(req.body);
    return req.ctx.db.$transaction((tx) => createProductionOrder(tx, req.ctx, b, req.ctx.tenant.vertical));
  });

  app.put('/production-orders/:id', { preHandler: guard('producao', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = productionOrderSchema.parse(req.body);
    const op = await req.ctx.db.productionOrder.findFirst({ where: { id } });
    if (!op) throw notFound('Ordem de produção');
    const started = op.status !== 'AGUARDANDO';
    await assertRefs(req.ctx.db, [{ model: 'product', ids: b.productId, label: 'Produto', where: { deletedAt: null } }, { model: 'employee', ids: b.responsibleId, label: 'Responsável' }, { model: 'salesOrder', ids: b.salesOrderId, label: 'Pedido' }]);
    if (started && (b.productId !== op.productId || b.quantity !== op.quantity)) {
      throw businessRule('Produto e quantidade não podem ser alterados depois que a OP foi iniciada.');
    }
    const r = await req.ctx.db.productionOrder.update({
      where: { id },
      data: {
        productId: b.productId,
        quantity: b.quantity,
        dueDate: b.dueDate ? toDateOnly(b.dueDate) : null,
        priority: b.priority,
        responsibleId: b.responsibleId || null,
        notes: b.notes || null,
        ...(started ? {} : { customHeightCm: b.customHeightCm ?? null, customWidthCm: b.customWidthCm ?? null }),
      },
    });
    await audit(req.ctx.db, req.ctx, 'update', 'ProductionOrder', id, `Alterou a OP nº ${op.number}`);
    return r;
  });

  app.post('/production-orders/:id/move', { preHandler: guard('producao', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = productionMoveSchema.parse(req.body);
    return moveProductionOrder(req.ctx.db, req.ctx, id, b.status, b.force);
  });

  app.patch('/production-orders/:id/steps/:stepId', { preHandler: guard('producao', 'write') }, async (req) => {
    const { id, stepId } = req.params as { id: string; stepId: string };
    const b = productionStepSchema.parse(req.body);
    const op = await req.ctx.db.productionOrder.findFirst({ where: { id } });
    if (!op) throw notFound('Ordem de produção');
    if (op.status === 'AGUARDANDO') throw businessRule('Inicie a OP antes de marcar as etapas.');
    if (op.status === 'CANCELADA') throw businessRule('OP cancelada.');
    const step = await req.ctx.db.productionStep.update({
      where: { id: stepId, orderId: id },
      data: b.done ? { done: true, doneAt: new Date(), doneById: req.ctx.userId, doneByName: req.ctx.userName } : { done: false, doneAt: null, doneById: null, doneByName: null },
    });
    await audit(req.ctx.db, req.ctx, 'update', 'ProductionOrder', id, `${b.done ? 'Concluiu' : 'Reabriu'} a etapa “${step.name}” da OP nº ${op.number}`);
    return step;
  });

  app.post('/production-orders/:id/losses', { preHandler: guard('producao', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = productionLossSchema.parse(req.body);
    return req.ctx.db.$transaction(async (tx) => {
      const op = await tx.productionOrder.findFirst({ where: { id } });
      if (!op) throw notFound('Ordem de produção');
      await assertRefs(tx, [{ model: 'material', ids: b.materialId, label: 'Material' }]);
      if (b.deductStock) {
        await consumeMaterial(tx, req.ctx, { materialId: b.materialId, quantity: b.quantity, type: 'PERDA', reason: `Refugo OP nº ${op.number}: ${b.reason}`, refType: 'LOSS', refId: op.id, allowNegative: true });
      }
      const loss = await tx.productionLoss.create({
        data: { tenantId: req.ctx.tenantId, orderId: id, materialId: b.materialId, quantity: b.quantity, reason: b.reason, deducted: b.deductStock, userName: req.ctx.userName },
      });
      await audit(tx, req.ctx, 'update', 'ProductionOrder', id, `Registrou perda/refugo de ${b.quantity} na OP nº ${op.number} (${b.reason})`);
      return loss;
    });
  });
}
