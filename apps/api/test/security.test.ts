import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { seedCatalog, setupTenant, startApp, type Api } from './helpers';

let app: FastifyInstance;
let a: Awaited<ReturnType<typeof setupTenant>>;
let b: Api;
let catA: Awaited<ReturnType<typeof seedCatalog>>;

beforeAll(async () => {
  app = await startApp();
  a = await setupTenant(app, 'empresa-a');
  b = (await setupTenant(app, 'empresa-b')).admin;
  catA = await seedCatalog(a.admin);
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('Isolamento entre empresas', () => {
  it('uma empresa não lista, não lê e não altera dados de outra', async () => {
    const list = await b.get('/products');
    expect(list.status).toBe(200);
    expect(list.body.data ?? list.body.items ?? list.body).toHaveLength(0);

    expect((await b.get(`/products/${catA.product.id}`)).status).toBe(404);
    expect((await b.put(`/suppliers/${catA.supplier.id}`, { name: 'Invadido' })).status).toBe(404);
    expect((await b.del(`/products/${catA.product.id}`)).status).toBe(404);

    const still = await prisma.supplier.findUniqueOrThrow({ where: { id: catA.supplier.id } });
    expect(still.name).toBe('Madeireira Teste Ltda');
    const prod = await prisma.product.findUniqueOrThrow({ where: { id: catA.product.id } });
    expect(prod.deletedAt).toBeNull();
  });

  it('não permite usar cadastro de outra empresa dentro de um documento', async () => {
    const supplierB = (await b.post('/suppliers', { name: 'Fornecedor B' })).body;
    const r = await b.post('/purchases', {
      supplierId: supplierB.id,
      date: '2026-01-10',
      firstDueDate: '2026-02-10',
      items: [{ materialId: catA.wood.id, quantity: 1, volume: 1, unitPrice: 10 }],
    });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.purchase.count({ where: { supplierId: supplierB.id } })).toBe(0);
  });
});

describe('Permissões por perfil', () => {
  it('vendedor não acessa financeiro nem compras', async () => {
    const vendedor = await a.as('VENDEDOR');
    expect((await vendedor.get('/titles')).status).toBe(403);
    expect((await vendedor.post('/purchases', {})).status).toBe(403);
    expect((await vendedor.get('/sales-orders')).status).toBe(200);
  });

  it('produção não vende e financeiro não mexe na produção', async () => {
    const producao = await a.as('PRODUCAO');
    const financeiro = await a.as('FINANCEIRO');
    expect((await producao.post('/sales-orders', {})).status).toBe(403);
    expect((await producao.get('/production-orders')).status).toBe(200);
    expect((await financeiro.post('/production-orders', { productId: catA.product.id, quantity: 1 })).status).toBe(403);
    expect((await financeiro.get('/titles')).status).toBe(200);
  });

  it('sem token a API responde 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/products' });
    expect(res.statusCode).toBe(401);
  });
});
