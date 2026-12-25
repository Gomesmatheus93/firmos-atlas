import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { paymentSchema, titleSchema, titleUpdateSchema } from '@atlas/shared';
import { guard } from '../context';
import { notFound } from '../errors';
import { addDays, contains, orderBy, pageArgs, parseList, toDateOnly, todayDateOnly } from '../lib/http';
import { tenantSettings } from '../tenants';
import { accountBalances, cancelTitle, dayKey, cashflow, createTitles, isOverdue, payTitle, reversePayment, suggestCharges, updateTitle } from '../services/finance';

const titleInclude = {
  customer: { select: { id: true, name: true, whatsapp: true, phone: true } },
  supplier: { select: { id: true, name: true } },
  category: { select: { id: true, name: true } },
  salesOrder: { select: { id: true, number: true } },
  purchase: { select: { id: true, number: true } },
} satisfies Prisma.FinancialTitleInclude;

const withDerived = <T extends { status: string; dueDate: Date }>(t: T) => ({ ...t, overdue: isOverdue(t) });

function titleWhere(f: Record<string, string | undefined>, q?: string): Prisma.FinancialTitleWhereInput {
  const today = todayDateOnly();
  const st = f.status;
  const n = Number(q);
  return {
    deletedAt: null,
    ...(f.kind ? { kind: f.kind as 'RECEBER' | 'PAGAR' } : {}),
    ...(st === 'VENCIDO'
      ? { status: { in: ['ABERTO', 'PARCIAL'] }, dueDate: { lt: today } }
      : st === 'EM_ABERTO'
        ? { status: { in: ['ABERTO', 'PARCIAL'] } }
        : st === 'A_VENCER'
          ? { status: { in: ['ABERTO', 'PARCIAL'] }, dueDate: { gte: today } }
          : st
            ? { status: st as 'ABERTO' | 'PARCIAL' | 'PAGO' | 'CANCELADO' }
            : { status: { not: 'CANCELADO' } }),
    ...(f.customerId ? { customerId: f.customerId } : {}),
    ...(f.supplierId ? { supplierId: f.supplierId } : {}),
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.from || f.to ? { dueDate: { ...(f.from ? { gte: toDateOnly(f.from)! } : {}), ...(f.to ? { lte: toDateOnly(f.to)! } : {}) } } : {}),
    ...(q
      ? { OR: [{ description: contains(q) }, { customer: { name: contains(q) } }, { supplier: { name: contains(q) } }, { documentNumber: contains(q) }, ...(Number.isInteger(n) && n > 0 ? [{ salesOrder: { number: n } }, { purchase: { number: n } }] : [])] }
      : {}),
  };
}

export async function financeRoutes(app: FastifyInstance) {
  app.get('/titles', { preHandler: guard('financeiro') }, async (req) => {
    const q = parseList(req.query);
    const where = titleWhere(q.f, q.q);
    const [rows, total, sums] = await Promise.all([
      req.ctx.db.financialTitle.findMany({ where, include: titleInclude, orderBy: orderBy(q, ['dueDate', 'amount', 'issueDate', 'description'], { dueDate: 'asc' }), ...pageArgs(q) }),
      req.ctx.db.financialTitle.count({ where }),
      req.ctx.db.financialTitle.aggregate({ where, _sum: { amount: true, paidAmount: true } }),
    ]);
    const amount = sums._sum.amount?.toNumber() ?? 0;
    const paid = sums._sum.paidAmount?.toNumber() ?? 0;
    return { data: rows.map(withDerived), total, page: q.page, pageSize: q.pageSize, sums: { amount, paid, open: Math.round((amount - paid) * 100) / 100 } };
  });

  app.get('/titles/:id', { preHandler: guard('financeiro') }, async (req) => {
    const t = await req.ctx.db.financialTitle.findFirst({
      where: { id: (req.params as { id: string }).id, deletedAt: null },
      include: { ...titleInclude, payments: { include: { account: { select: { id: true, name: true } } }, orderBy: { date: 'asc' } } },
    });
    if (!t) throw notFound('Conta');
    const cfg = tenantSettings(req.ctx.tenant).finance;
    return { ...withDerived(t), suggestion: suggestCharges(t.amount.minus(t.paidAmount), t.dueDate, todayDateOnly(), cfg) };
  });

  /** Multa e juros sugeridos para uma data de pagamento. */
  app.get('/titles/:id/charges', { preHandler: guard('financeiro') }, async (req) => {
    const { date, amount } = z.object({ date: z.string(), amount: z.coerce.number().optional() }).parse(req.query);
    const t = await req.ctx.db.financialTitle.findFirst({ where: { id: (req.params as { id: string }).id } });
    if (!t) throw notFound('Conta');
    const remaining = t.amount.minus(t.paidAmount);
    const base = amount !== undefined && amount > 0 && amount < remaining.toNumber() ? new Prisma.Decimal(amount) : remaining;
    return suggestCharges(base, t.dueDate, toDateOnly(date)!, tenantSettings(req.ctx.tenant).finance);
  });

  app.post('/titles', { preHandler: guard('financeiro', 'write') }, async (req) => createTitles(req.ctx.db, req.ctx, titleSchema.parse(req.body)));
  app.put('/titles/:id', { preHandler: guard('financeiro', 'write') }, async (req) => updateTitle(req.ctx.db, req.ctx, (req.params as { id: string }).id, titleUpdateSchema.parse(req.body)));
  app.post('/titles/:id/pay', { preHandler: guard('financeiro', 'write') }, async (req) => payTitle(req.ctx.db, req.ctx, (req.params as { id: string }).id, paymentSchema.parse(req.body)));
  app.post('/titles/:id/cancel', { preHandler: guard('financeiro', 'write') }, async (req) => cancelTitle(req.ctx.db, req.ctx, (req.params as { id: string }).id));
  app.delete('/payments/:id', { preHandler: guard('financeiro', 'write') }, async (req) => reversePayment(req.ctx.db, req.ctx, (req.params as { id: string }).id));

  /**
   * Cobranças: quem está devendo, agrupado por cliente. Prioriza quem está em atraso
   * (mais dias primeiro), depois o que vence hoje e nos próximos 7 dias.
   */
  app.get('/finance/collections', { preHandler: guard('financeiro') }, async (req) => {
    const today = dayKey(todayDateOnly());
    const in7 = dayKey(addDays(todayDateOnly(), 7));
    const titles = await req.ctx.db.financialTitle.findMany({
      where: { deletedAt: null, kind: 'RECEBER', status: { in: ['ABERTO', 'PARCIAL'] }, customerId: { not: null } },
      include: titleInclude,
      orderBy: { dueDate: 'asc' },
    });
    const DAY = 864e5;
    type Row = {
      customer: NonNullable<(typeof titles)[number]['customer']>;
      open: number;
      overdue: number;
      dueToday: number;
      dueWeek: number;
      daysLate: number;
      nextDue: Date | null;
      titles: ReturnType<typeof withDerived<(typeof titles)[number]>>[];
    };
    const byCustomer = new Map<string, Row>();
    const r2 = (n: number) => Math.round(n * 100) / 100;
    for (const t of titles) {
      const c = t.customer!;
      const row = byCustomer.get(c.id) ?? { customer: c, open: 0, overdue: 0, dueToday: 0, dueWeek: 0, daysLate: 0, nextDue: null, titles: [] };
      const rem = t.amount.toNumber() - t.paidAmount.toNumber();
      row.open += rem;
      const due = dayKey(t.dueDate);
      if (due < today) {
        row.overdue += rem;
        row.daysLate = Math.max(row.daysLate, Math.round((Date.parse(today) - Date.parse(due)) / DAY));
      } else {
        if (due === today) row.dueToday += rem;
        else if (due <= in7) row.dueWeek += rem;
        if (!row.nextDue) row.nextDue = t.dueDate;
      }
      row.titles.push(withDerived(t));
      byCustomer.set(c.id, row);
    }
    const status = (r: Row): 'ATRASADO' | 'HOJE' | 'SEMANA' | 'EM_DIA' => (r.overdue > 0 ? 'ATRASADO' : r.dueToday > 0 ? 'HOJE' : r.dueWeek > 0 ? 'SEMANA' : 'EM_DIA');
    const rank = { ATRASADO: 0, HOJE: 1, SEMANA: 2, EM_DIA: 3 } as const;
    const customers = [...byCustomer.values()]
      .map((r) => ({ ...r, open: r2(r.open), overdue: r2(r.overdue), dueToday: r2(r.dueToday), dueWeek: r2(r.dueWeek), status: status(r) }))
      .sort((a, b) => rank[a.status] - rank[b.status] || b.daysLate - a.daysLate || (a.nextDue?.getTime() ?? 0) - (b.nextDue?.getTime() ?? 0));
    const sum = (k: 'open' | 'overdue' | 'dueToday' | 'dueWeek') => r2(customers.reduce((s, c) => s + c[k], 0));
    return {
      summary: {
        open: sum('open'),
        overdue: sum('overdue'),
        overdueCustomers: customers.filter((c) => c.status === 'ATRASADO').length,
        dueToday: sum('dueToday'),
        dueWeek: sum('dueWeek'),
        customers: customers.length,
      },
      customers,
    };
  });

  app.get('/finance/summary', { preHandler: guard('financeiro') }, async (req) => {
    const db = req.ctx.db;
    const today = todayDateOnly();
    const monthStart = toDateOnly(`${today.toISOString().slice(0, 7)}-01`)!;
    const open = { status: { in: ['ABERTO', 'PARCIAL'] as ('ABERTO' | 'PARCIAL')[] }, deletedAt: null };
    const sum = async (where: Prisma.FinancialTitleWhereInput) => {
      const r = await db.financialTitle.aggregate({ where, _sum: { amount: true, paidAmount: true }, _count: true });
      return { value: Math.round(((r._sum.amount?.toNumber() ?? 0) - (r._sum.paidAmount?.toNumber() ?? 0)) * 100) / 100, count: r._count };
    };
    const moved = await db.$queryRaw<{ kind: string; total: number }[]>`
      SELECT t."kind"::text AS kind, COALESCE(SUM(p."total"),0)::float AS total FROM "Payment" p JOIN "FinancialTitle" t ON t.id = p."titleId"
      WHERE p."tenantId" = ${req.ctx.tenantId} AND p."date" >= ${monthStart} GROUP BY 1`;
    const [receivable, receivableOverdue, receivableWeek, payable, payableOverdue, payableWeek, accounts] = await Promise.all([
      sum({ ...open, kind: 'RECEBER' }),
      sum({ ...open, kind: 'RECEBER', dueDate: { lt: today } }),
      sum({ ...open, kind: 'RECEBER', dueDate: { gte: today, lt: addDays(today, 7) } }),
      sum({ ...open, kind: 'PAGAR' }),
      sum({ ...open, kind: 'PAGAR', dueDate: { lt: today } }),
      sum({ ...open, kind: 'PAGAR', dueDate: { gte: today, lt: addDays(today, 7) } }),
      accountBalances(db, req.ctx.tenantId),
    ]);
    return {
      receivable,
      receivableOverdue,
      receivableWeek,
      payable,
      payableOverdue,
      payableWeek,
      receivedMonth: moved.find((m) => m.kind === 'RECEBER')?.total ?? 0,
      paidMonth: moved.find((m) => m.kind === 'PAGAR')?.total ?? 0,
      balance: accounts.filter((a) => a.active).reduce((s, a) => s + a.balance, 0),
    };
  });

  app.get('/finance/cashflow', { preHandler: guard('financeiro') }, async (req) => {
    const p = z.object({ from: z.string(), to: z.string(), group: z.enum(['day', 'month']).default('month') }).parse(req.query);
    return cashflow(req.ctx.db, req.ctx.tenantId, toDateOnly(p.from)!, toDateOnly(p.to)!, p.group);
  });

  /** Extrato: movimentações (pagamentos) por conta e período. */
  app.get('/finance/statement', { preHandler: guard('financeiro') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.PaymentWhereInput = {
      ...(q.f.accountId ? { accountId: q.f.accountId } : {}),
      ...(q.f.kind ? { title: { kind: q.f.kind as 'RECEBER' | 'PAGAR' } } : {}),
      ...(q.f.from || q.f.to ? { date: { ...(q.f.from ? { gte: toDateOnly(q.f.from)! } : {}), ...(q.f.to ? { lte: toDateOnly(q.f.to)! } : {}) } } : {}),
      ...(q.q ? { OR: [{ title: { description: contains(q.q) } }, { notes: contains(q.q) }] } : {}),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.payment.findMany({ where, include: { account: { select: { name: true } }, title: { select: { id: true, kind: true, description: true, category: { select: { name: true } } } } }, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], ...pageArgs(q) }),
      req.ctx.db.payment.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });
}
