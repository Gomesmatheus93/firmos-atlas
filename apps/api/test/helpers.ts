/* eslint-disable @typescript-eslint/no-explicit-any -- respostas JSON dinâmicas no cliente HTTP de teste */
import type { FastifyInstance } from 'fastify';
import type { Role } from '@atlas/shared';
import { prisma } from '../src/db';
import { buildApp } from '../src/app';
import { createTenant } from '../src/services/tenant-bootstrap';

/** Trava de segurança: os testes apagam dados, então só rodam num banco cujo nome termina em `_test`. */
export function assertTestDatabase() {
  const url = process.env.DATABASE_URL ?? '';
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) throw new Error(`Recusando rodar os testes no banco "${name}": o nome precisa terminar em _test.`);
}

/** Esvazia todas as tabelas do banco de teste (mantém o histórico de migrações). */
export async function resetDatabase() {
  assertTestDatabase();
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
}

export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const daysFromToday = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};

export interface Api {
  get: <T = any>(url: string) => Promise<{ status: number; body: T }>;
  post: <T = any>(url: string, payload?: unknown) => Promise<{ status: number; body: T }>;
  put: <T = any>(url: string, payload?: unknown) => Promise<{ status: number; body: T }>;
  del: <T = any>(url: string) => Promise<{ status: number; body: T }>;
}

function client(app: FastifyInstance, token: string): Api {
  const call = async (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) => {
    const res = await app.inject({ method, url: `/api${url}`, headers: { authorization: `Bearer ${token}` }, ...(payload !== undefined ? { payload: payload as object } : {}) });
    return { status: res.statusCode, body: res.body ? res.json() : null };
  };
  return {
    get: (u) => call('GET', u),
    post: (u, p) => call('POST', u, p ?? {}),
    put: (u, p) => call('PUT', u, p ?? {}),
    del: (u) => call('DELETE', u),
  };
}

export async function login(app: FastifyInstance, tenantSlug: string, email: string, password = 'senha-teste-123') {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password, tenantSlug } });
  if (res.statusCode !== 200) throw new Error(`Login falhou (${res.statusCode}): ${res.body}`);
  return client(app, res.json().accessToken as string);
}

/** Cria uma empresa de teste com um usuário por perfil e devolve clientes HTTP autenticados. */
export async function setupTenant(app: FastifyInstance, slug: string) {
  const roles: Role[] = ['GERENTE', 'VENDEDOR', 'PRODUCAO', 'FINANCEIRO'];
  const tenant = await createTenant({
    slug,
    companyName: `Empresa ${slug}`,
    admin: { name: 'Admin Teste', email: `admin@${slug}.test`, password: 'senha-teste-123' },
    extraUsers: roles.map((role) => ({ name: `${role} Teste`, email: `${role.toLowerCase()}@${slug}.test`, password: 'senha-teste-123', role })),
  });
  // login sob demanda: a rota de login tem limite de 10 tentativas por minuto
  const as = (role: 'ADMIN' | Role) => login(app, slug, `${role.toLowerCase()}@${slug}.test`);
  return { tenant, admin: await as('ADMIN'), as };
}

export async function startApp() {
  assertTestDatabase();
  await resetDatabase();
  return buildApp({ logger: false });
}

/** Cadastro mínimo: fornecedor, madeira, insumo e um produto com ficha técnica. */
export async function seedCatalog(api: Api, opts: { price?: number } = {}) {
  const supplier = (await api.post('/suppliers', { name: 'Madeireira Teste Ltda' })).body;
  const wood = (await api.post('/materials', { name: 'Cedro', kind: 'MADEIRA', unit: 'm3' })).body;
  const hinge = (await api.post('/materials', { name: 'Dobradiça', kind: 'INSUMO', unit: 'un' })).body;
  const product = (
    await api.post('/products', {
      sku: 'PT-TESTE-80',
      name: 'Porta de teste 80 cm',
      category: 'Porta',
      salePrice: opts.price ?? 1000,
      laborCost: 100,
      bom: [
        { materialId: wood.id, quantity: 0.05 },
        { materialId: hinge.id, quantity: 3 },
      ],
    })
  ).body;
  return { supplier, wood, hinge, product };
}

/** Compra (e recebe) madeira e dobradiças suficientes para produzir. */
export async function stockUp(api: Api, c: Awaited<ReturnType<typeof seedCatalog>>, woodM3 = 1, hinges = 60) {
  const p = (
    await api.post('/purchases', {
      supplierId: c.supplier.id,
      date: daysFromToday(-1),
      firstDueDate: daysFromToday(29),
      installments: 1,
      items: [
        { materialId: c.wood.id, form: 'TABUA', thicknessCm: 2.5, widthCm: 30, lengthM: 3, quantity: Math.round(woodM3 / 0.0225), volume: woodM3, unitPrice: 2000 },
        { materialId: c.hinge.id, quantity: hinges, volume: hinges, unitPrice: 10 },
      ],
    })
  ).body;
  await api.post(`/purchases/${p.id}/receive`, {});
  return p;
}
