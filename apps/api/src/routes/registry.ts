import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { accountSchema, categorySchema, employeeSchema, materialSchema } from '@atlas/shared';
import { guard } from '../context';
import { badRequest, notFound } from '../errors';
import { audit } from '../lib/audit';
import { contains, orderBy, pageArgs, parseList } from '../lib/http';

/** Cadastros auxiliares: funcionários, materiais (espécies/insumos), categorias e contas financeiras. */
export async function registryRoutes(app: FastifyInstance) {
  // ── Funcionários ──
  app.get('/employees', { preHandler: guard() }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.EmployeeWhereInput = { deletedAt: null, ...(q.q ? { name: contains(q.q) } : {}), ...(q.f.role ? { role: q.f.role } : {}) };
    const [data, total] = await Promise.all([
      req.ctx.db.employee.findMany({ where, orderBy: orderBy(q, ['name', 'role'], { name: 'asc' }), ...pageArgs(q) }),
      req.ctx.db.employee.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });
  app.get('/employees/options', { preHandler: guard() }, async (req) =>
    req.ctx.db.employee.findMany({ where: { deletedAt: null, active: true }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }),
  );
  app.post('/employees', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const b = employeeSchema.parse(req.body);
    const e = await req.ctx.db.employee.create({ data: { ...b, tenantId: req.ctx.tenantId } });
    await audit(req.ctx.db, req.ctx, 'create', 'Employee', e.id, `Cadastrou o funcionário ${e.name}`);
    return e;
  });
  app.put('/employees/:id', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = employeeSchema.parse(req.body);
    const e = await req.ctx.db.employee.update({ where: { id }, data: b });
    await audit(req.ctx.db, req.ctx, 'update', 'Employee', e.id, `Alterou o funcionário ${e.name}`);
    return e;
  });
  app.delete('/employees/:id', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const e = await req.ctx.db.employee.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await audit(req.ctx.db, req.ctx, 'delete', 'Employee', e.id, `Excluiu o funcionário ${e.name}`);
    return { ok: true };
  });

  // ── Materiais (espécies de madeira e insumos) ──
  app.get('/materials', { preHandler: guard() }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.MaterialWhereInput = {
      deletedAt: null,
      ...(q.q ? { OR: [{ name: contains(q.q) }, { scientificName: contains(q.q) }] } : {}),
      ...(q.f.kind ? { kind: q.f.kind } : {}),
    };
    const [rows, total] = await Promise.all([
      req.ctx.db.material.findMany({
        where,
        orderBy: orderBy(q, ['name', 'kind'], { name: 'asc' }),
        ...pageArgs(q),
        include: { stocks: { select: { quantity: true, avgCost: true } } },
      }),
      req.ctx.db.material.count({ where }),
    ]);
    const data = rows.map(({ stocks, ...m }) => {
      const qty = stocks.reduce((s, x) => s + x.quantity.toNumber(), 0);
      const value = stocks.reduce((s, x) => s + x.quantity.toNumber() * x.avgCost.toNumber(), 0);
      return { ...m, stockQty: qty, avgCost: qty > 0 ? value / qty : 0 };
    });
    return { data, total, page: q.page, pageSize: q.pageSize };
  });
  app.get('/materials/options', { preHandler: guard() }, async (req) => {
    const rows = await req.ctx.db.material.findMany({
      where: { deletedAt: null, active: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, kind: true, unit: true, stocks: { select: { quantity: true, avgCost: true } } },
    });
    return rows.map(({ stocks, ...m }) => {
      const qty = stocks.reduce((s, x) => s + x.quantity.toNumber(), 0);
      const value = stocks.reduce((s, x) => s + Math.max(0, x.quantity.toNumber()) * x.avgCost.toNumber(), 0);
      return { ...m, stockQty: qty, avgCost: qty > 0 ? value / qty : 0 };
    });
  });
  app.post('/materials', { preHandler: guard('compras', 'write') }, async (req) => {
    const b = materialSchema.parse(req.body);
    const m = await req.ctx.db.material.create({ data: { ...b, tenantId: req.ctx.tenantId } });
    await audit(req.ctx.db, req.ctx, 'create', 'Material', m.id, `Cadastrou o material ${m.name}`);
    return m;
  });
  app.put('/materials/:id', { preHandler: guard('compras', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = materialSchema.parse(req.body);
    const m = await req.ctx.db.material.update({ where: { id }, data: b });
    await audit(req.ctx.db, req.ctx, 'update', 'Material', m.id, `Alterou o material ${m.name}`);
    return m;
  });
  app.delete('/materials/:id', { preHandler: guard('compras', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const m = await req.ctx.db.material.findFirst({ where: { id, deletedAt: null }, include: { stocks: true } });
    if (!m) throw notFound('Material');
    if (m.stocks.some((s) => !s.quantity.isZero())) throw badRequest('Este material ainda tem saldo em estoque. Zere o saldo por ajuste antes de excluir.');
    await req.ctx.db.material.update({ where: { id }, data: { deletedAt: new Date(), active: false } });
    await audit(req.ctx.db, req.ctx, 'delete', 'Material', id, `Excluiu o material ${m.name}`);
    return { ok: true };
  });

  // ── Categorias financeiras ──
  app.get('/finance/categories', { preHandler: guard() }, async (req) =>
    req.ctx.db.financialCategory.findMany({ where: { active: true }, orderBy: [{ type: 'asc' }, { name: 'asc' }] }),
  );
  app.post('/finance/categories', { preHandler: guard('financeiro', 'write') }, async (req) => {
    const b = categorySchema.parse(req.body);
    const c = await req.ctx.db.financialCategory.create({ data: { ...b, tenantId: req.ctx.tenantId } });
    await audit(req.ctx.db, req.ctx, 'create', 'FinancialCategory', c.id, `Criou a categoria ${c.name}`);
    return c;
  });
  app.put('/finance/categories/:id', { preHandler: guard('financeiro', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = categorySchema.parse(req.body);
    const c = await req.ctx.db.financialCategory.update({ where: { id }, data: b });
    await audit(req.ctx.db, req.ctx, 'update', 'FinancialCategory', c.id, `Alterou a categoria ${c.name}`);
    return c;
  });
  app.delete('/finance/categories/:id', { preHandler: guard('financeiro', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const c = await req.ctx.db.financialCategory.findFirst({ where: { id } });
    if (!c) throw notFound('Categoria');
    if (c.key) throw badRequest('Esta categoria é usada pelas integrações automáticas (vendas/compras) e não pode ser excluída.');
    await req.ctx.db.financialCategory.update({ where: { id }, data: { active: false } });
    await audit(req.ctx.db, req.ctx, 'delete', 'FinancialCategory', id, `Excluiu a categoria ${c.name}`);
    return { ok: true };
  });

  // ── Contas / caixas ──
  app.get('/finance/accounts', { preHandler: guard() }, async (req) => {
    const accounts = await req.ctx.db.financialAccount.findMany({ orderBy: { name: 'asc' } });
    const sums = await req.ctx.db.payment.groupBy({ by: ['accountId'], _sum: { total: true } });
    // entradas (receber) e saídas (pagar) por conta
    const byKind = await req.ctx.db.$queryRaw<{ accountId: string; kind: string; total: number }[]>`
      SELECT p."accountId", t."kind"::text AS kind, COALESCE(SUM(p."total"),0)::float AS total
      FROM "Payment" p JOIN "FinancialTitle" t ON t.id = p."titleId"
      WHERE p."tenantId" = ${req.ctx.tenantId}
      GROUP BY p."accountId", t."kind"`;
    void sums;
    return accounts.map((a) => {
      const inflow = byKind.filter((x) => x.accountId === a.id && x.kind === 'RECEBER').reduce((s, x) => s + x.total, 0);
      const outflow = byKind.filter((x) => x.accountId === a.id && x.kind === 'PAGAR').reduce((s, x) => s + x.total, 0);
      return { ...a, inflow, outflow, balance: a.initialBalance.toNumber() + inflow - outflow };
    });
  });
  app.post('/finance/accounts', { preHandler: guard('financeiro', 'write') }, async (req) => {
    const b = accountSchema.parse(req.body);
    const a = await req.ctx.db.financialAccount.create({ data: { ...b, tenantId: req.ctx.tenantId } });
    await audit(req.ctx.db, req.ctx, 'create', 'FinancialAccount', a.id, `Criou a conta ${a.name}`);
    return a;
  });
  app.put('/finance/accounts/:id', { preHandler: guard('financeiro', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = accountSchema.parse(req.body);
    const a = await req.ctx.db.financialAccount.update({ where: { id }, data: b });
    await audit(req.ctx.db, req.ctx, 'update', 'FinancialAccount', a.id, `Alterou a conta ${a.name}`);
    return a;
  });
}
