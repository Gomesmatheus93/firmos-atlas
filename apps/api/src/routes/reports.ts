import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getVertical } from '../verticals';
import { guard } from '../context';
import { badRequest } from '../errors';
import { addDays, toDateOnly, todayDateOnly } from '../lib/http';
import type { Db } from '../db';
import { materialCostMap, productCost } from '../services/costs';

type ColType = 'text' | 'int' | 'money' | 'percent' | 'qty' | 'date';
interface Col { key: string; label: string; type: ColType }
type Row = Record<string, string | number | null>;
export interface Report {
  title: string;
  description: string;
  columns: Col[];
  rows: Row[];
  totals?: Row;
  chart?: { type: 'bar' | 'line'; x: string; series: { key: string; label: string }[] };
  notes?: string;
}
/** Período + vocabulário do nicho (o "material principal" é o 1º tipo de material do nicho: madeira, chapa, vidro…). */
interface Params { from: Date; to: Date; mainKind: string; kindLabel: (k: string) => string }

const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (a: number, b: number) => (b ? r2((a / b) * 100) : 0);
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const monthLabel = (k: string) => `${k.slice(5, 7)}/${k.slice(0, 4)}`;
const monthsBetween = (from: Date, to: Date) => {
  const out: string[] = [];
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (d <= to) {
    out.push(monthKey(d));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
};
const sum = (rows: Row[], k: string) => r2(rows.reduce((s, r) => s + Number(r[k] ?? 0), 0));

/** Pedidos faturados (aprovados, não cancelados) emitidos no período, com itens. */
async function soldOrders(db: Db, p: Params) {
  return db.salesOrder.findMany({
    where: { deletedAt: null, status: { notIn: ['ORCAMENTO', 'CANCELADO'] }, issueDate: { gte: p.from, lte: p.to } },
    include: { items: { include: { product: { select: { id: true, sku: true, name: true, category: true } } } }, customer: { select: { id: true, name: true } } },
  });
}
/** Receita de produtos do pedido rateada por item, já com o desconto proporcional. */
function itemRevenue(o: { subtotal: { toNumber(): number }; discountAmount: { toNumber(): number } }, itemTotal: number) {
  const sub = o.subtotal.toNumber();
  return sub ? itemTotal * (1 - o.discountAmount.toNumber() / sub) : itemTotal;
}

const REPORTS: Record<string, (db: Db, p: Params, tenantId: string) => Promise<Report>> = {
  async 'vendas-periodo'(db, p) {
    const orders = await soldOrders(db, p);
    const rows = monthsBetween(p.from, p.to).map((m) => {
      const os = orders.filter((o) => monthKey(o.issueDate) === m);
      const revenue = r2(os.reduce((s, o) => s + o.total.toNumber(), 0));
      return { month: monthLabel(m), orders: os.length, revenue, ticket: os.length ? r2(revenue / os.length) : 0 };
    });
    return {
      title: 'Faturamento por período',
      description: 'Pedidos aprovados (não cancelados) pela data de emissão, com frete e instalação.',
      columns: [{ key: 'month', label: 'Mês', type: 'text' }, { key: 'orders', label: 'Pedidos', type: 'int' }, { key: 'revenue', label: 'Faturamento', type: 'money' }, { key: 'ticket', label: 'Ticket médio', type: 'money' }],
      rows,
      totals: { month: 'Total', orders: sum(rows, 'orders'), revenue: sum(rows, 'revenue'), ticket: sum(rows, 'orders') ? r2(sum(rows, 'revenue') / sum(rows, 'orders')) : 0 },
      chart: { type: 'bar', x: 'month', series: [{ key: 'revenue', label: 'Faturamento' }] },
    };
  },

  async 'vendas-produto'(db, p) {
    const orders = await soldOrders(db, p);
    const map = new Map<string, Row & { qty: number; revenue: number; cost: number }>();
    for (const o of orders)
      for (const i of o.items) {
        const r = map.get(i.productId) ?? { sku: i.product.sku, product: i.product.name, category: i.product.category, qty: 0, revenue: 0, cost: 0 };
        r.qty += i.quantity;
        r.revenue += itemRevenue(o, i.total.toNumber());
        r.cost += i.unitCost.toNumber() * i.quantity;
        map.set(i.productId, r);
      }
    const rows = [...map.values()].map((r) => ({ ...r, revenue: r2(r.revenue), cost: r2(r.cost), margin: r2(r.revenue - r.cost), marginPct: pct(r.revenue - r.cost, r.revenue) })).sort((a, b) => b.revenue - a.revenue);
    return {
      title: 'Vendas por produto',
      description: 'Receita de produtos (desconto rateado, sem frete/instalação) e custo registrado no momento da venda.',
      columns: [{ key: 'sku', label: 'SKU', type: 'text' }, { key: 'product', label: 'Produto', type: 'text' }, { key: 'category', label: 'Categoria', type: 'text' }, { key: 'qty', label: 'Qtd.', type: 'int' }, { key: 'revenue', label: 'Receita', type: 'money' }, { key: 'cost', label: 'Custo', type: 'money' }, { key: 'margin', label: 'Margem', type: 'money' }, { key: 'marginPct', label: 'Margem %', type: 'percent' }],
      rows,
      totals: { sku: 'Total', qty: sum(rows, 'qty'), revenue: sum(rows, 'revenue'), cost: sum(rows, 'cost'), margin: sum(rows, 'margin'), marginPct: pct(sum(rows, 'margin'), sum(rows, 'revenue')) },
      chart: { type: 'bar', x: 'product', series: [{ key: 'revenue', label: 'Receita' }] },
    };
  },

  async 'vendas-cliente'(db, p) {
    const orders = await soldOrders(db, p);
    const map = new Map<string, { customer: string; orders: number; revenue: number; last: string }>();
    for (const o of orders) {
      const r = map.get(o.customerId) ?? { customer: o.customer.name, orders: 0, revenue: 0, last: '' };
      r.orders++;
      r.revenue += o.total.toNumber();
      const d = o.issueDate.toISOString().slice(0, 10);
      if (d > r.last) r.last = d;
      map.set(o.customerId, r);
    }
    const rows = [...map.values()].map((r) => ({ ...r, revenue: r2(r.revenue), ticket: r2(r.revenue / r.orders) })).sort((a, b) => b.revenue - a.revenue);
    return {
      title: 'Vendas por cliente',
      description: 'Pedidos aprovados no período por cliente.',
      columns: [{ key: 'customer', label: 'Cliente', type: 'text' }, { key: 'orders', label: 'Pedidos', type: 'int' }, { key: 'revenue', label: 'Faturamento', type: 'money' }, { key: 'ticket', label: 'Ticket médio', type: 'money' }, { key: 'last', label: 'Última compra', type: 'date' }],
      rows,
      totals: { customer: 'Total', orders: sum(rows, 'orders'), revenue: sum(rows, 'revenue') },
      chart: { type: 'bar', x: 'customer', series: [{ key: 'revenue', label: 'Faturamento' }] },
    };
  },

  async 'vendas-vendedor'(db, p) {
    const orders = await soldOrders(db, p);
    const map = new Map<string, { seller: string; orders: number; revenue: number }>();
    for (const o of orders) {
      const k = o.sellerId ?? '-';
      const r = map.get(k) ?? { seller: o.sellerName ?? 'Sem vendedor', orders: 0, revenue: 0 };
      r.orders++;
      r.revenue += o.total.toNumber();
      map.set(k, r);
    }
    const total = orders.reduce((s, o) => s + o.total.toNumber(), 0);
    const rows = [...map.values()].map((r) => ({ ...r, revenue: r2(r.revenue), ticket: r2(r.revenue / r.orders), share: pct(r.revenue, total) })).sort((a, b) => b.revenue - a.revenue);
    return {
      title: 'Vendas por vendedor',
      description: 'Pedidos aprovados no período por vendedor responsável.',
      columns: [{ key: 'seller', label: 'Vendedor', type: 'text' }, { key: 'orders', label: 'Pedidos', type: 'int' }, { key: 'revenue', label: 'Faturamento', type: 'money' }, { key: 'ticket', label: 'Ticket médio', type: 'money' }, { key: 'share', label: 'Participação', type: 'percent' }],
      rows,
      totals: { seller: 'Total', orders: sum(rows, 'orders'), revenue: sum(rows, 'revenue'), share: 100 },
      chart: { type: 'bar', x: 'seller', series: [{ key: 'revenue', label: 'Faturamento' }] },
    };
  },

  async 'margem-produto'(db) {
    const [products, costs] = await Promise.all([db.product.findMany({ where: { deletedAt: null, active: true }, include: { bom: true, stock: true } }), materialCostMap(db)]);
    const rows = products
      .map((p) => {
        const c = productCost(p, costs);
        const price = p.salePrice.toNumber();
        return { sku: p.sku, product: p.name, category: p.category, price, materials: c.materials, labor: p.laborCost.toNumber(), cost: c.total, margin: r2(price - c.total), marginPct: pct(price - c.total, price) };
      })
      .sort((a, b) => a.marginPct - b.marginPct);
    return {
      title: 'Margem por produto (catálogo)',
      description: 'Preço de venda × custo estimado pela ficha técnica, com o custo médio atual da matéria-prima. Ordenado da menor para a maior margem.',
      columns: [{ key: 'sku', label: 'SKU', type: 'text' }, { key: 'product', label: 'Produto', type: 'text' }, { key: 'category', label: 'Categoria', type: 'text' }, { key: 'price', label: 'Preço', type: 'money' }, { key: 'materials', label: 'Materiais', type: 'money' }, { key: 'labor', label: 'Mão de obra', type: 'money' }, { key: 'cost', label: 'Custo total', type: 'money' }, { key: 'margin', label: 'Margem', type: 'money' }, { key: 'marginPct', label: 'Margem %', type: 'percent' }],
      rows,
      notes: 'Produtos sob medida usam as dimensões de referência do cadastro.',
    };
  },

  async 'compras-fornecedor'(db, p) {
    const items = await db.purchaseItem.findMany({ where: { purchase: { status: 'RECEBIDO', deletedAt: null, date: { gte: p.from, lte: p.to } } }, include: { purchase: { select: { id: true, supplier: { select: { id: true, name: true } } } }, material: { select: { kind: true, unit: true } } } });
    const map = new Map<string, { supplier: string; purchases: Set<string>; volume: number; woodTotal: number; total: number }>();
    for (const i of items) {
      const s = i.purchase.supplier;
      const r = map.get(s.id) ?? { supplier: s.name, purchases: new Set(), volume: 0, woodTotal: 0, total: 0 };
      r.purchases.add(i.purchase.id);
      r.total += i.total.toNumber();
      if (i.material?.kind === p.mainKind && i.material.unit === 'm3') {
        r.volume += i.volume.toNumber();
        r.woodTotal += i.total.toNumber();
      }
      map.set(s.id, r);
    }
    const rows = [...map.values()].map((r) => ({ supplier: r.supplier, purchases: r.purchases.size, volume: Math.round(r.volume * 1000) / 1000, avgM3: r.volume ? r2(r.woodTotal / r.volume) : null, total: r2(r.total) })).sort((a, b) => b.total - a.total);
    return {
      title: 'Compras por fornecedor',
      description: 'Compras recebidas no período (valor dos itens, sem frete).',
      columns: [{ key: 'supplier', label: 'Fornecedor', type: 'text' }, { key: 'purchases', label: 'Compras', type: 'int' }, { key: 'volume', label: 'Madeira (m³)', type: 'qty' }, { key: 'avgM3', label: 'Preço médio/m³', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }],
      rows,
      totals: { supplier: 'Total', purchases: sum(rows, 'purchases'), volume: Math.round(rows.reduce((s, r) => s + r.volume, 0) * 1000) / 1000, total: sum(rows, 'total') },
      chart: { type: 'bar', x: 'supplier', series: [{ key: 'total', label: 'Total' }] },
    };
  },

  async 'compras-especie'(db, p) {
    const items = await db.purchaseItem.findMany({ where: { purchase: { status: 'RECEBIDO', deletedAt: null, date: { gte: p.from, lte: p.to } } }, include: { material: { select: { id: true, name: true, kind: true, unit: true } }, product: { select: { id: true, name: true } } } });
    const map = new Map<string, { material: string; kind: string; unit: string; volume: number; total: number }>();
    for (const i of items) {
      const key = i.materialId ?? i.productId ?? '';
      const r =
        map.get(key) ??
        (i.material
          ? { material: i.material.name, kind: p.kindLabel(i.material.kind), unit: i.material.unit === 'm3' ? 'm³' : i.material.unit, volume: 0, total: 0 }
          : { material: i.product?.name ?? '—', kind: 'Mercadoria (revenda)', unit: 'un', volume: 0, total: 0 });
      r.volume += i.volume.toNumber();
      r.total += i.total.toNumber();
      map.set(key, r);
    }
    const rows = [...map.values()].map((r) => ({ ...r, volume: Math.round(r.volume * 1000) / 1000, avg: r.volume ? r2(r.total / r.volume) : 0, total: r2(r.total) })).sort((a, b) => b.total - a.total);
    return {
      title: 'Compras por espécie / material',
      description: 'Quantidade e preço médio pago por material no período.',
      columns: [{ key: 'material', label: 'Material', type: 'text' }, { key: 'kind', label: 'Tipo', type: 'text' }, { key: 'volume', label: 'Quantidade', type: 'qty' }, { key: 'unit', label: 'Un.', type: 'text' }, { key: 'avg', label: 'Preço médio', type: 'money' }, { key: 'total', label: 'Total', type: 'money' }],
      rows,
      totals: { material: 'Total', total: sum(rows, 'total') },
      chart: { type: 'bar', x: 'material', series: [{ key: 'total', label: 'Total' }] },
    };
  },

  async 'custo-madeira'(db, p) {
    const items = await db.purchaseItem.findMany({ where: { material: { kind: p.mainKind }, purchase: { status: 'RECEBIDO', deletedAt: null, date: { gte: p.from, lte: p.to } } }, include: { material: { select: { name: true } }, purchase: { select: { date: true } } } });
    const byMat = new Map<string, number>();
    for (const i of items) byMat.set(i.material!.name, (byMat.get(i.material!.name) ?? 0) + i.volume.toNumber());
    const top = [...byMat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
    const months = monthsBetween(p.from, p.to);
    const rows = months.map((m) => {
      const its = items.filter((i) => monthKey(i.purchase.date) === m);
      const v = its.reduce((s, i) => s + i.volume.toNumber(), 0);
      const row: Row = { month: monthLabel(m), avg: v ? r2(its.reduce((s, i) => s + i.total.toNumber(), 0) / v) : null, volume: Math.round(v * 1000) / 1000 };
      top.forEach((name, idx) => {
        const x = its.filter((i) => i.material!.name === name);
        const xv = x.reduce((s, i) => s + i.volume.toNumber(), 0);
        row[`s${idx}`] = xv ? r2(x.reduce((s, i) => s + i.total.toNumber(), 0) / xv) : null;
      });
      return row;
    });
    return {
      title: 'Custo médio da madeira (R$/m³)',
      description: 'Preço médio pago por m³ em cada mês, geral e das 3 espécies mais compradas. Meses sem compra ficam em branco.',
      columns: [{ key: 'month', label: 'Mês', type: 'text' }, { key: 'volume', label: 'Volume (m³)', type: 'qty' }, { key: 'avg', label: 'Média geral', type: 'money' }, ...top.map((n, i) => ({ key: `s${i}`, label: n, type: 'money' as const }))],
      rows,
      chart: { type: 'line', x: 'month', series: top.map((n, i) => ({ key: `s${i}`, label: n })) },
    };
  },

  async 'estoque-valorizado'(db) {
    const [raw, fg, costs] = await Promise.all([
      db.rawMaterialStock.findMany({ where: { quantity: { gt: 0 } }, include: { material: true } }),
      db.finishedGoodStock.findMany({ where: { quantity: { gt: 0 } }, include: { product: { include: { bom: true } } } }),
      materialCostMap(db),
    ]);
    const rows: Row[] = [
      ...raw.map((s) => ({ group: 'Matéria-prima', item: `${s.material.name}${s.form ? ` — ${s.form.toLowerCase()} ${s.thicknessCm ?? ''}×${s.widthCm ?? ''}cm ${s.lengthM ?? ''}m` : ''}`, location: s.location, qty: Math.round(s.quantity.toNumber() * 1000) / 1000, unit: s.material.unit === 'm3' ? 'm³' : s.material.unit, unitCost: r2(s.avgCost.toNumber()), value: r2(s.quantity.toNumber() * s.avgCost.toNumber()) })),
      ...fg.map((s) => {
        const c = productCost({ ...s.product, stock: s }, costs).total;
        return { group: 'Produto acabado', item: `${s.product.sku} — ${s.product.name}`, location: s.location, qty: s.quantity, unit: 'un', unitCost: c, value: r2(c * s.quantity) };
      }),
    ].sort((a, b) => (a.group === b.group ? Number(b.value) - Number(a.value) : a.group < b.group ? -1 : 1));
    const rawV = sum(rows.filter((r) => r.group === 'Matéria-prima'), 'value');
    const fgV = sum(rows.filter((r) => r.group !== 'Matéria-prima'), 'value');
    return {
      title: 'Estoque valorizado',
      description: `Matéria-prima pelo custo médio ponderado (${rawV.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) e acabados pelo custo estimado da ficha técnica (${fgV.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).`,
      columns: [{ key: 'group', label: 'Grupo', type: 'text' }, { key: 'item', label: 'Item', type: 'text' }, { key: 'location', label: 'Local', type: 'text' }, { key: 'qty', label: 'Saldo', type: 'qty' }, { key: 'unit', label: 'Un.', type: 'text' }, { key: 'unitCost', label: 'Custo unit.', type: 'money' }, { key: 'value', label: 'Valor', type: 'money' }],
      rows,
      totals: { group: 'Total', value: r2(rawV + fgV) },
    };
  },

  async 'curva-abc'(db, p) {
    const orders = await soldOrders(db, p);
    const map = new Map<string, { sku: string; product: string; qty: number; revenue: number }>();
    for (const o of orders)
      for (const i of o.items) {
        const r = map.get(i.productId) ?? { sku: i.product.sku, product: i.product.name, qty: 0, revenue: 0 };
        r.qty += i.quantity;
        r.revenue += itemRevenue(o, i.total.toNumber());
        map.set(i.productId, r);
      }
    const list = [...map.values()].sort((a, b) => b.revenue - a.revenue);
    const total = list.reduce((s, r) => s + r.revenue, 0);
    let acc = 0;
    const rows = list.map((r) => {
      const before = acc;
      acc += r.revenue;
      const cls = pct(before, total) < 80 ? 'A' : pct(before, total) < 95 ? 'B' : 'C';
      return { ...r, revenue: r2(r.revenue), share: pct(r.revenue, total), cumulative: pct(acc, total), abc: cls };
    });
    const count = (c: string) => rows.filter((r) => r.abc === c).length;
    return {
      title: 'Curva ABC de produtos',
      description: `Classificação pela receita no período: A = itens que somam os primeiros 80% (${count('A')}), B = até 95% (${count('B')}), C = restante (${count('C')}).`,
      columns: [{ key: 'abc', label: 'Classe', type: 'text' }, { key: 'sku', label: 'SKU', type: 'text' }, { key: 'product', label: 'Produto', type: 'text' }, { key: 'qty', label: 'Qtd.', type: 'int' }, { key: 'revenue', label: 'Receita', type: 'money' }, { key: 'share', label: '% da receita', type: 'percent' }, { key: 'cumulative', label: '% acumulado', type: 'percent' }],
      rows,
      chart: { type: 'line', x: 'sku', series: [{ key: 'cumulative', label: '% acumulado' }] },
    };
  },

  async producao(db, p) {
    const [ops, losses, consumed] = await Promise.all([
      db.productionOrder.findMany({ where: { status: 'CONCLUIDA', finishedAt: { gte: p.from, lte: addDays(p.to, 1) } }, select: { quantity: true, finishedAt: true, startedAt: true, createdAt: true, materialCost: true } }),
      db.productionLoss.findMany({ where: { createdAt: { gte: p.from, lte: addDays(p.to, 1) }, material: { kind: p.mainKind } }, select: { quantity: true, createdAt: true } }),
      db.rawMaterialMovement.findMany({ where: { type: 'SAIDA_PRODUCAO', createdAt: { gte: p.from, lte: addDays(p.to, 1) }, material: { kind: p.mainKind } }, select: { quantity: true, createdAt: true } }),
    ]);
    const rows = monthsBetween(p.from, p.to).map((m) => {
      const os = ops.filter((o) => o.finishedAt && monthKey(o.finishedAt) === m);
      const used = -consumed.filter((c) => monthKey(c.createdAt) === m).reduce((s, c) => s + c.quantity.toNumber(), 0);
      const lost = losses.filter((l) => monthKey(l.createdAt) === m).reduce((s, l) => s + l.quantity.toNumber(), 0);
      const lead = os.filter((o) => o.startedAt).map((o) => (o.finishedAt!.getTime() - o.startedAt!.getTime()) / 864e5);
      return {
        month: monthLabel(m),
        ops: os.length,
        units: os.reduce((s, o) => s + o.quantity, 0),
        materialCost: r2(os.reduce((s, o) => s + o.materialCost.toNumber(), 0)),
        consumed: Math.round(used * 1000) / 1000,
        losses: Math.round(lost * 1000) / 1000,
        yieldPct: used > 0 ? pct(used - lost, used) : null,
        leadDays: lead.length ? Math.round((lead.reduce((a, b) => a + b, 0) / lead.length) * 10) / 10 : null,
      };
    });
    const used = sum(rows, 'consumed');
    const lost = sum(rows, 'losses');
    return {
      title: 'Produção, perdas e rendimento',
      description: 'OPs concluídas por mês, madeira consumida pelas fichas técnicas e perdas registradas. Rendimento = (consumo − perdas) ÷ consumo.',
      columns: [{ key: 'month', label: 'Mês', type: 'text' }, { key: 'ops', label: 'OPs concluídas', type: 'int' }, { key: 'units', label: 'Unidades', type: 'int' }, { key: 'materialCost', label: 'Custo de material', type: 'money' }, { key: 'consumed', label: 'Madeira consumida (m³)', type: 'qty' }, { key: 'losses', label: 'Perdas (m³)', type: 'qty' }, { key: 'yieldPct', label: 'Rendimento', type: 'percent' }, { key: 'leadDays', label: 'Prazo médio (dias)', type: 'qty' }],
      rows,
      totals: { month: 'Total', ops: sum(rows, 'ops'), units: sum(rows, 'units'), materialCost: sum(rows, 'materialCost'), consumed: used, losses: lost, yieldPct: used > 0 ? pct(used - lost, used) : null },
      chart: { type: 'bar', x: 'month', series: [{ key: 'units', label: 'Unidades produzidas' }] },
    };
  },

  async aging(db) {
    const today = todayDateOnly();
    const titles = await db.financialTitle.findMany({ where: { deletedAt: null, status: { in: ['ABERTO', 'PARCIAL'] } }, select: { kind: true, dueDate: true, amount: true, paidAmount: true } });
    const buckets = [
      { key: 'future', label: 'A vencer', test: (d: number) => d <= 0 },
      { key: 'b30', label: '1 a 30 dias', test: (d: number) => d >= 1 && d <= 30 },
      { key: 'b60', label: '31 a 60 dias', test: (d: number) => d >= 31 && d <= 60 },
      { key: 'b90', label: '61 a 90 dias', test: (d: number) => d >= 61 && d <= 90 },
      { key: 'b90p', label: 'Acima de 90 dias', test: (d: number) => d > 90 },
    ];
    const rows = buckets.map((b) => {
      const pick = (k: string) => titles.filter((t) => t.kind === k && b.test(Math.floor((today.getTime() - t.dueDate.getTime()) / 864e5)));
      const val = (ts: typeof titles) => r2(ts.reduce((s, t) => s + t.amount.toNumber() - t.paidAmount.toNumber(), 0));
      const rec = pick('RECEBER');
      const pay = pick('PAGAR');
      return { range: b.label, recCount: rec.length, receivable: val(rec), payCount: pay.length, payable: val(pay) };
    });
    return {
      title: 'Aging de contas (vencimentos)',
      description: 'Saldo em aberto por faixa de atraso, na data de hoje.',
      columns: [{ key: 'range', label: 'Faixa', type: 'text' }, { key: 'recCount', label: 'Títulos a receber', type: 'int' }, { key: 'receivable', label: 'A receber', type: 'money' }, { key: 'payCount', label: 'Títulos a pagar', type: 'int' }, { key: 'payable', label: 'A pagar', type: 'money' }],
      rows,
      totals: { range: 'Total', recCount: sum(rows, 'recCount'), receivable: sum(rows, 'receivable'), payCount: sum(rows, 'payCount'), payable: sum(rows, 'payable') },
      chart: { type: 'bar', x: 'range', series: [{ key: 'receivable', label: 'A receber' }, { key: 'payable', label: 'A pagar' }] },
    };
  },

  async dre(db, p) {
    const orders = await soldOrders(db, p);
    const gross = orders.reduce((s, o) => s + o.subtotal.toNumber() + o.freight.toNumber() + (o.hasInstallation ? o.installationValue.toNumber() : 0), 0);
    const discounts = orders.reduce((s, o) => s + o.discountAmount.toNumber(), 0);
    const cmv = orders.reduce((s, o) => s + o.items.reduce((a, i) => a + i.unitCost.toNumber() * i.quantity, 0), 0);
    const expenses = await db.financialTitle.findMany({
      where: { deletedAt: null, kind: 'PAGAR', status: { not: 'CANCELADO' }, dueDate: { gte: p.from, lte: p.to }, OR: [{ categoryId: null }, { category: { OR: [{ key: null }, { key: { not: 'compras' } }] } }], purchaseId: null },
      include: { category: { select: { name: true } } },
    });
    const taxes = expenses.filter((e) => e.category?.name === 'Impostos').reduce((s, e) => s + e.amount.toNumber(), 0);
    const byCat = new Map<string, number>();
    for (const e of expenses) if (e.category?.name !== 'Impostos') byCat.set(e.category?.name ?? 'Sem categoria', (byCat.get(e.category?.name ?? 'Sem categoria') ?? 0) + e.amount.toNumber());
    const otherRevenue = (await db.financialTitle.findMany({ where: { deletedAt: null, kind: 'RECEBER', status: { not: 'CANCELADO' }, salesOrderId: null, dueDate: { gte: p.from, lte: p.to } } })).reduce((s, t) => s + t.amount.toNumber(), 0);
    const net = gross - discounts - taxes;
    const grossProfit = net - cmv;
    const opex = [...byCat.values()].reduce((a, b) => a + b, 0);
    const result = grossProfit - opex + otherRevenue;
    const line = (label: string, value: number, level = 0, strong = false) => ({ line: `${'\u2003'.repeat(level)}${label}`, value: r2(value), share: pct(value, net), strong: strong ? 1 : 0 });
    const rows = [
      line('Receita bruta (produtos, frete e instalação)', gross, 0, true),
      line('(−) Descontos concedidos', -discounts, 1),
      line('(−) Impostos sobre vendas', -taxes, 1),
      line('= Receita líquida', net, 0, true),
      line('(−) Custo dos produtos vendidos (CMV)', -cmv, 1),
      line('= Lucro bruto', grossProfit, 0, true),
      ...[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => line(`(−) ${k}`, -v, 1)),
      line('= Despesas operacionais', -opex, 0, true),
      ...(otherRevenue ? [line('(+) Outras receitas', otherRevenue, 1)] : []),
      line('= Resultado do período', result, 0, true),
    ];
    return {
      title: 'DRE simplificada',
      description: 'Regime de competência: vendas pela emissão do pedido, despesas pelo vencimento. Compras de madeira não entram como despesa — viram estoque e são apropriadas no CMV (custo registrado em cada item vendido).',
      columns: [{ key: 'line', label: 'Conta', type: 'text' }, { key: 'value', label: 'Valor', type: 'money' }, { key: 'share', label: '% receita líquida', type: 'percent' }],
      rows,
      notes: 'Simplificação gerencial; não substitui a contabilidade oficial.',
    };
  },
};

export const REPORT_KEYS = Object.keys(REPORTS);

export async function reportsRoutes(app: FastifyInstance) {
  app.get('/reports/:key', { preHandler: guard('relatorios') }, async (req) => {
    const { key } = req.params as { key: string };
    const fn = REPORTS[key];
    if (!fn) throw badRequest('Relatório desconhecido.');
    const q = z.object({ from: z.string().optional(), to: z.string().optional() }).parse(req.query);
    const today = todayDateOnly();
    const to = toDateOnly(q.to ?? null) ?? today;
    // padrão: 12 meses fechando no mês da data final
    const from = toDateOnly(q.from ?? null) ?? new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 11, 1, 12));
    if (from > to) throw badRequest('A data inicial deve ser anterior à final.');
    const v = getVertical(req.ctx.tenant.vertical);
    const kindLabel = (k: string) => v.materialKinds.find((x) => x.value === k)?.label ?? k;
    return fn(req.ctx.db, { from, to, mainKind: v.materialKinds[0]?.value ?? '', kindLabel }, req.ctx.tenantId);
  });
}
