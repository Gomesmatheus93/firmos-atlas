/**
 * Dados de negócio do seed. Tudo é gerado chamando os MESMOS serviços da API
 * (recebimento de compra, produção, aprovação de pedido, baixas...), então
 * estoques, custos e financeiro ficam consistentes entre si.
 */
import { forTenant, prisma, type TenantDb } from '../src/db';
import { addDays, toDateOnly } from '../src/lib/http';
import { getVertical } from '../src/verticals';
import { createPurchase, receivePurchase } from '../src/services/purchases';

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
          const pieces = r.int(60, 220);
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

export async function seedBusinessData(tenantId: string, opts: { scale: number; seed: number }) {
  const db = forTenant(tenantId);
  const admin = await prisma.user.findFirstOrThrow({ where: { tenantId, role: 'ADMIN' } });
  const who: Who = { tenantId, userId: admin.id, userName: admin.name };
  const r = rng(opts.seed);
  console.log(`→ [${tenantId}] compras e estoque de matéria-prima...`);
  await seedPurchasing(db, who, r, opts.scale);
}
