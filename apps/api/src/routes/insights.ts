import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { can, type ModuleKey, type Resource } from '@atlas/shared';
import { guard, type Ctx } from '../context';
import { tenantModules, tenantSettings } from '../tenants';
import { getVertical } from '../verticals';
import { addDays, todayDateOnly } from '../lib/http';
import { accountBalances } from '../services/finance';

type Severity = 'danger' | 'warning' | 'info';
interface AlertItem {
  id: string;
  type: 'estoque_mp' | 'estoque_acabados' | 'financeiro' | 'entregas' | 'instalacoes' | 'producao' | 'vendas';
  severity: Severity;
  title: string;
  description: string;
  href: string;
}

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const qty = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const OPEN_OP = ['AGUARDANDO', 'EM_PRODUCAO', 'ACABAMENTO'] as const;
const OPEN_TITLE = ['ABERTO', 'PARCIAL'] as const;

/** Recurso liberado para o perfil E módulo ativo no tenant. */
function allowed(ctx: Ctx, r: Resource) {
  if (!can(ctx.role, r)) return false;
  const mods = tenantModules(ctx.tenant) as Record<string, boolean>;
  return mods[r as ModuleKey] ?? true;
}

/** Início do dia local (o servidor roda no fuso da empresa) — usado para campos com hora. */
function localDayStart(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function docNo(ctx: Ctx, kind: 'order' | 'production', n: number) {
  const cfg = tenantSettings(ctx.tenant).numbering[kind];
  return `${cfg.prefix}${String(n).padStart(cfg.padding, '0')}`;
}

async function buildAlerts(ctx: Ctx) {
  const { db } = ctx;
  const today = todayDateOnly();
  const dayStart = localDayStart();
  const items: AlertItem[] = [];
  const counts: Record<string, number> = {};

  if (allowed(ctx, 'estoque_mp')) {
    const rows = await db.rawMaterialStock.findMany({
      where: { minQuantity: { gt: 0 }, material: { deletedAt: null, active: true } },
      include: { material: { select: { name: true, unit: true } } },
    });
    const forms = getVertical(ctx.tenant.vertical).materialForms;
    const formLabel = (f: string) => (forms.find((x) => x.value === f)?.label ?? f).toLowerCase();
    const low = rows.filter((r) => r.quantity.lte(r.minQuantity)).sort((a, b) => a.quantity.div(a.minQuantity).cmp(b.quantity.div(b.minQuantity)));
    counts.estoque_mp = low.length;
    for (const r of low.slice(0, 5)) {
      const zero = r.quantity.lte(0);
      items.push({
        id: `mp-${r.id}`,
        type: 'estoque_mp',
        severity: zero ? 'danger' : 'warning',
        title: `${r.material.name}${r.form ? ` · ${formLabel(r.form)}` : ''} ${zero ? 'zerado' : 'abaixo do mínimo'}`,
        description: `Saldo ${qty(r.quantity.toNumber())} ${r.material.unit === 'm3' ? 'm³' : r.material.unit} · mínimo ${qty(r.minQuantity.toNumber())}`,
        href: '/estoque/materia-prima?status=ALERTA',
      });
    }
    if (low.length > 5) items.push({ id: 'mp-more', type: 'estoque_mp', severity: 'info', title: `Mais ${plural(low.length - 5, 'item', 'itens')} de matéria-prima em alerta`, description: 'Veja a lista completa no estoque.', href: '/estoque/materia-prima?status=ALERTA' });
  }

  if (allowed(ctx, 'estoque_acabados')) {
    const rows = await db.finishedGoodStock.findMany({ where: { minQuantity: { gt: 0 }, product: { deletedAt: null, active: true } }, include: { product: { select: { name: true } } } });
    const low = rows.filter((r) => r.quantity - r.reserved <= r.minQuantity);
    counts.estoque_acabados = low.length;
    if (low.length)
      items.push({
        id: 'fg-low',
        type: 'estoque_acabados',
        severity: 'warning',
        title: `${plural(low.length, 'produto acabado', 'produtos acabados')} abaixo do mínimo`,
        description: low.slice(0, 3).map((r) => `${r.product.name} (${r.quantity - r.reserved} disp.)`).join(' · '),
        href: '/estoque/acabados?status=ALERTA',
      });
  }

  if (allowed(ctx, 'producao')) {
    const late = await db.productionOrder.findMany({ where: { dueDate: { lt: today }, status: { in: [...OPEN_OP] } }, include: { product: { select: { name: true } } }, orderBy: { dueDate: 'asc' } });
    counts.producao = late.length;
    if (late.length)
      items.push({
        id: 'op-late',
        type: 'producao',
        severity: 'danger',
        title: `${plural(late.length, 'ordem de produção atrasada', 'ordens de produção atrasadas')}`,
        description: late.slice(0, 3).map((o) => `${docNo(ctx, 'production', o.number)} ${o.product.name}`).join(' · '),
        href: '/producao?atrasadas=1&visao=lista',
      });
  }

  if (allowed(ctx, 'vendas')) {
    const expiring = await db.salesOrder.findMany({ where: { deletedAt: null, status: 'ORCAMENTO', validUntil: { gte: today, lte: addDays(today, 3) } }, include: { customer: { select: { name: true } } }, orderBy: { validUntil: 'asc' } });
    counts.vendas = expiring.length;
    for (const o of expiring.slice(0, 3))
      items.push({ id: `orc-${o.id}`, type: 'vendas', severity: 'info', title: `Orçamento ${docNo(ctx, 'order', o.number)} vence em breve`, description: `${o.customer.name} · ${brl(o.total.toNumber())}`, href: `/vendas/pedidos/${o.id}` });
  }

  if (allowed(ctx, 'entregas')) {
    const [overdue, unscheduled] = await Promise.all([
      db.delivery.count({ where: { status: { in: ['AGENDADA', 'REAGENDADA', 'EM_ROTA'] }, scheduledAt: { lt: dayStart } } }),
      db.delivery.count({ where: { OR: [{ status: 'PENDENTE' }, { status: 'FALHOU' }, { status: { in: ['AGENDADA', 'REAGENDADA'] }, scheduledAt: null }] } }),
    ]);
    counts.entregas = overdue + unscheduled;
    if (overdue) items.push({ id: 'del-late', type: 'entregas', severity: 'danger', title: `${plural(overdue, 'entrega atrasada', 'entregas atrasadas')}`, description: 'Agendadas para dias anteriores e ainda não concluídas.', href: '/entregas?visao=lista' });
    if (unscheduled) items.push({ id: 'del-pending', type: 'entregas', severity: 'warning', title: `${plural(unscheduled, 'entrega sem agendamento', 'entregas sem agendamento')}`, description: 'Pendentes, sem data ou com tentativa que falhou.', href: '/entregas?visao=lista' });
  }

  if (allowed(ctx, 'instalacoes')) {
    const [overdue, pending] = await Promise.all([
      db.installation.count({ where: { status: { in: ['AGENDADA', 'EM_ANDAMENTO'] }, scheduledAt: { lt: dayStart } } }),
      db.installation.count({ where: { OR: [{ status: 'PENDENTE' }, { status: 'PENDENCIA' }] } }),
    ]);
    counts.instalacoes = overdue + pending;
    if (overdue) items.push({ id: 'ins-late', type: 'instalacoes', severity: 'danger', title: `${plural(overdue, 'instalação atrasada', 'instalações atrasadas')}`, description: 'Agendadas para dias anteriores e não concluídas.', href: '/instalacoes?visao=lista' });
    if (pending) items.push({ id: 'ins-pending', type: 'instalacoes', severity: 'warning', title: `${plural(pending, 'instalação pendente', 'instalações pendentes')}`, description: 'A agendar ou com pendência registrada.', href: '/instalacoes?visao=lista' });
  }

  if (allowed(ctx, 'financeiro')) {
    const group = await db.financialTitle.groupBy({
      by: ['kind'],
      where: { deletedAt: null, status: { in: [...OPEN_TITLE] }, dueDate: { lt: today } },
      _count: true,
      _sum: { amount: true, paidAmount: true },
    });
    const soon = await db.financialTitle.groupBy({
      by: ['kind'],
      where: { deletedAt: null, kind: 'PAGAR', status: { in: [...OPEN_TITLE] }, dueDate: { gte: today, lte: addDays(today, 3) } },
      _count: true,
      _sum: { amount: true, paidAmount: true },
    });
    const pick = (g: typeof group, k: string) => {
      const x = g.find((y) => y.kind === k);
      return { n: x?._count ?? 0, v: x ? (x._sum.amount?.toNumber() ?? 0) - (x._sum.paidAmount?.toNumber() ?? 0) : 0 };
    };
    const rec = pick(group, 'RECEBER');
    const pay = pick(group, 'PAGAR');
    const due = pick(soon, 'PAGAR');
    counts.financeiro = rec.n + pay.n;
    if (rec.n) items.push({ id: 'fin-rec', type: 'financeiro', severity: 'danger', title: `${plural(rec.n, 'conta a receber vencida', 'contas a receber vencidas')}`, description: `${brl(rec.v)} em aberto`, href: '/financeiro?aba=receber&f=VENCIDO' });
    if (pay.n) items.push({ id: 'fin-pay', type: 'financeiro', severity: 'danger', title: `${plural(pay.n, 'conta a pagar vencida', 'contas a pagar vencidas')}`, description: `${brl(pay.v)} em aberto`, href: '/financeiro?aba=pagar&f=VENCIDO' });
    if (due.n) items.push({ id: 'fin-soon', type: 'financeiro', severity: 'warning', title: `${plural(due.n, 'conta a pagar vence', 'contas a pagar vencem')} em até 3 dias`, description: `${brl(due.v)} no total`, href: '/financeiro?aba=pagar&f=A_VENCER' });
  }

  const rank: Record<Severity, number> = { danger: 0, warning: 1, info: 2 };
  items.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { counts, items };
}

const searchQuery = z.object({ q: z.string().trim().min(2).max(80) });

/** Mês YYYY-MM em UTC (campos @db.Date chegam como meia-noite UTC). */
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export async function insightRoutes(app: FastifyInstance) {
  app.get('/alerts', { preHandler: guard() }, async (req) => buildAlerts(req.ctx));

  app.get('/search', { preHandler: guard() }, async (req) => {
    const parsed = searchQuery.safeParse(req.query);
    if (!parsed.success) return [];
    const q = parsed.data.q;
    const ctx = req.ctx;
    const { db } = ctx;
    const ci = { contains: q, mode: 'insensitive' as const };
    const digits = q.replace(/\D/g, '');
    const num = /^\D{0,4}\d+$/.test(q) ? Number(digits) : null;
    const hits: { type: 'cliente' | 'produto' | 'pedido' | 'fornecedor'; id: string; title: string; subtitle?: string; href: string }[] = [];

    if (allowed(ctx, 'vendas')) {
      const [orders, customers] = await Promise.all([
        db.salesOrder.findMany({
          where: { deletedAt: null, OR: [...(num !== null ? [{ number: num }] : []), { customer: { name: ci } }] },
          include: { customer: { select: { name: true } } },
          orderBy: { number: 'desc' },
          take: 6,
        }),
        db.customer.findMany({
          where: { deletedAt: null, OR: [{ name: ci }, { tradeName: ci }, ...(digits.length >= 3 ? [{ document: { contains: digits } }, { phone: { contains: digits } }] : [])] },
          orderBy: { name: 'asc' },
          take: 6,
        }),
      ]);
      for (const o of orders) hits.push({ type: 'pedido', id: o.id, title: `${o.status === 'ORCAMENTO' ? 'Orçamento' : 'Pedido'} ${docNo(ctx, 'order', o.number)}`, subtitle: `${o.customer.name} · ${brl(o.total.toNumber())}`, href: `/vendas/pedidos/${o.id}` });
      for (const c of customers) hits.push({ type: 'cliente', id: c.id, title: c.name, subtitle: [c.tradeName, c.document, c.phone].filter(Boolean).join(' · ') || undefined, href: `/vendas?aba=clientes&cliente=${c.id}` });
    }
    if (allowed(ctx, 'catalogo')) {
      const products = await db.product.findMany({ where: { deletedAt: null, OR: [{ name: ci }, { sku: ci }, { category: ci }] }, orderBy: { name: 'asc' }, take: 6 });
      for (const p of products) hits.push({ type: 'produto', id: p.id, title: p.name, subtitle: `${p.sku} · ${brl(p.salePrice.toNumber())}`, href: `/catalogo?busca=${encodeURIComponent(p.sku)}` });
    }
    if (allowed(ctx, 'compras')) {
      const suppliers = await db.supplier.findMany({ where: { deletedAt: null, OR: [{ name: ci }, ...(digits.length >= 3 ? [{ document: { contains: digits } }] : [])] }, orderBy: { name: 'asc' }, take: 4 });
      for (const s of suppliers) hits.push({ type: 'fornecedor', id: s.id, title: s.name, subtitle: s.city ?? undefined, href: `/compras?aba=fornecedores&busca=${encodeURIComponent(s.name)}` });
    }
    return hits;
  });

  /**
   * Dashboard. Cada bloco só é calculado se o perfil enxerga o módulo correspondente.
   * Faturamento = pedidos aprovados e não cancelados, pela data de emissão (mesma base dos relatórios).
   */
  app.get('/dashboard', { preHandler: guard('dashboard') }, async (req) => {
    const ctx = req.ctx;
    const { db, tenantId } = ctx;
    const today = todayDateOnly();
    const yearParam = Number((req.query as { year?: string }).year) || today.getUTCFullYear();
    const sales = allowed(ctx, 'vendas') || allowed(ctx, 'relatorios');
    const fin = allowed(ctx, 'financeiro');
    const prod = allowed(ctx, 'producao');

    const out: Record<string, unknown> = { today: today.toISOString().slice(0, 10) };
    const kpis: { key: string; label: string; value: number; format: 'money' | 'int'; previous?: number; spark?: number[]; hint: string; href?: string; tone?: 'danger' }[] = [];

    if (sales) {
      const sparkFrom = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
      const monthly = await db.$queryRaw<{ m: string; revenue: number; orders: number }[]>`
        SELECT to_char("issueDate", 'YYYY-MM') AS m, COALESCE(SUM("total"),0)::float AS revenue, COUNT(*)::int AS orders
        FROM "SalesOrder"
        WHERE "tenantId" = ${tenantId} AND "deletedAt" IS NULL AND "status" NOT IN ('ORCAMENTO','CANCELADO')
          AND "issueDate" >= ${sparkFrom}::date AND "issueDate" <= ${today}::date
        GROUP BY 1`;
      const keys: string[] = [];
      for (let i = 11; i >= 0; i--) keys.push(monthKey(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - i, 1))));
      const byKey = new Map(monthly.map((r) => [r.m, r]));
      const rev = keys.map((k) => r2(byKey.get(k)?.revenue ?? 0));
      const cnt = keys.map((k) => byKey.get(k)?.orders ?? 0);
      // mês corrente até hoje × mesmo intervalo do mês anterior (comparação justa no meio do mês)
      const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
      const prevStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
      const prevEndDay = Math.min(today.getUTCDate(), new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)).getUTCDate());
      const prevEnd = new Date(Date.UTC(prevStart.getUTCFullYear(), prevStart.getUTCMonth(), prevEndDay));
      const [cur, prev] = await Promise.all(
        [[monthStart, today], [prevStart, prevEnd]].map(([a, b]) =>
          db.salesOrder.aggregate({ where: { deletedAt: null, status: { notIn: ['ORCAMENTO', 'CANCELADO'] }, issueDate: { gte: a, lte: b } }, _sum: { total: true }, _count: true }),
        ),
      );
      const curRev = cur!._sum.total?.toNumber() ?? 0;
      const prevRev = prev!._sum.total?.toNumber() ?? 0;
      kpis.push({ key: 'revenue', label: 'Faturamento do mês', value: r2(curRev), format: 'money', previous: r2(prevRev), spark: rev, hint: 'Pedidos aprovados no mês até hoje, comparados ao mesmo intervalo do mês anterior.', href: '/relatorios?r=vendas-periodo' });
      kpis.push({ key: 'orders', label: 'Pedidos no mês', value: cur!._count, format: 'int', previous: prev!._count, spark: cnt, hint: 'Pedidos aprovados (exclui orçamentos e cancelados).', href: '/vendas' });
      kpis.push({
        key: 'ticket',
        label: 'Ticket médio',
        value: cur!._count ? r2(curRev / cur!._count) : 0,
        format: 'money',
        previous: prev!._count ? r2(prevRev / prev!._count) : 0,
        spark: rev.map((v, i) => (cnt[i] ? r2(v / cnt[i]!) : 0)),
        hint: 'Faturamento do mês ÷ número de pedidos.',
      });

      // faturamento mensal do ano selecionado × ano anterior
      const years = await db.$queryRaw<{ y: number }[]>`
        SELECT DISTINCT EXTRACT(YEAR FROM "issueDate")::int AS y FROM "SalesOrder"
        WHERE "tenantId" = ${tenantId} AND "deletedAt" IS NULL AND "status" NOT IN ('ORCAMENTO','CANCELADO') ORDER BY 1 DESC`;
      const byYear = await db.$queryRaw<{ y: number; mo: number; revenue: number }[]>`
        SELECT EXTRACT(YEAR FROM "issueDate")::int AS y, EXTRACT(MONTH FROM "issueDate")::int AS mo, COALESCE(SUM("total"),0)::float AS revenue
        FROM "SalesOrder"
        WHERE "tenantId" = ${tenantId} AND "deletedAt" IS NULL AND "status" NOT IN ('ORCAMENTO','CANCELADO')
          AND EXTRACT(YEAR FROM "issueDate") IN (${yearParam}, ${yearParam - 1})
        GROUP BY 1, 2`;
      const val = (y: number, mo: number) => r2(byYear.find((r) => r.y === y && r.mo === mo)?.revenue ?? 0);
      const isCurrent = yearParam === today.getUTCFullYear();
      out.revenue = {
        year: yearParam,
        years: [...new Set([today.getUTCFullYear(), ...years.map((y) => y.y)])].sort((a, b) => b - a),
        months: MONTHS.map((label, i) => ({
          label,
          current: isCurrent && i > today.getUTCMonth() ? null : val(yearParam, i + 1),
          previous: val(yearParam - 1, i + 1),
        })),
        total: r2(byYear.filter((r) => r.y === yearParam).reduce((s, r) => s + r.revenue, 0)),
        previousTotal: r2(byYear.filter((r) => r.y === yearParam - 1).reduce((s, r) => s + r.revenue, 0)),
      };
    }

    if (fin) {
      const [overdue, balances] = await Promise.all([
        db.financialTitle.aggregate({ where: { deletedAt: null, kind: 'RECEBER', status: { in: [...OPEN_TITLE] }, dueDate: { lt: today } }, _sum: { amount: true, paidAmount: true }, _count: true }),
        accountBalances(db, tenantId),
      ]);
      kpis.push({ key: 'cash', label: 'Saldo em contas', value: r2(balances.filter((a) => a.active).reduce((s, a) => s + a.balance, 0)), format: 'money', hint: 'Saldo inicial + recebimentos − pagamentos de todas as contas ativas.', href: '/financeiro?aba=contas' });
      kpis.push({
        key: 'overdue',
        label: 'A receber vencido',
        value: r2((overdue._sum.amount?.toNumber() ?? 0) - (overdue._sum.paidAmount?.toNumber() ?? 0)),
        format: 'money',
        hint: `${plural(overdue._count, 'título', 'títulos')} em aberto com vencimento anterior a hoje.`,
        href: '/financeiro?aba=receber&f=VENCIDO',
        tone: overdue._count ? 'danger' : undefined,
      });
    }
    if (prod && !fin) {
      const open = await db.productionOrder.count({ where: { status: { in: [...OPEN_OP] } } });
      kpis.push({ key: 'ops', label: 'OPs abertas', value: open, format: 'int', hint: 'Ordens aguardando, em produção ou em acabamento.', href: '/producao' });
    }
    out.kpis = kpis;

    // resumo operacional — cada indicador com a fórmula documentada em `hint`
    const ops: { key: string; label: string; value: string; hint: string; href?: string; tone?: 'danger' | 'warning' }[] = [];
    if (prod) {
      const [running, late, waiting] = await Promise.all([
        db.productionOrder.count({ where: { status: { in: ['EM_PRODUCAO', 'ACABAMENTO'] } } }),
        db.productionOrder.count({ where: { status: { in: [...OPEN_OP] }, dueDate: { lt: today } } }),
        db.productionOrder.count({ where: { status: 'AGUARDANDO' } }),
      ]);
      ops.push({ key: 'running', label: 'OPs em produção', value: String(running), hint: `Em produção ou acabamento. Aguardando início: ${waiting}.`, href: '/producao' });
      ops.push({ key: 'late', label: 'OPs atrasadas', value: String(late), hint: 'Não concluídas com data de entrega anterior a hoje.', href: '/producao?atrasadas=1&visao=lista', tone: late ? 'danger' : undefined });
      const yieldRow = await db.$queryRaw<{ consumed: number; lost: number }[]>`
        SELECT
          COALESCE((SELECT SUM(-m."quantity") FROM "RawMaterialMovement" m WHERE m."tenantId" = ${tenantId} AND m."type" = 'SAIDA_PRODUCAO' AND m."createdAt" >= ${addDays(today, -90)}),0)::float AS consumed,
          COALESCE((SELECT SUM(l."quantity") FROM "ProductionLoss" l WHERE l."tenantId" = ${tenantId} AND l."createdAt" >= ${addDays(today, -90)}),0)::float AS lost`;
      const y = yieldRow[0];
      if (y && y.consumed > 0) ops.push({ key: 'yield', label: 'Rendimento da madeira (90 dias)', value: `${((1 - y.lost / y.consumed) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`, hint: '(consumo das OPs − perdas registradas) ÷ consumo das OPs, nos últimos 90 dias.', href: '/relatorios?r=producao' });
    }
    if (allowed(ctx, 'vendas')) {
      const since = addDays(today, -90);
      const [approved, lost, lead] = await Promise.all([
        db.salesOrder.count({ where: { deletedAt: null, issueDate: { gte: since }, approvedAt: { not: null } } }),
        db.salesOrder.count({ where: { deletedAt: null, issueDate: { gte: since }, approvedAt: null, OR: [{ status: 'CANCELADO' }, { status: 'ORCAMENTO', validUntil: { lt: today } }] } }),
        db.$queryRaw<{ days: number | null; n: number }[]>`
          SELECT AVG(EXTRACT(EPOCH FROM ("deliveredAt" - "approvedAt")) / 86400)::float AS days, COUNT(*)::int AS n
          FROM "SalesOrder" WHERE "tenantId" = ${tenantId} AND "deletedAt" IS NULL AND "approvedAt" IS NOT NULL
            AND "deliveredAt" IS NOT NULL AND "deliveredAt" >= ${since}`,
      ]);
      const decided = approved + lost;
      ops.push({ key: 'conversion', label: 'Conversão de orçamentos (90 dias)', value: decided ? `${Math.round((approved / decided) * 100)}%` : '—', hint: `Aprovados ÷ (aprovados + cancelados sem aprovação + orçamentos vencidos), emitidos nos últimos 90 dias (${approved}/${decided}). Orçamentos ainda válidos não entram.` });
      const l = lead[0];
      ops.push({ key: 'lead', label: 'Prazo médio de entrega', value: l?.days != null ? `${Math.round(l.days)} dias` : '—', hint: `Média de dias entre a aprovação e a entrega dos pedidos entregues nos últimos 90 dias (${l?.n ?? 0} pedidos).` });
    }
    if (allowed(ctx, 'entregas')) {
      const start = localDayStart();
      const end = new Date(start.getTime() + 86_400_000);
      const n = await db.delivery.count({ where: { scheduledAt: { gte: start, lt: end }, status: { notIn: ['CANCELADA'] } } });
      ops.push({ key: 'deliveries', label: 'Entregas hoje', value: String(n), hint: 'Entregas agendadas para hoje (qualquer status exceto cancelada).', href: '/entregas' });
    }
    if (allowed(ctx, 'instalacoes')) {
      const start = localDayStart();
      const end = new Date(start.getTime() + 7 * 86_400_000);
      const n = await db.installation.count({ where: { scheduledAt: { gte: start, lt: end }, status: { in: ['AGENDADA', 'EM_ANDAMENTO'] } } });
      ops.push({ key: 'installs', label: 'Instalações nos próximos 7 dias', value: String(n), hint: 'Instalações agendadas de hoje até 7 dias à frente.', href: '/instalacoes' });
    }
    if (allowed(ctx, 'estoque_mp')) {
      const v = await db.$queryRaw<{ v: number }[]>`SELECT COALESCE(SUM("quantity" * "avgCost"),0)::float AS v FROM "RawMaterialStock" WHERE "tenantId" = ${tenantId} AND "quantity" > 0`;
      ops.push({ key: 'stock', label: 'Matéria-prima em estoque', value: brl(v[0]?.v ?? 0), hint: 'Σ saldo × custo médio ponderado de cada item de matéria-prima.', href: '/relatorios?r=estoque-valorizado' });
    }
    out.operational = ops;

    if (allowed(ctx, 'vendas')) {
      const latest = await db.salesOrder.findMany({
        where: { deletedAt: null },
        orderBy: [{ createdAt: 'desc' }],
        take: 6,
        select: { id: true, number: true, status: true, issueDate: true, total: true, customer: { select: { name: true } } },
      });
      out.latestOrders = latest;
    }
    return out;
  });
}

export type { AlertItem };
