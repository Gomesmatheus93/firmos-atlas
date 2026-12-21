import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { daysFromToday, seedCatalog, setupTenant, startApp, stockUp, type Api } from './helpers';

let app: FastifyInstance;
let api: Api;
let cat: Awaited<ReturnType<typeof seedCatalog>>;
let customerId: string;
let addressId: string;

beforeAll(async () => {
  app = await startApp();
  api = (await setupTenant(app, 'vendas-financeiro')).admin;
  cat = await seedCatalog(api, { price: 1000 });
  await stockUp(api, cat, 1, 60);
  const c = await api.post('/customers', { type: 'PF', name: 'Cliente Teste', addresses: [{ label: 'Obra', street: 'Rua A', number: '10', city: 'Sinop', state: 'MT', isDefault: true }] });
  customerId = c.body.id;
  addressId = (await prisma.customerAddress.findFirstOrThrow({ where: { customerId } })).id;
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const newOrder = (qty: number, extra: Record<string, unknown> = {}) =>
  api.post('/sales-orders', {
    customerId,
    issueDate: daysFromToday(0),
    items: [{ productId: cat.product.id, quantity: qty, unitPrice: 1000 }],
    installments: 3,
    firstDueDays: 30,
    intervalDays: 30,
    ...extra,
  });

describe('Aprovação de pedido', () => {
  it('reserva estoque, cria OP do que falta, gera parcelas que somam o total e agenda os serviços', async () => {
    // 2 unidades prontas em estoque
    const op0 = await api.post('/production-orders', { productId: cat.product.id, quantity: 2 });
    await api.post(`/production-orders/${op0.body.id}/move`, { status: 'EM_PRODUCAO' });
    await api.post(`/production-orders/${op0.body.id}/move`, { status: 'CONCLUIDA' });

    const o = await newOrder(5, { discountType: 'VALOR', discountValue: 200, freight: 150, hasDelivery: true, deliveryAddressId: addressId, hasInstallation: true, installationValue: 350 });
    expect(o.status).toBe(200);
    const total = 5 * 1000 - 200 + 150 + 350;
    expect(Number(o.body.total)).toBeCloseTo(total, 2);
    expect(o.body.status).toBe('ORCAMENTO');
    // orçamento não mexe em estoque nem no financeiro
    expect(await prisma.financialTitle.count({ where: { salesOrderId: o.body.id } })).toBe(0);

    const ap = await api.post(`/sales-orders/${o.body.id}/approve`, { deliveryDate: daysFromToday(10), installationDate: daysFromToday(12) });
    expect(ap.status).toBe(200);

    const fg = await prisma.finishedGoodStock.findFirstOrThrow({ where: { productId: cat.product.id } });
    expect(fg.reserved).toBe(2);
    const ops = await prisma.productionOrder.findMany({ where: { salesOrderId: o.body.id } });
    expect(ops.reduce((s, x) => s + x.quantity, 0)).toBe(3);

    const titles = await prisma.financialTitle.findMany({ where: { salesOrderId: o.body.id }, orderBy: { installment: 'asc' } });
    expect(titles).toHaveLength(3);
    expect(titles.every((t) => t.kind === 'RECEBER')).toBe(true);
    expect(titles.reduce((s, t) => s + t.amount.toNumber(), 0)).toBeCloseTo(total, 2);

    expect(await prisma.delivery.count({ where: { salesOrderId: o.body.id } })).toBe(1);
    expect(await prisma.installation.count({ where: { salesOrderId: o.body.id } })).toBe(1);

    // aprovar de novo é bloqueado
    expect((await api.post(`/sales-orders/${o.body.id}/approve`, {})).status).toBe(422);
  });

  it('cancelamento libera a reserva, cancela OPs não iniciadas, parcelas e serviços', async () => {
    const o = await newOrder(4, { hasDelivery: true, deliveryAddressId: addressId });
    await api.post(`/sales-orders/${o.body.id}/approve`, {});
    const reservedBefore = (await prisma.finishedGoodStock.findFirstOrThrow({ where: { productId: cat.product.id } })).reserved;

    const c = await api.post(`/sales-orders/${o.body.id}/cancel`, {});
    expect(c.status).toBe(200);
    const order = await prisma.salesOrder.findUniqueOrThrow({ where: { id: o.body.id }, include: { items: true, titles: true, productionOrders: true, deliveries: true } });
    expect(order.status).toBe('CANCELADO');
    expect(order.items.every((i) => i.reservedQty === 0)).toBe(true);
    expect(order.titles.every((t) => t.status === 'CANCELADO')).toBe(true);
    expect(order.productionOrders.every((p) => p.status === 'CANCELADA')).toBe(true);
    expect(order.deliveries.every((d) => d.status === 'CANCELADA')).toBe(true);
    const reservedAfter = (await prisma.finishedGoodStock.findFirstOrThrow({ where: { productId: cat.product.id } })).reserved;
    expect(reservedAfter).toBeLessThanOrEqual(reservedBefore);
  });
});

describe('Baixa de títulos', () => {
  let accountId: string;
  beforeAll(async () => {
    accountId = (await prisma.financialAccount.findFirstOrThrow({ where: { type: 'BANCO', tenantId: (await prisma.tenant.findUniqueOrThrow({ where: { slug: 'vendas-financeiro' } })).id } })).id;
  });
  const newTitle = async (amount: number) => {
    const r = await api.post('/titles', { kind: 'RECEBER', description: 'Título de teste', customerId, dueDate: daysFromToday(-10), amount });
    expect(r.status).toBe(200);
    const id = Array.isArray(r.body) ? r.body[0].id : (r.body.ids?.[0] ?? r.body.id);
    return id as string;
  };

  it('baixa parcial, depois total com juros, multa e desconto; estorno reabre', async () => {
    const id = await newTitle(1000);

    const p1 = await api.post(`/titles/${id}/pay`, { date: daysFromToday(0), accountId, amount: 400 });
    expect(p1.status).toBe(200);
    let t = await prisma.financialTitle.findUniqueOrThrow({ where: { id }, include: { payments: true } });
    expect(t.status).toBe('PARCIAL');
    expect(t.paidAmount.toNumber()).toBe(400);

    // quita o restante (600): 20 de multa, 15 de juros, 50 de desconto → total pago 585
    const p2 = await api.post(`/titles/${id}/pay`, { date: daysFromToday(0), accountId, amount: 600, fine: 20, interest: 15, discount: 50 });
    expect(p2.status).toBe(200);
    t = await prisma.financialTitle.findUniqueOrThrow({ where: { id }, include: { payments: true } });
    expect(t.status).toBe('PAGO');
    expect(t.paidAmount.toNumber()).toBe(1000);
    const last = t.payments.find((p) => p.amount.toNumber() === 600)!;
    expect(last.total.toNumber()).toBeCloseTo(600 + 20 + 15 - 50, 2);

    const rev = await api.del(`/payments/${last.id}`);
    expect(rev.status).toBe(200);
    t = await prisma.financialTitle.findUniqueOrThrow({ where: { id }, include: { payments: true } });
    expect(t.status).toBe('PARCIAL');
    expect(t.paidAmount.toNumber()).toBe(400);
  });

  it('rejeita baixa acima do saldo e desconto maior que o valor', async () => {
    const id = await newTitle(300);
    const over = await api.post(`/titles/${id}/pay`, { date: daysFromToday(0), accountId, amount: 301 });
    expect(over.status).toBe(422);
    const disc = await api.post(`/titles/${id}/pay`, { date: daysFromToday(0), accountId, amount: 100, discount: 150 });
    expect(disc.status).toBe(422);
    const t = await prisma.financialTitle.findUniqueOrThrow({ where: { id } });
    expect(t.paidAmount.toNumber()).toBe(0);
  });
});
