/**
 * Cria uma empresa de DEMONSTRAÇÃO do nicho Perfumaria, com perfumes, estoque, clientes,
 * vendas à vista e no fiado (algumas em atraso) — para apresentar o sistema.
 *
 * Não apaga nada: se a empresa de demonstração já existir, só avisa e sai.
 *
 * Uso:  pnpm --filter @atlas/api demo:perfumaria
 *       (opcional) --email demo@exemplo.com --senha "outra-senha" --empresa "Nome da loja"
 *
 * Os telefones dos clientes usam o DDD 00 (inexistente) de propósito: o botão "Cobrar"
 * aparece, mas não abre conversa com nenhuma pessoa real. Para mostrar a mensagem
 * chegando, troque o WhatsApp de um cliente pelo seu número.
 */
import { parseArgs } from 'node:util';
import { buildApp } from '../src/app';
import { prisma } from '../src/db';
import { createTenant } from '../src/services/tenant-bootstrap';

const { values } = parseArgs({
  options: {
    email: { type: 'string', default: 'perfumaria@demo.com' },
    senha: { type: 'string', default: 'perfume123' },
    empresa: { type: 'string', default: 'Essência Perfumaria' },
    slug: { type: 'string', default: 'essencia-perfumaria-demo' },
  },
});

const DAY = 864e5;
const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');
const ago = (n: number) => new Date(today.getTime() - n * DAY);
const iso = (d: Date) => d.toISOString().slice(0, 10);

const exists = await prisma.tenant.findUnique({ where: { slug: values.slug } });
if (exists) {
  console.log(`A empresa de demonstração "${exists.companyName}" já existe (slug ${values.slug}). Nada foi alterado.`);
  await prisma.$disconnect();
  process.exit(0);
}

const tenant = await createTenant({
  slug: values.slug,
  companyName: values.empresa,
  vertical: 'perfumaria',
  tagline: 'Perfumes e cosméticos',
  city: 'Cuiabá',
  state: 'MT',
  admin: { name: 'Demonstração', email: values.email, password: values.senha },
  withSuggestedMaterials: true,
});

const app = await buildApp({ logger: false });
const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: values.email, password: values.senha, tenantSlug: tenant.slug } });
if (res.statusCode !== 200) throw new Error(`Login falhou: ${res.body}`);
const token = res.json().accessToken as string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- respostas JSON dinâmicas
async function call<T = any>(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object): Promise<T> {
  const r = await app.inject({ method, url: `/api${url}`, headers: { authorization: `Bearer ${token}` }, ...(payload ? { payload } : {}) });
  if (r.statusCode >= 400) throw new Error(`${method} ${url} → ${r.statusCode}: ${r.body}`);
  return (r.body ? r.json() : null) as T;
}

// ── Fornecedores e perfumes ──
const distribuidora = await call('POST', '/suppliers', { name: 'Aroma Distribuidora de Cosméticos', phone: '00900000100' });
const importadora = await call('POST', '/suppliers', { name: 'Importadora Fragrâncias do Brasil', phone: '00900000101' });

const catalog = [
  { sku: 'FEM-001', name: 'Flor de Laranjeira 100 ml', category: 'Perfume feminino', salePrice: 189.9, cost: 95, qty: 12, min: 4 },
  { sku: 'FEM-002', name: 'Rosa Imperial 75 ml', category: 'Perfume feminino', salePrice: 229.9, cost: 118, qty: 8, min: 3 },
  { sku: 'FEM-003', name: 'Baunilha Doce 50 ml', category: 'Perfume feminino', salePrice: 149.9, cost: 72, qty: 10, min: 3 },
  { sku: 'MAS-001', name: 'Madeira Nobre 100 ml', category: 'Perfume masculino', salePrice: 199.9, cost: 102, qty: 10, min: 4 },
  { sku: 'MAS-002', name: 'Oceano Azul 100 ml', category: 'Perfume masculino', salePrice: 179.9, cost: 88, qty: 9, min: 3 },
  { sku: 'UNI-001', name: 'Âmbar Oriental 100 ml', category: 'Perfume unissex', salePrice: 259.9, cost: 135, qty: 5, min: 6 }, // fica abaixo do mínimo: mostra o alerta
  { sku: 'BSP-001', name: 'Body splash Frutas Vermelhas 200 ml', category: 'Body splash', salePrice: 59.9, cost: 24, qty: 20, min: 6 },
  { sku: 'HID-001', name: 'Hidratante perfumado Baunilha 200 ml', category: 'Hidratante', salePrice: 49.9, cost: 19, qty: 15, min: 5 },
  { sku: 'KIT-001', name: 'Kit presente Rosa Imperial (perfume + hidratante)', category: 'Kit presente', salePrice: 269.9, cost: 140, qty: 4, min: 2 },
  { sku: 'DEC-001', name: 'Decant Âmbar Oriental 5 ml', category: 'Decant', salePrice: 29.9, cost: 9, qty: 25, min: 8 },
];
const products: Record<string, { id: string; salePrice: number }> = {};
for (const p of catalog) {
  const r = await call('POST', '/products', { sku: p.sku, name: p.name, category: p.category, salePrice: p.salePrice, description: 'Produto de demonstração' });
  products[p.sku] = { id: r.id, salePrice: p.salePrice };
}

// ── Contas (caixa e banco) ──
const accounts = await call<{ id: string; type: 'BANCO' | 'CAIXA' }[]>('GET', '/finance/accounts');
const caixa = accounts.find((a) => a.type === 'CAIXA') ?? accounts[0]!;
const banco = accounts.find((a) => a.type === 'BANCO') ?? accounts[0]!;
// saldo de abertura, para a demonstração não começar com caixa negativo
await prisma.financialAccount.update({ where: { id: caixa.id }, data: { initialBalance: 600 } });
if (banco.id !== caixa.id) await prisma.financialAccount.update({ where: { id: banco.id }, data: { initialBalance: 7500 } });

async function pay(titleId: string, date: Date, amount: number, method: string) {
  await call('POST', `/titles/${titleId}/pay`, { date: iso(date), accountId: method === 'Dinheiro' ? caixa.id : banco.id, amount, method });
}

// ── Entrada de estoque: duas reposições (uma paga, outra em aberto) ──
async function restock(supplierId: string, daysAgo: number, skus: string[], paid: boolean) {
  const items = catalog.filter((p) => skus.includes(p.sku)).map((p) => ({ productId: products[p.sku]!.id, quantity: p.qty, volume: p.qty, unitPrice: p.cost }));
  const date = ago(daysAgo);
  const pur = await call('POST', '/purchases', { supplierId, date: iso(date), firstDueDate: iso(new Date(date.getTime() + 30 * DAY)), installments: 1, paymentMethod: 'Boleto', items });
  await call('POST', `/purchases/${pur.id}/receive`, {});
  if (paid) {
    const t = await prisma.financialTitle.findFirstOrThrow({ where: { purchaseId: pur.id } });
    await pay(t.id, new Date(date.getTime() + 30 * DAY), t.amount.toNumber(), 'Boleto');
  }
}
await restock(distribuidora.id, 70, ['FEM-001', 'FEM-002', 'FEM-003', 'MAS-001', 'MAS-002', 'BSP-001', 'HID-001'], true);
await restock(importadora.id, 20, ['UNI-001', 'KIT-001', 'DEC-001'], false);

for (const p of catalog) await call('PUT', `/fg-stock/${products[p.sku]!.id}`, { minQuantity: p.min, location: 'Vitrine' });

// ── Saídas avulsas do estoque ──
await call('POST', '/fg-stock/adjust', { productId: products['BSP-001']!.id, type: 'AVARIA', quantity: 1, reason: 'Frasco quebrado na vitrine' });
await call('POST', '/fg-stock/adjust', { productId: products['DEC-001']!.id, type: 'AJUSTE', quantity: -3, reason: 'Amostras dadas de brinde' });

// ── Clientes ──
const people = [
  ['Ana Paula Souza', '00900000001'],
  ['Bruno Henrique Lima', '00900000002'],
  ['Carla Ribeiro', '00900000003'],
  ['Daniela Martins', '00900000004'],
  ['Eduardo Fonseca', '00900000005'],
  ['Fernanda Alves', '00900000006'],
  ['Gabriel Costa', '00900000007'],
  ['Helena Duarte', '00900000008'],
  ['Igor Nascimento', ''],
] as const;
const customers: string[] = [];
for (const [name, whats] of people) {
  const c = await call('POST', '/customers', { type: 'PF', name, whatsapp: whats || null, phone: whats || null, notes: 'Cliente de demonstração' });
  customers.push(c.id);
}

// ── Vendas: à vista e no fiado/crediário, com parcelas vencidas, vencendo e em dia ──
interface Sale {
  customer: number;
  daysAgo: number;
  items: [string, number][];
  method: string;
  installments?: number;
  firstDueDays?: number;
  /** parcelas já pagas (inteiras) e pagamento parcial na seguinte */
  paidInstallments?: number;
  partial?: number;
}
const sales: Sale[] = [
  { customer: 0, daysAgo: 75, items: [['FEM-002', 1], ['HID-001', 1]], method: 'Crediário (fiado)', installments: 3, firstDueDays: 30, paidInstallments: 1 },
  { customer: 1, daysAgo: 20, items: [['MAS-001', 1]], method: 'Pix' },
  { customer: 2, daysAgo: 40, items: [['FEM-001', 1], ['BSP-001', 2]], method: 'Crediário (fiado)', firstDueDays: 10 },
  { customer: 3, daysAgo: 25, items: [['UNI-001', 1]], method: 'Crediário (fiado)', installments: 2, firstDueDays: 30 },
  { customer: 4, daysAgo: 15, items: [['MAS-002', 1], ['DEC-001', 2]], method: 'Crediário (fiado)', firstDueDays: 15 },
  { customer: 5, daysAgo: 10, items: [['KIT-001', 1]], method: 'Crediário (fiado)', installments: 2, firstDueDays: 20 },
  { customer: 6, daysAgo: 0, items: [['BSP-001', 1], ['HID-001', 1]], method: 'Dinheiro' },
  { customer: 7, daysAgo: 60, items: [['FEM-003', 1], ['FEM-001', 1]], method: 'Crediário (fiado)', firstDueDays: 7, partial: 150 },
  { customer: 8, daysAgo: 5, items: [['DEC-001', 3]], method: 'Pix' },
  { customer: 1, daysAgo: 50, items: [['MAS-002', 1]], method: 'Cartão de crédito' },
  { customer: 0, daysAgo: 8, items: [['DEC-001', 2]], method: 'Pix' },
];

for (const s of sales) {
  const date = ago(s.daysAgo);
  const n = s.installments ?? 1;
  const firstDue = s.firstDueDays ?? 0;
  const order = await call('POST', '/sales-orders', {
    customerId: customers[s.customer],
    issueDate: iso(date),
    paymentMethod: s.method,
    installments: n,
    firstDueDays: firstDue,
    intervalDays: 30,
    items: s.items.map(([sku, quantity]) => ({ productId: products[sku]!.id, quantity, unitPrice: products[sku]!.salePrice })),
  });
  await call('POST', `/sales-orders/${order.id}/approve`, {});
  await call('POST', `/sales-orders/${order.id}/pickup`, {}); // cliente levou: baixa do estoque
  await prisma.salesOrder.update({ where: { id: order.id }, data: { approvedAt: date } });

  // a aprovação gera as parcelas a partir de hoje; a demonstração recua para a data da venda
  const titles = await prisma.financialTitle.findMany({ where: { salesOrderId: order.id }, orderBy: { installment: 'asc' } });
  for (const [i, t] of titles.entries()) {
    const due = new Date(date.getTime() + (firstDue + i * 30) * DAY);
    await prisma.financialTitle.update({ where: { id: t.id }, data: { issueDate: date, dueDate: due } });
  }
  const atSight = !s.installments && firstDue === 0;
  for (const [i, t] of titles.entries()) {
    const due = new Date(date.getTime() + (firstDue + i * 30) * DAY);
    if (atSight || i < (s.paidInstallments ?? 0)) await pay(t.id, atSight ? date : due, t.amount.toNumber(), atSight ? s.method : 'Pix');
    else if (s.partial && i === (s.paidInstallments ?? 0)) await pay(t.id, new Date(due.getTime() + 5 * DAY), s.partial, 'Pix');
  }
}

await app.close();
console.log(`✔ Demonstração criada: ${tenant.companyName}`);
console.log(`  Login: ${values.email}  /  senha: ${values.senha}`);
console.log(`  Endereço: /login?empresa=${tenant.slug}`);
await prisma.$disconnect();
