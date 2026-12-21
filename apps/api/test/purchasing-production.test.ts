import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { daysFromToday, seedCatalog, setupTenant, startApp, stockUp, type Api } from './helpers';

let app: FastifyInstance;
let api: Api;
let cat: Awaited<ReturnType<typeof seedCatalog>>;

beforeAll(async () => {
  app = await startApp();
  api = (await setupTenant(app, 'compras-producao')).admin;
  cat = await seedCatalog(api);
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

const woodBalance = async () => (await prisma.rawMaterialStock.findMany({ where: { materialId: cat.wood.id } })).reduce((s, r) => s + r.quantity.toNumber(), 0);

describe('Recebimento de compra', () => {
  it('lança estoque, calcula custo médio ponderado (com frete rateado) e gera contas a pagar', async () => {
    const p = await api.post('/purchases', {
      supplierId: cat.supplier.id,
      date: daysFromToday(-2),
      firstDueDate: daysFromToday(28),
      installments: 2,
      intervalDays: 30,
      freight: 100,
      items: [{ materialId: cat.wood.id, form: 'TABUA', thicknessCm: 2.5, widthCm: 30, lengthM: 3, quantity: 40, volume: 0.9, unitPrice: 2000 }],
    });
    expect(p.status).toBe(200);
    expect(Number(p.body.total)).toBeCloseTo(1900, 2); // 0,9 m³ × 2000 + 100 de frete

    // antes do recebimento nada entra no estoque nem no financeiro
    expect(await woodBalance()).toBe(0);
    expect(await prisma.financialTitle.count({ where: { purchaseId: p.body.id } })).toBe(0);

    const r = await api.post(`/purchases/${p.body.id}/receive`, {});
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('RECEBIDO');
    expect(await woodBalance()).toBeCloseTo(0.9, 3);

    const line = await prisma.rawMaterialStock.findFirstOrThrow({ where: { materialId: cat.wood.id } });
    expect(line.avgCost.toNumber()).toBeCloseTo(1900 / 0.9, 2); // frete rateado no custo

    const titles = await prisma.financialTitle.findMany({ where: { purchaseId: p.body.id }, orderBy: { installment: 'asc' } });
    expect(titles).toHaveLength(2);
    expect(titles.every((t) => t.kind === 'PAGAR')).toBe(true);
    expect(titles.reduce((s, t) => s + t.amount.toNumber(), 0)).toBeCloseTo(1900, 2);

    // segunda entrada com outro preço → média ponderada
    const p2 = await api.post('/purchases', {
      supplierId: cat.supplier.id,
      date: daysFromToday(-1),
      firstDueDate: daysFromToday(29),
      items: [{ materialId: cat.wood.id, form: 'TABUA', thicknessCm: 2.5, widthCm: 30, lengthM: 3, quantity: 13, volume: 0.3, unitPrice: 3000 }],
    });
    await api.post(`/purchases/${p2.body.id}/receive`, {});
    const after = await prisma.rawMaterialStock.findFirstOrThrow({ where: { materialId: cat.wood.id } });
    expect(after.quantity.toNumber()).toBeCloseTo(1.2, 3);
    expect(after.avgCost.toNumber()).toBeCloseTo((1900 + 900) / 1.2, 2);
  });

  it('não permite receber a mesma compra duas vezes', async () => {
    const p = await api.post('/purchases', { supplierId: cat.supplier.id, date: daysFromToday(0), firstDueDate: daysFromToday(30), items: [{ materialId: cat.hinge.id, quantity: 10, volume: 10, unitPrice: 10 }] });
    expect((await api.post(`/purchases/${p.body.id}/receive`, {})).status).toBe(200);
    const again = await api.post(`/purchases/${p.body.id}/receive`, {});
    expect(again.status).toBe(422);
    expect(again.body.error.code).toBe('REGRA_DE_NEGOCIO');
  });
});

describe('Ordem de produção', () => {
  it('bloqueia o início quando falta matéria-prima', async () => {
    const op = await api.post('/production-orders', { productId: cat.product.id, quantity: 100 }); // precisa de 5 m³ e 300 dobradiças
    expect(op.status).toBe(200);
    const move = await api.post(`/production-orders/${op.body.id}/move`, { status: 'EM_PRODUCAO' });
    expect(move.status).toBe(422);
    expect(move.body.error.details.shortages.length).toBeGreaterThan(0);
    const still = await prisma.productionOrder.findUniqueOrThrow({ where: { id: op.body.id } });
    expect(still.status).toBe('AGUARDANDO'); // transação desfeita
  });

  it('ao iniciar baixa a ficha técnica e ao concluir gera estoque de acabados', async () => {
    await stockUp(api, cat, 1, 60);
    const woodBefore = await woodBalance();
    const op = await api.post('/production-orders', { productId: cat.product.id, quantity: 4 });

    const start = await api.post(`/production-orders/${op.body.id}/move`, { status: 'EM_PRODUCAO' });
    expect(start.status).toBe(200);
    expect(await woodBalance()).toBeCloseTo(woodBefore - 0.2, 3); // 4 × 0,05 m³
    const started = await prisma.productionOrder.findUniqueOrThrow({ where: { id: op.body.id } });
    expect(started.materialCost.toNumber()).toBeGreaterThan(0);
    expect(started.startedAt).not.toBeNull();

    const fgBefore = (await prisma.finishedGoodStock.findFirst({ where: { productId: cat.product.id } }))?.quantity ?? 0;
    const done = await api.post(`/production-orders/${op.body.id}/move`, { status: 'CONCLUIDA' });
    expect(done.status).toBe(200);
    const fg = await prisma.finishedGoodStock.findFirstOrThrow({ where: { productId: cat.product.id } });
    expect(fg.quantity).toBe(fgBefore + 4);

    // OP concluída não volta atrás
    const back = await api.post(`/production-orders/${op.body.id}/move`, { status: 'ACABAMENTO' });
    expect(back.status).toBe(422);
  });
});
