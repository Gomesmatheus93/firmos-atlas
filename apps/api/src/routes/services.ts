import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { deliverySchema, deliveryStatusSchema, installationSchema, installationUpdateSchema } from '@atlas/shared';
import { z } from 'zod';
import { guard, guardAny } from '../context';
import { notFound } from '../errors';
import { contains, orderBy, pageArgs, parseList, toDateOnly, addDays } from '../lib/http';
import {
  changeDeliveryStatus,
  createDelivery,
  createInstallation,
  findConflicts,
  parseDateTime,
  scheduleInstallation,
  updateDelivery,
  updateInstallation,
} from '../services/field-services';

const orderSelect = {
  select: {
    id: true,
    number: true,
    status: true,
    hasDelivery: true,
    hasInstallation: true,
    customer: { select: { id: true, name: true, phone: true, whatsapp: true } },
    items: { select: { id: true, description: true, quantity: true } },
  },
} satisfies { select: Prisma.SalesOrderSelect };

const DEFAULT_ORDER = [{ scheduledAt: { sort: 'asc', nulls: 'first' } }, { number: 'asc' }] satisfies Prisma.DeliveryOrderByWithRelationInput[];

/** Filtro de período sobre scheduledAt (from/to em aaaa-mm-dd, inclusivo). */
function periodWhere(f: Record<string, string | undefined>) {
  if (!f.from && !f.to) return {};
  return { scheduledAt: { ...(f.from ? { gte: toDateOnly(f.from)!, } : {}), ...(f.to ? { lt: addDays(toDateOnly(f.to)!, 1) } : {}) } };
}

function numberOrCustomer(q: string | undefined) {
  if (!q) return {};
  const n = Number(q.replace(/\D/g, ''));
  return { OR: [{ salesOrder: { customer: { name: contains(q) } } }, { address: contains(q) }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }, { salesOrder: { number: n } }] : [])] };
}

export async function servicesRoutes(app: FastifyInstance) {
  // ───────── Entregas ─────────
  app.get('/deliveries', { preHandler: guardAny(['entregas', 'vendas']) }, async (req) => {
    const q = parseList(req.query);
    const st = q.f.status;
    const where: Prisma.DeliveryWhereInput = {
      ...(st === 'ABERTAS' ? { status: { in: ['PENDENTE', 'AGENDADA', 'REAGENDADA', 'EM_ROTA', 'FALHOU'] } } : st ? { status: st as Prisma.EnumDeliveryStatusFilter['equals'] } : {}),
      ...(q.f.driverId ? { driverId: q.f.driverId } : {}),
      ...(q.f.unscheduled === '1' ? { scheduledAt: null } : periodWhere(q.f)),
      ...numberOrCustomer(q.q),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.delivery.findMany({ where, include: { salesOrder: orderSelect, driver: { select: { id: true, name: true } } }, orderBy: q.sort ? orderBy(q, ['scheduledAt', 'number', 'status'], { number: 'asc' }) : DEFAULT_ORDER, ...pageArgs(q) }),
      req.ctx.db.delivery.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  app.get('/deliveries/stats', { preHandler: guardAny(['entregas', 'vendas']) }, async (req) => {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart.getTime() + 864e5);
    const [pending, todayCount, route, failed, monthDone] = await Promise.all([
      req.ctx.db.delivery.count({ where: { status: 'PENDENTE' } }),
      req.ctx.db.delivery.count({ where: { status: { in: ['AGENDADA', 'REAGENDADA', 'EM_ROTA'] }, scheduledAt: { gte: dayStart, lt: dayEnd } } }),
      req.ctx.db.delivery.count({ where: { status: 'EM_ROTA' } }),
      req.ctx.db.delivery.count({ where: { status: 'FALHOU' } }),
      req.ctx.db.delivery.count({ where: { status: 'ENTREGUE', deliveredAt: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) } } }),
    ]);
    return { pending, today: todayCount, route, failed, monthDone };
  });

  app.get('/deliveries/:id', { preHandler: guardAny(['entregas', 'vendas']) }, async (req) => {
    const d = await req.ctx.db.delivery.findFirst({ where: { id: (req.params as { id: string }).id }, include: { salesOrder: orderSelect, driver: { select: { id: true, name: true, phone: true } } } });
    if (!d) throw notFound('Entrega');
    return d;
  });
  app.post('/deliveries', { preHandler: guard('entregas', 'write') }, async (req) => createDelivery(req.ctx.db, req.ctx, deliverySchema.parse(req.body)));
  app.put('/deliveries/:id', { preHandler: guard('entregas', 'write') }, async (req) =>
    updateDelivery(req.ctx.db, req.ctx, (req.params as { id: string }).id, deliverySchema.omit({ salesOrderId: true }).parse(req.body)),
  );
  app.post('/deliveries/:id/status', { preHandler: guard('entregas', 'write') }, async (req) =>
    changeDeliveryStatus(req.ctx.db, req.ctx, (req.params as { id: string }).id, deliveryStatusSchema.parse(req.body)),
  );

  // ───────── Instalações ─────────
  const installInclude = { salesOrder: orderSelect, installers: { select: { id: true, name: true, role: true } } } satisfies Prisma.InstallationInclude;

  app.get('/installations', { preHandler: guardAny(['instalacoes', 'vendas']) }, async (req) => {
    const q = parseList(req.query);
    const st = q.f.status;
    const where: Prisma.InstallationWhereInput = {
      ...(st === 'ABERTAS' ? { status: { in: ['PENDENTE', 'AGENDADA', 'EM_ANDAMENTO', 'PENDENCIA'] } } : st ? { status: st as Prisma.EnumInstallationStatusFilter['equals'] } : {}),
      ...(q.f.installerId ? { installers: { some: { id: q.f.installerId } } } : {}),
      ...(q.f.unscheduled === '1' ? { scheduledAt: null } : periodWhere(q.f)),
      ...numberOrCustomer(q.q),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.installation.findMany({ where, include: installInclude, orderBy: q.sort ? orderBy(q, ['scheduledAt', 'number', 'status'], { number: 'asc' }) : DEFAULT_ORDER, ...pageArgs(q) }),
      req.ctx.db.installation.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  app.get('/installations/stats', { preHandler: guardAny(['instalacoes', 'vendas']) }, async (req) => {
    const now = new Date();
    const weekEnd = addDays(now, 7);
    const [pending, week, running, issues, monthDone] = await Promise.all([
      req.ctx.db.installation.count({ where: { status: 'PENDENTE' } }),
      req.ctx.db.installation.count({ where: { status: 'AGENDADA', scheduledAt: { gte: addDays(now, -1), lt: weekEnd } } }),
      req.ctx.db.installation.count({ where: { status: 'EM_ANDAMENTO' } }),
      req.ctx.db.installation.count({ where: { status: 'PENDENCIA' } }),
      req.ctx.db.installation.count({ where: { status: 'CONCLUIDA', completedAt: { gte: new Date(now.getFullYear(), now.getMonth(), 1) } } }),
    ]);
    return { pending, week, running, issues, monthDone };
  });

  /** Verificação prévia de conflito de agenda (usada pelo formulário). */
  app.get('/installations/conflicts', { preHandler: guardAny(['instalacoes', 'vendas']) }, async (req) => {
    const p = z.object({ scheduledAt: z.string().optional(), durationHours: z.coerce.number().default(4), installerIds: z.string().default(''), excludeId: z.string().optional() }).parse(req.query);
    return findConflicts(req.ctx.db, parseDateTime(p.scheduledAt), p.durationHours, p.installerIds.split(',').filter(Boolean), p.excludeId);
  });

  app.get('/installations/:id', { preHandler: guardAny(['instalacoes', 'vendas']) }, async (req) => {
    const i = await req.ctx.db.installation.findFirst({ where: { id: (req.params as { id: string }).id }, include: installInclude });
    if (!i) throw notFound('Instalação');
    return i;
  });
  app.post('/installations', { preHandler: guard('instalacoes', 'write') }, async (req) =>
    createInstallation(req.ctx.db, { ...req.ctx, vertical: req.ctx.tenant.vertical }, installationSchema.parse(req.body)),
  );
  app.put('/installations/:id', { preHandler: guard('instalacoes', 'write') }, async (req) =>
    scheduleInstallation(req.ctx.db, req.ctx, (req.params as { id: string }).id, installationSchema.omit({ salesOrderId: true }).parse(req.body)),
  );
  app.patch('/installations/:id', { preHandler: guard('instalacoes', 'write') }, async (req) =>
    updateInstallation(req.ctx.db, req.ctx, (req.params as { id: string }).id, installationUpdateSchema.parse(req.body)),
  );
}
