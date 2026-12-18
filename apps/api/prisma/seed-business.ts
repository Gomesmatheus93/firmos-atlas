/**
 * Dados de negócio do seed. Tudo é gerado chamando os MESMOS serviços da API
 * (recebimento de compra, produção, aprovação de pedido, baixas...), então
 * estoques, custos e financeiro ficam consistentes entre si.
 */
import { forTenant, prisma, type TenantDb } from '../src/db';
import { addDays, toDateOnly } from '../src/lib/http';
import { getVertical } from '../src/verticals';
import { createPurchase, receivePurchase } from '../src/services/purchases';
import { createProductionOrder, moveProductionOrder, requirementsFor } from '../src/services/production';

export type Who = { tenantId: string; userId: string; userName: string };

export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T,>(arr: T[]) => arr[Math.floor(next() * arr.length)]!,
    chance: (p: number) => next() < p,
  };
}
export type Rng = ReturnType<typeof rng>;

const iso = (d: Date) => d.toISOString().slice(0, 10);
export function monthsAgo(n: number, day = 10) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  d.setDate(Math.min(day, 28));
  return d;
}

const WOOD_PRICES: Record<string, number> = {
  Angelim: 2350, Cedro: 3900, Ipê: 5200, Maçaranduba: 3100, Garapeira: 2700, Pinus: 980, Eucalipto: 1150, Cumaru: 4300,
};
const INSUMOS = [
  { name: 'Dobradiça 3½" latão', unit: 'un', price: 14.9 },
  { name: 'Fechadura externa cromada', unit: 'un', price: 89.0 },
  { name: 'Verniz marítimo', unit: 'L', price: 62.0 },
  { name: 'Cola PVA para madeira', unit: 'kg', price: 24.5 },
  { name: 'Vidro liso 4 mm', unit: 'm2', price: 78.0 },
  { name: 'Parafuso 4,5×50', unit: 'un', price: 0.35 },
];
const SUPPLIERS = [
  { name: 'Madeireira Amazônia Norte Ltda', document: '11.444.777/0001-61', city: 'Sinop', state: 'MT', contactName: 'Edson Farias', phone: '66999123456' },
  { name: 'Serraria Rio Teles Pires', document: '45.723.174/0001-10', city: 'Sorriso', state: 'MT', contactName: 'Paulo Dantas', phone: '66998234567' },
  { name: 'Florestal Sul Reflorestamento', document: '27.865.757/0001-02', city: 'Lages', state: 'SC', contactName: 'Mariana Koch', phone: '49991345678' },
  { name: 'Ferragens Pioneira', document: '06.990.590/0001-23', city: 'Cuiabá', state: 'MT', contactName: 'Rita Lopes', phone: '65992456789' },
  { name: 'Tintas & Vernizes Centro-Oeste', document: '33.000.167/0001-01', city: 'Cuiabá', state: 'MT', contactName: 'Jair Moraes', phone: '65993567890' },
  { name: 'Madeiras Certificadas Xingu', document: '60.746.948/0001-12', city: 'Alta Floresta', state: 'MT', contactName: 'Daniel Rosa', phone: '66994678901' },
];

/** Nunca no futuro: limita a data a 1 hora atrás. */
const past = (d: Date) => (d.getTime() > Date.now() - 36e5 ? new Date(Date.now() - 36e5) : d);

export async function seedPurchasing(db: TenantDb, who: Who, r: Rng, scale: number) {
  const v = getVertical('serraria');
  for (const m of v.suggestedMaterials) {
    await db.material.create({ data: { tenantId: who.tenantId, name: m.name, kind: m.kind, unit: m.unit, scientificName: m.scientificName ?? null } });
  }
  for (const i of INSUMOS) await db.material.create({ data: { tenantId: who.tenantId, name: i.name, kind: 'INSUMO', unit: i.unit } });
  for (const s of SUPPLIERS) await db.supplier.create({ data: { tenantId: who.tenantId, ...s } });

  const materials = await db.material.findMany();
  const suppliers = await db.supplier.findMany();
  const woods = materials.filter((m) => m.kind === 'MADEIRA');
  const insumos = materials.filter((m) => m.kind === 'INSUMO');
  const woodSuppliers = suppliers.filter((s) => !/Ferragens|Tintas/.test(s.name));
  const insumoSuppliers = suppliers.filter((s) => /Ferragens|Tintas/.test(s.name));

  const n = Math.round(16 * scale) + 2;
  for (let k = 0; k < n; k++) {
    const ago = Math.max(0, Math.round(((n - 1 - k) / (n - 1)) * 11));
    const date = monthsAgo(ago, r.int(2, 25));
    const isInsumo = k % 4 === 3;
    const items = isInsumo
      ? insumos.slice(0, 4 + (k % 3)).map((m) => {
          const ref = INSUMOS.find((x) => x.name === m.name)!;
          const qty = m.unit === 'un' ? r.int(40, 400) : r.int(20, 80);
          return { materialId: m.id, form: null, quantity: qty, volume: qty, unitPrice: Math.round(ref.price * (0.95 + r.next() * 0.1) * 100) / 100 };
        })
      : Array.from({ length: r.int(1, 3) }, () => {
          const w = r.pick(woods);
          const form = r.pick(['TABUA', 'PRANCHA', 'VIGA', 'CAIBRO']);
          const dims = { TABUA: [2.5, 30, 3], PRANCHA: [5, 30, 4], VIGA: [6, 16, 5], CAIBRO: [5, 7, 4] }[form] as number[];
          const pieces = r.int(18, 60);
          const volume = Math.round((dims[0]! / 100) * (dims[1]! / 100) * dims[2]! * pieces * 1000) / 1000;
          const drift = 1 + (11 - ago) * 0.006; // leve alta de preço ao longo do ano
          return { materialId: w.id, form, thicknessCm: dims[0], widthCm: dims[1], lengthM: dims[2], quantity: pieces, volume, unitPrice: Math.round((WOOD_PRICES[w.name] ?? 2000) * drift * (0.95 + r.next() * 0.1)) };
        });
    const p = await createPurchase(db, who, {
      supplierId: r.pick(isInsumo ? insumoSuppliers : woodSuppliers).id,
      date: iso(date),
      invoiceNumber: String(r.int(10000, 99999)),
      freight: isInsumo ? r.int(0, 1) * 120 : r.int(4, 12) * 100,
      paymentMethod: r.pick(['Boleto', 'Pix', 'Transferência']),
      installments: r.pick([1, 2, 3]),
      firstDueDate: iso(addDays(toDateOnly(iso(date))!, 30)),
      intervalDays: 30,
      items,
    });
    // compras do último mês ficam parte em "Pedido" para demonstrar o fluxo
    if (k < n - 2) await receivePurchase(db, who, p.id, iso(date));
  }
  // estoques mínimos para alertas
  const stocks = await db.rawMaterialStock.findMany({ include: { material: true } });
  for (const s of stocks) {
    const min = s.material.kind === 'MADEIRA' ? 1.5 : s.material.unit === 'un' ? 60 : 10;
    await db.rawMaterialStock.update({ where: { id: s.id }, data: { minQuantity: min, location: s.material.kind === 'MADEIRA' ? r.pick(['Pátio A', 'Pátio B', 'Galpão 1']) : 'Almoxarifado' } });
  }
}

const EMPLOYEES = [
  { name: 'Sebastião Lima', role: 'MARCENEIRO' },
  { name: 'Joaquim Pereira', role: 'MARCENEIRO' },
  { name: 'Rafael Costa', role: 'OPERADOR' },
  { name: 'Lucas Prado', role: 'AJUDANTE' },
  { name: 'Cláudio Nunes', role: 'MOTORISTA' },
  { name: 'Wellington Souza', role: 'MOTORISTA' },
  { name: 'Fábio Martins', role: 'INSTALADOR' },
  { name: 'Diego Alves', role: 'INSTALADOR' },
];

type P = { sku: string; name: string; category: string; model: string; h: number; w: number; e: number; wood: string; finish: string; price: number; labor: number; custom?: boolean; bom: [string, number][]; min?: number };
const PRODUCTS: P[] = [
  { sku: 'PT-MAC-070', name: 'Porta maciça almofadada 70 cm', category: 'Porta', model: 'Colonial', h: 210, w: 70, e: 3.5, wood: 'Angelim', finish: 'Natural', price: 980, labor: 160, bom: [['Angelim', 0.052], ['Dobradiça 3½" latão', 3], ['Cola PVA para madeira', 0.15]], min: 3 },
  { sku: 'PT-MAC-080', name: 'Porta maciça almofadada 80 cm', category: 'Porta', model: 'Colonial', h: 210, w: 80, e: 3.5, wood: 'Angelim', finish: 'Natural', price: 1090, labor: 170, bom: [['Angelim', 0.059], ['Dobradiça 3½" latão', 3], ['Cola PVA para madeira', 0.15]], min: 4 },
  { sku: 'PT-MAC-090', name: 'Porta maciça almofadada 90 cm', category: 'Porta', model: 'Colonial', h: 210, w: 90, e: 3.5, wood: 'Angelim', finish: 'Natural', price: 1240, labor: 180, bom: [['Angelim', 0.066], ['Dobradiça 3½" latão', 3], ['Cola PVA para madeira', 0.2]], min: 2 },
  { sku: 'PT-CED-080', name: 'Porta de cedro envernizada 80 cm', category: 'Porta', model: 'Mexicana', h: 210, w: 80, e: 3.5, wood: 'Cedro', finish: 'Verniz', price: 1650, labor: 210, bom: [['Cedro', 0.058], ['Dobradiça 3½" latão', 3], ['Verniz marítimo', 0.8], ['Fechadura externa cromada', 1]], min: 2 },
  { sku: 'PT-LIS-080', name: 'Porta lisa de pinus 80 cm', category: 'Porta', model: 'Lisa', h: 210, w: 80, e: 3.5, wood: 'Pinus', finish: 'Natural', price: 420, labor: 70, bom: [['Pinus', 0.045], ['Cola PVA para madeira', 0.2]], min: 6 },
  { sku: 'PT-PIV-120', name: 'Porta pivotante de ipê 120 cm', category: 'Porta', model: 'Pivotante frisada', h: 240, w: 120, e: 4.5, wood: 'Ipê', finish: 'Verniz', price: 6900, labor: 650, bom: [['Ipê', 0.14], ['Verniz marítimo', 1.5], ['Parafuso 4,5×50', 40]] },
  { sku: 'PT-VEN-080', name: 'Porta veneziana 80 cm', category: 'Porta', model: 'Veneziana', h: 210, w: 80, e: 3.5, wood: 'Cedro', finish: 'Verniz', price: 1490, labor: 240, bom: [['Cedro', 0.05], ['Dobradiça 3½" latão', 3], ['Verniz marítimo', 0.7]], min: 2 },
  { sku: 'PT-BAL-160', name: 'Porta balcão 2 folhas com vidro', category: 'Porta', model: 'Balcão', h: 210, w: 160, e: 3.5, wood: 'Angelim', finish: 'Verniz', price: 2980, labor: 380, bom: [['Angelim', 0.085], ['Vidro liso 4 mm', 1.8], ['Dobradiça 3½" latão', 6], ['Verniz marítimo', 1]] },
  { sku: 'PT-SOB', name: 'Porta sob medida (cedro)', category: 'Porta', model: 'Sob medida', h: 210, w: 80, e: 3.5, wood: 'Cedro', finish: 'Verniz', price: 1900, labor: 260, custom: true, bom: [['Cedro', 0.06], ['Dobradiça 3½" latão', 3], ['Verniz marítimo', 0.8]] },
  { sku: 'JN-VEN-100', name: 'Janela veneziana 100 × 120', category: 'Janela', model: 'Veneziana 3 folhas', h: 120, w: 100, e: 3.5, wood: 'Angelim', finish: 'Natural', price: 1180, labor: 210, bom: [['Angelim', 0.038], ['Vidro liso 4 mm', 0.6], ['Dobradiça 3½" latão', 4]], min: 3 },
  { sku: 'JN-COR-150', name: 'Janela de correr 150 × 100', category: 'Janela', model: 'Correr 4 folhas', h: 100, w: 150, e: 3.5, wood: 'Angelim', finish: 'Verniz', price: 1420, labor: 230, bom: [['Angelim', 0.042], ['Vidro liso 4 mm', 1.2], ['Verniz marítimo', 0.5]], min: 3 },
  { sku: 'JN-BAS-060', name: 'Janela basculante 60 × 60', category: 'Janela', model: 'Basculante', h: 60, w: 60, e: 3, wood: 'Garapeira', finish: 'Natural', price: 360, labor: 70, bom: [['Garapeira', 0.012], ['Vidro liso 4 mm', 0.3]], min: 5 },
  { sku: 'JN-MAX-080', name: 'Janela maxim-ar 80 × 60', category: 'Janela', model: 'Maxim-ar', h: 60, w: 80, e: 3, wood: 'Garapeira', finish: 'Natural', price: 520, labor: 90, bom: [['Garapeira', 0.016], ['Vidro liso 4 mm', 0.45]], min: 4 },
  { sku: 'JN-SOB', name: 'Janela sob medida (angelim)', category: 'Janela', model: 'Sob medida', h: 120, w: 100, e: 3.5, wood: 'Angelim', finish: 'Verniz', price: 1350, labor: 240, custom: true, bom: [['Angelim', 0.04], ['Vidro liso 4 mm', 0.7], ['Verniz marítimo', 0.4]] },
  { sku: 'BT-14-080', name: 'Batente 14 cm para porta 80', category: 'Batente', model: 'Batente 14', h: 215, w: 86, e: 3, wood: 'Maçaranduba', finish: 'Natural', price: 260, labor: 40, bom: [['Maçaranduba', 0.022], ['Parafuso 4,5×50', 8]], min: 8 },
  { sku: 'BT-10-070', name: 'Batente 10 cm para porta 70', category: 'Batente', model: 'Batente 10', h: 215, w: 76, e: 3, wood: 'Eucalipto', finish: 'Natural', price: 150, labor: 30, bom: [['Eucalipto', 0.016], ['Parafuso 4,5×50', 8]], min: 8 },
  { sku: 'RD-07-CUM', name: 'Rodapé de cumaru 7 cm (barra 3 m)', category: 'Rodapé', model: 'Reto', h: 7, w: 300, e: 1.5, wood: 'Cumaru', finish: 'Natural', price: 95, labor: 8, bom: [['Cumaru', 0.0032]], min: 40 },
  { sku: 'RD-10-EUC', name: 'Rodapé de eucalipto 10 cm (barra 3 m)', category: 'Rodapé', model: 'Boleado', h: 10, w: 300, e: 1.5, wood: 'Eucalipto', finish: 'Natural', price: 38, labor: 5, bom: [['Eucalipto', 0.0045]], min: 40 },
  { sku: 'FR-PIN-10', name: 'Forro paulista de pinus (caixa 10 m²)', category: 'Forro', model: 'Macho e fêmea', h: 10, w: 300, e: 1, wood: 'Pinus', finish: 'Natural', price: 310, labor: 25, bom: [['Pinus', 0.11]], min: 10 },
  { sku: 'GU-ANG-5', name: 'Guarnição de angelim 5 cm (jogo)', category: 'Outros', model: 'Reta', h: 220, w: 5, e: 1.5, wood: 'Angelim', finish: 'Natural', price: 120, labor: 15, bom: [['Angelim', 0.006]], min: 10 },
];

export async function seedCatalogProduction(db: TenantDb, who: Who, r: Rng, scale: number) {
  for (const e of EMPLOYEES) await db.employee.create({ data: { tenantId: who.tenantId, ...e, phone: `6599${r.int(1000000, 9999999)}` } });
  const mats = await db.material.findMany();
  const mid = (n: string) => mats.find((m) => m.name === n)!.id;
  for (const p of PRODUCTS) {
    const prod = await db.product.create({
      data: {
        tenantId: who.tenantId, sku: p.sku, name: p.name, category: p.category, model: p.model, heightCm: p.h, widthCm: p.w, thicknessCm: p.e,
        mainMaterialId: mid(p.wood), finish: p.finish, salePrice: p.price, laborCost: p.labor, isCustom: !!p.custom,
        bom: { create: p.bom.map(([n, q]) => ({ tenantId: who.tenantId, materialId: mid(n), quantity: q })) },
      },
    });
    await db.finishedGoodStock.create({ data: { tenantId: who.tenantId, productId: prod.id, minQuantity: p.min ?? 0, location: p.category === 'Porta' ? 'Galpão 2' : p.category === 'Janela' ? 'Galpão 3' : 'Pátio coberto' } });
  }
  const products = await db.product.findMany({ where: { isCustom: false } });
  const staff = await db.employee.findMany({ where: { role: { in: ['MARCENEIRO', 'OPERADOR'] } } });
  const n = Math.round(24 * scale) + 4;
  for (let k = 0; k < n; k++) {
    const ago = Math.round(((n - 1 - k) / (n - 1)) * 11);
    const p = r.pick(products);
    const qty = ['Rodapé', 'Forro', 'Outros', 'Batente'].includes(p.category) ? r.int(10, 30) : r.int(2, 8);
    const created = monthsAgo(ago, r.int(1, 20));
    const op = await db.$transaction((tx) =>
      createProductionOrder(tx, who, { productId: p.id, quantity: qty, priority: r.pick(['BAIXA', 'NORMAL', 'NORMAL', 'ALTA']), responsibleId: r.pick(staff).id, dueDate: iso(addDays(created, r.int(7, 20))), notes: null }),
    );
    await db.productionOrder.update({ where: { id: op.id }, data: { createdAt: created } });
    const reqs = await requirementsFor(db, p.id, qty);
    if (reqs.some((x) => x.missing > 0)) continue; // fica aguardando matéria-prima
    const last = k >= n - 6;
    const target = !last ? 'CONCLUIDA' : r.pick(['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO', 'CONCLUIDA'] as const);
    if (target === 'AGUARDANDO') continue;
    await moveProductionOrder(db, who, op.id, 'EM_PRODUCAO');
    if (target === 'ACABAMENTO' || target === 'CONCLUIDA') await moveProductionOrder(db, who, op.id, target);
    const started = addDays(created, r.int(0, 3));
    await db.productionOrder.update({ where: { id: op.id }, data: { startedAt: past(started), ...(target === 'CONCLUIDA' ? { finishedAt: past(addDays(started, r.int(2, 9))) } : {}) } });
    if (target === 'EM_PRODUCAO') {
      const steps = await db.productionStep.findMany({ where: { orderId: op.id }, orderBy: { position: 'asc' } });
      for (const s of steps.slice(0, r.int(1, 2))) await db.productionStep.update({ where: { id: s.id }, data: { done: true, doneAt: new Date(), doneByName: who.userName } });
    }
    if (target === 'CONCLUIDA' && r.chance(0.5)) {
      const wood = p.mainMaterialId!;
      await db.productionLoss.create({ data: { tenantId: who.tenantId, orderId: op.id, materialId: wood, quantity: Math.round((reqs.find((x) => x.materialId === wood)?.required ?? 0.1) * (0.05 + r.next() * 0.12) * 1000) / 1000 + 0.002, reason: r.pick(['Rachadura no corte', 'Nó solto', 'Erro de medida', 'Empeno']), deducted: false, userName: who.userName } });
    }
  }
}

export async function seedBusinessData(tenantId: string, opts: { scale: number; seed: number }) {
  const db = forTenant(tenantId);
  const admin = await prisma.user.findFirstOrThrow({ where: { tenantId, role: 'ADMIN' } });
  const who: Who = { tenantId, userId: admin.id, userName: admin.name };
  const r = rng(opts.seed);
  console.log(`→ [${tenantId}] compras e estoque de matéria-prima...`);
  await seedPurchasing(db, who, r, opts.scale);
  console.log(`→ [${tenantId}] catálogo, funcionários e produção...`);
  await seedCatalogProduction(db, who, r, opts.scale);
  console.log(`→ [${tenantId}] clientes e vendas...`);
  const { seedSales, seedFieldServices } = await import('./seed-sales');
  await seedSales(db, who, r, opts.scale);
  console.log(`→ [${tenantId}] agenda de entregas e instalações...`);
  await seedFieldServices(db, who, r);
  console.log(`→ [${tenantId}] financeiro (despesas e baixas)...`);
  const { seedFinance } = await import('./seed-finance');
  await seedFinance(db, who, r, opts.scale);
}
