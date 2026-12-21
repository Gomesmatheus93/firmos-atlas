import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { customerSchema, onlyDigits, orderApproveSchema, salesOrderSchema } from '@atlas/shared';
import { guard, guardAny } from '../context';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { contains, orderBy, pageArgs, parseList, todayDateOnly, toDateOnly } from '../lib/http';
import { approveOrder, cancelOrder, createOrder, markOrderDelivered, updateOrder } from '../services/sales';
import { tenantModules } from '../tenants';

const orderInclude = {
  customer: { select: { id: true, name: true, phone: true, whatsapp: true } },
  items: { select: { id: true, description: true, quantity: true, productId: true } },
} satisfies Prisma.SalesOrderInclude;

export async function salesRoutes(app: FastifyInstance) {
  // ───────── Clientes ─────────
  app.get('/customers', { preHandler: guard('vendas') }, async (req) => {
    const q = parseList(req.query);
    const digits = onlyDigits(q.q);
    const where: Prisma.CustomerWhereInput = {
      deletedAt: null,
      ...(q.f.type ? { type: q.f.type } : {}),
      ...(q.q
        ? { OR: [{ name: contains(q.q) }, { tradeName: contains(q.q) }, { email: contains(q.q) }, ...(digits.length >= 3 ? [{ document: { contains: digits } }, { phone: { contains: digits } }, { whatsapp: { contains: digits } }] : [])] }
        : {}),
      ...(q.f.city ? { addresses: { some: { city: contains(q.f.city) } } } : {}),
    };
    const [rows, total] = await Promise.all([
      req.ctx.db.customer.findMany({ where, orderBy: orderBy(q, ['name', 'createdAt'], { name: 'asc' }), ...pageArgs(q), include: { addresses: { where: { isDefault: true }, take: 1 } } }),
      req.ctx.db.customer.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [bought, open] = await Promise.all([
      req.ctx.db.salesOrder.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, deletedAt: null, status: { notIn: ['ORCAMENTO', 'CANCELADO'] } }, _sum: { total: true }, _count: true, _max: { issueDate: true } }),
      req.ctx.db.financialTitle.groupBy({ by: ['customerId'], where: { customerId: { in: ids }, kind: 'RECEBER', status: { in: ['ABERTO', 'PARCIAL'] }, deletedAt: null }, _sum: { amount: true, paidAmount: true } }),
    ]);
    const data = rows.map((c) => {
      const b = bought.find((x) => x.customerId === c.id);
      const o = open.find((x) => x.customerId === c.id);
      return {
        ...c,
        city: c.addresses[0]?.city ?? null,
        totalBought: b?._sum.total ?? 0,
        orders: b?._count ?? 0,
        lastOrder: b?._max.issueDate ?? null,
        openBalance: (o?._sum.amount?.toNumber() ?? 0) - (o?._sum.paidAmount?.toNumber() ?? 0),
      };
    });
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  app.get('/customers/options', { preHandler: guardAny(['vendas', 'financeiro']) }, async (req) =>
    req.ctx.db.customer.findMany({ where: { deletedAt: null }, select: { id: true, name: true, document: true }, orderBy: { name: 'asc' } }),
  );

  app.get('/customers/:id', { preHandler: guardAny(['vendas', 'financeiro']) }, async (req) => {
    const { id } = req.params as { id: string };
    const c = await req.ctx.db.customer.findFirst({
      where: { id, deletedAt: null },
      include: {
        addresses: { orderBy: [{ isDefault: 'desc' }, { label: 'asc' }] },
        orders: { where: { deletedAt: null }, orderBy: { issueDate: 'desc' }, take: 50, select: { id: true, number: true, issueDate: true, status: true, total: true } },
      },
    });
    if (!c) throw notFound('Cliente');
    const titles = await req.ctx.db.financialTitle.findMany({ where: { customerId: id, kind: 'RECEBER', status: { in: ['ABERTO', 'PARCIAL'] }, deletedAt: null }, orderBy: { dueDate: 'asc' } });
    const totalBought = c.orders.filter((o) => !['ORCAMENTO', 'CANCELADO'].includes(o.status)).reduce((s, o) => s + o.total.toNumber(), 0);
    const openBalance = titles.reduce((s, t) => s + t.amount.toNumber() - t.paidAmount.toNumber(), 0);
    return { ...c, titles, totalBought, openBalance };
  });

  async function saveCustomer(db: import('../db').TenantDb, tenantId: string, id: string | null, raw: unknown) {
    const b = customerSchema.parse(raw);
    const { addresses, ...data } = b;
    const clean = { ...data, document: data.document ? onlyDigits(data.document) : null, phone: onlyDigits(data.phone) || null, whatsapp: onlyDigits(data.whatsapp) || null, email: data.email || null };
    if (clean.document) {
      const dup = await db.customer.findFirst({ where: { document: clean.document, deletedAt: null, ...(id ? { id: { not: id } } : {}) } });
      if (dup) throw businessRule(`Já existe um cliente com este CPF/CNPJ: ${dup.name}.`);
    }
    return db.$transaction(async (tx) => {
      const c = id ? await tx.customer.update({ where: { id }, data: clean }) : await tx.customer.create({ data: { ...clean, tenantId } });
      const hasDefault = addresses.some((a) => a.isDefault);
      const keep: string[] = [];
      for (const [i, a] of addresses.entries()) {
        const d = { label: a.label, street: a.street, number: a.number || null, complement: a.complement || null, district: a.district || null, city: a.city, state: a.state || null, zip: a.zip || null, isDefault: hasDefault ? a.isDefault : i === 0 };
        if (a.id) {
          await tx.customerAddress.update({ where: { id: a.id, customerId: c.id }, data: d });
          keep.push(a.id);
        } else {
          const n = await tx.customerAddress.create({ data: { ...d, tenantId, customerId: c.id } });
          keep.push(n.id);
        }
      }
      // remove endereços retirados (os usados em pedidos são preservados)
      const removed = await tx.customerAddress.findMany({ where: { customerId: c.id, id: { notIn: keep } }, include: { _count: { select: { orders: true } } } });
      for (const r of removed) if (r._count.orders === 0) await tx.customerAddress.delete({ where: { id: r.id } });
      return c;
    });
  }

  app.post('/customers', { preHandler: guard('vendas', 'write') }, async (req) => {
    const c = await saveCustomer(req.ctx.db, req.ctx.tenantId, null, req.body);
    await audit(req.ctx.db, req.ctx, 'create', 'Customer', c.id, `Cadastrou o cliente ${c.name}`);
    return c;
  });
  app.put('/customers/:id', { preHandler: guard('vendas', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const c = await saveCustomer(req.ctx.db, req.ctx.tenantId, id, req.body);
    await audit(req.ctx.db, req.ctx, 'update', 'Customer', c.id, `Alterou o cliente ${c.name}`);
    return c;
  });
  app.delete('/customers/:id', { preHandler: guard('vendas', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const c = await req.ctx.db.customer.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw notFound('Cliente');
    const open = await req.ctx.db.salesOrder.count({ where: { customerId: id, status: { in: ['APROVADO', 'EM_PRODUCAO', 'PRONTO', 'ENTREGUE'] }, deletedAt: null } });
    if (open) throw businessRule('Este cliente tem pedidos em andamento.');
    await req.ctx.db.customer.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'delete', 'Customer', id, `Excluiu o cliente ${c.name}`);
    return { ok: true };
  });

  // ───────── Orçamentos e pedidos ─────────
  app.get('/sales-orders', { preHandler: guardAny(['vendas', 'entregas', 'instalacoes', 'financeiro']) }, async (req) => {
    const q = parseList(req.query);
    const n = Number(q.q);
    const status = q.f.status;
    const where: Prisma.SalesOrderWhereInput = {
      deletedAt: null,
      ...(status === 'ABERTOS' ? { status: { in: ['APROVADO', 'EM_PRODUCAO', 'PRONTO', 'ENTREGUE'] } } : status === 'PEDIDOS' ? { status: { not: 'ORCAMENTO' } } : status ? { status: status as Prisma.EnumOrderStatusFilter['equals'] } : {}),
      ...(q.f.customerId ? { customerId: q.f.customerId } : {}),
      ...(q.f.sellerId ? { sellerId: q.f.sellerId } : {}),
      ...(q.f.from || q.f.to ? { issueDate: { ...(q.f.from ? { gte: toDateOnly(q.f.from)! } : {}), ...(q.f.to ? { lte: toDateOnly(q.f.to)! } : {}) } } : {}),
      ...(q.f.expired === '1' ? { status: 'ORCAMENTO', validUntil: { lt: todayDateOnly() } } : {}),
      ...(q.q ? { OR: [{ customer: { name: contains(q.q) } }, { items: { some: { description: contains(q.q) } } }, ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : [])] } : {}),
    };
    const [data, total, sum] = await Promise.all([
      req.ctx.db.salesOrder.findMany({ where, include: orderInclude, orderBy: orderBy(q, ['number', 'issueDate', 'total', 'status'], { number: 'desc' }), ...pageArgs(q) }),
      req.ctx.db.salesOrder.count({ where }),
      req.ctx.db.salesOrder.aggregate({ where, _sum: { total: true } }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize, sumTotal: sum._sum.total ?? 0 };
  });

  /** Pedidos aprovados/em andamento (para agendar entregas e instalações). */
  app.get('/sales-orders/options', { preHandler: guardAny(['vendas', 'entregas', 'instalacoes', 'producao']) }, async (req) => {
    const rows = await req.ctx.db.salesOrder.findMany({
      where: { deletedAt: null, status: { in: ['APROVADO', 'EM_PRODUCAO', 'PRONTO', 'ENTREGUE'] } },
      orderBy: { number: 'desc' },
      take: 300,
      select: { id: true, number: true, status: true, hasDelivery: true, hasInstallation: true, customer: { select: { name: true } }, deliveryAddress: true },
    });
    return rows;
  });

  app.get('/sales-orders/:id', { preHandler: guardAny(['vendas', 'entregas', 'instalacoes', 'financeiro']) }, async (req) => {
    const { id } = req.params as { id: string };
    const o = await req.ctx.db.salesOrder.findFirst({
      where: { id, deletedAt: null },
      include: {
        customer: { include: { addresses: true } },
        deliveryAddress: true,
        items: { include: { product: { select: { id: true, sku: true, name: true, isCustom: true, photoUrl: true, category: true } } } },
        productionOrders: { select: { id: true, number: true, status: true, quantity: true, product: { select: { name: true } }, dueDate: true } },
        deliveries: { select: { id: true, number: true, status: true, scheduledAt: true, deliveredAt: true, receivedBy: true } },
        installations: { select: { id: true, number: true, status: true, scheduledAt: true, completedAt: true } },
        titles: { where: { deletedAt: null }, orderBy: { installment: 'asc' }, select: { id: true, installment: true, installmentsTotal: true, dueDate: true, amount: true, paidAmount: true, status: true } },
      },
    });
    if (!o) throw notFound('Pedido');
    return o;
  });

  app.post('/sales-orders', { preHandler: guard('vendas', 'write') }, async (req) => createOrder(req.ctx.db, req.ctx, salesOrderSchema.parse(req.body)));
  app.put('/sales-orders/:id', { preHandler: guard('vendas', 'write') }, async (req) => updateOrder(req.ctx.db, req.ctx, (req.params as { id: string }).id, salesOrderSchema.parse(req.body)));
  app.post('/sales-orders/:id/approve', { preHandler: guard('vendas', 'write') }, async (req) => {
    const b = orderApproveSchema.parse(req.body ?? {});
    return approveOrder(req.ctx.db, { ...req.ctx, vertical: req.ctx.tenant.vertical, production: tenantModules(req.ctx.tenant).producao }, (req.params as { id: string }).id, { deliveryDate: b.deliveryDate || null, installationDate: b.installationDate || null });
  });
  app.post('/sales-orders/:id/cancel', { preHandler: guard('vendas', 'write') }, async (req) => cancelOrder(req.ctx.db, req.ctx, (req.params as { id: string }).id));
  /** Retirada no balcão (pedido sem entrega): baixa as reservas e conclui. */
  app.post('/sales-orders/:id/pickup', { preHandler: guard('vendas', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    return req.ctx.db.$transaction(async (tx) => ({ status: await markOrderDelivered(tx, req.ctx, id, { refType: 'ORDER', refId: id }) }));
  });
  app.post('/sales-orders/:id/complete', { preHandler: guard('vendas', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const o = await req.ctx.db.salesOrder.findFirst({ where: { id } });
    if (!o) throw notFound('Pedido');
    if (o.status !== 'ENTREGUE') throw businessRule('Só pedidos entregues podem ser concluídos manualmente.');
    await req.ctx.db.salesOrder.update({ where: { id }, data: { status: 'CONCLUIDO', completedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'status', 'SalesOrder', id, `Concluiu o pedido nº ${o.number}`);
    return { ok: true };
  });
  app.delete('/sales-orders/:id', { preHandler: guard('vendas', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const o = await req.ctx.db.salesOrder.findFirst({ where: { id, deletedAt: null } });
    if (!o) throw notFound('Pedido');
    if (!['ORCAMENTO', 'CANCELADO'].includes(o.status)) throw businessRule('Só orçamentos ou pedidos cancelados podem ser excluídos.');
    await req.ctx.db.salesOrder.update({ where: { id }, data: { deletedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'delete', 'SalesOrder', id, `Excluiu o ${o.status === 'ORCAMENTO' ? 'orçamento' : 'pedido'} nº ${o.number}`);
    return { ok: true };
  });
}
