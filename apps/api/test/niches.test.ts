import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { daysFromToday, startApp, type Api } from './helpers';

let app: FastifyInstance;

beforeAll(async () => {
  app = await startApp();
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

async function signup(vertical: string, companyName: string, email: string) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: { vertical, companyName, name: 'Dono Teste', email, password: 'senha-forte-123' } });
  expect(res.statusCode).toBe(200);
  const body = res.json();
  const token = body.accessToken as string;
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => {
    const r = await app.inject({ method, url: `/api${url}`, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: r.statusCode, body: r.body ? r.json() : null };
  };
  const api: Api = { get: (u) => call('GET', u), post: (u, p) => call('POST', u, p ?? {}), put: (u, p) => call('PUT', u, p ?? {}), del: (u) => call('DELETE', u) };
  return { api, tenant: body.tenant };
}

describe('Cadastro self-service por nicho', () => {
  it('lista os nichos e cria a empresa já configurada (módulos, vocabulário, slug único)', async () => {
    const list = (await app.inject({ method: 'GET', url: '/api/public/verticals' })).json();
    expect(list.verticals.map((v: { id: string }) => v.id)).toEqual(expect.arrayContaining(['serraria', 'marcenaria', 'comercio', 'servicos', 'alimentos']));

    const a = await signup('comercio', 'Loja do Zé Ltda', 'ze@loja.test');
    expect(a.tenant.slug).toBe('loja-do-ze-ltda');
    expect(a.tenant.vertical.id).toBe('comercio');
    expect(a.tenant.modules.producao).toBe(false);
    expect(a.tenant.modules.estoque_mp).toBe(false);
    expect(a.tenant.primaryColor).toBe('#2563eb'); // azul Firmus padrão

    const b = await signup('alimentos', 'Loja do Zé Ltda', 'outro@loja.test');
    expect(b.tenant.slug).toBe('loja-do-ze-ltda-2');
    expect(b.tenant.vertical.labels.modules.estoque_mp).toBe('Estoque de ingredientes');
    expect(await prisma.material.count({ where: { tenantId: b.tenant.id } })).toBeGreaterThan(0); // ingredientes sugeridos

    // módulo desligado pelo nicho é bloqueado na API
    expect((await a.api.get('/production-orders')).status).toBe(403);
  });

  it('login só com e-mail e senha; com acesso a várias empresas, pede a escolha', async () => {
    await signup('servicos', 'Duas Empresas A', 'dono@duas.test');
    await signup('comercio', 'Duas Empresas B', 'dono@duas.test');
    const login = (payload: object) => app.inject({ method: 'POST', url: '/api/auth/login', payload });
    const many = await login({ email: 'dono@duas.test', password: 'senha-forte-123' });
    expect(many.statusCode).toBe(409);
    expect(many.json().error.code).toBe('ESCOLHER_EMPRESA');
    expect(many.json().error.details.tenants).toHaveLength(2);
    const one = await login({ email: 'dono@duas.test', password: 'senha-forte-123', tenantSlug: 'duas-empresas-b' });
    expect(one.statusCode).toBe(200);
    expect(one.json().tenant.slug).toBe('duas-empresas-b');
    expect((await login({ email: 'dono@duas.test', password: 'errada' })).statusCode).toBe(401);
  });
});

describe('Comércio: revenda sem produção', () => {
  it('pedido aguarda estoque e é reservado automaticamente quando a mercadoria chega', async () => {
    const { api } = await signup('comercio', 'Comércio Fluxo', 'fluxo@comercio.test');
    const supplier = (await api.post('/suppliers', { name: 'Distribuidora' })).body;
    const product = (await api.post('/products', { sku: 'MART-01', name: 'Martelo', category: 'Ferramentas', salePrice: 50 })).body;
    const customer = (await api.post('/customers', { type: 'PF', name: 'Cliente Loja' })).body;

    const order = (await api.post('/sales-orders', { customerId: customer.id, issueDate: daysFromToday(0), items: [{ productId: product.id, quantity: 3, unitPrice: 50 }] })).body;
    const ap = await api.post(`/sales-orders/${order.id}/approve`, {});
    expect(ap.status).toBe(200);
    expect(ap.body.opsCreated).toBe(0); // sem produção
    expect((await prisma.salesOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('APROVADO');

    // compra de mercadoria: 5 a R$ 20 + R$ 10 de frete → custo 22/un
    const p = await api.post('/purchases', { supplierId: supplier.id, date: daysFromToday(0), firstDueDate: daysFromToday(30), freight: 10, items: [{ productId: product.id, quantity: 5, volume: 5, unitPrice: 20 }] });
    expect(p.status).toBe(200);
    expect((await api.post(`/purchases/${p.body.id}/receive`, {})).status).toBe(200);

    const stock = await prisma.finishedGoodStock.findFirstOrThrow({ where: { productId: product.id } });
    expect(stock.quantity).toBe(5);
    expect(stock.reserved).toBe(3); // reservado para o pedido que esperava
    expect(stock.avgCost.toNumber()).toBeCloseTo(22, 2);
    expect((await prisma.salesOrder.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PRONTO');

    // custo da venda seguinte usa o custo médio de compra
    const o2 = (await api.post('/sales-orders', { customerId: customer.id, issueDate: daysFromToday(0), items: [{ productId: product.id, quantity: 1, unitPrice: 50 }] })).body;
    const item = await prisma.salesOrderItem.findFirstOrThrow({ where: { orderId: o2.id } });
    expect(item.unitCost.toNumber()).toBeCloseTo(22, 2);
  });

  it('item de compra precisa ser material OU mercadoria, em unidades inteiras', async () => {
    const { api } = await signup('comercio', 'Comércio Validação', 'valida@comercio.test');
    const supplier = (await api.post('/suppliers', { name: 'Fornecedor' })).body;
    const product = (await api.post('/products', { sku: 'X-1', name: 'Produto X', category: 'Geral', salePrice: 10 })).body;
    const none = await api.post('/purchases', { supplierId: supplier.id, date: daysFromToday(0), firstDueDate: daysFromToday(30), items: [{ quantity: 1, volume: 1, unitPrice: 1 }] });
    expect(none.status).toBe(400);
    const frac = await api.post('/purchases', { supplierId: supplier.id, date: daysFromToday(0), firstDueDate: daysFromToday(30), items: [{ productId: product.id, quantity: 1.5, volume: 1.5, unitPrice: 1 }] });
    expect(frac.status).toBe(422);
  });
});

describe('Serviços: sem estoque nem produção', () => {
  it('pedido só de serviço fica pronto na aprovação e abre a ordem de serviço', async () => {
    const { api } = await signup('servicos', 'Assistência Técnica', 'os@servicos.test');
    const service = (await api.post('/products', { sku: 'SRV-01', name: 'Manutenção preventiva', category: 'Serviço', salePrice: 300, isService: true })).body;
    const customer = (await api.post('/customers', { type: 'PF', name: 'Cliente Serviço', addresses: [{ label: 'Casa', street: 'Rua B', city: 'Cuiabá', isDefault: true }] })).body;
    const addressId = (await prisma.customerAddress.findFirstOrThrow({ where: { customerId: customer.id } })).id;
    const order = (await api.post('/sales-orders', { customerId: customer.id, issueDate: daysFromToday(0), hasInstallation: true, deliveryAddressId: addressId, items: [{ productId: service.id, quantity: 1, unitPrice: 300 }] })).body;
    const ap = await api.post(`/sales-orders/${order.id}/approve`, { installationDate: daysFromToday(2) });
    expect(ap.status).toBe(200);
    expect(ap.body.status).toBe('PRONTO');
    expect(ap.body.opsCreated).toBe(0);
    const os = await prisma.installation.findFirstOrThrow({ where: { salesOrderId: order.id } });
    expect(os.status).toBe('AGENDADA');
    expect((os.checklist as { label: string }[])[0]!.label).toBe('Diagnóstico do problema'); // checklist do nicho
    expect(await prisma.finishedGoodStock.count({ where: { productId: service.id, reserved: { gt: 0 } } })).toBe(0);
    // serviço não vira OP nem entra em compra
    expect((await api.post('/production-orders', { productId: service.id, quantity: 1 })).status).toBe(403); // módulo produção desligado
  });
});
