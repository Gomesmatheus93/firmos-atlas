import { Prisma } from '@prisma/client';
import type { PaymentInput, TitleInput } from '@atlas/shared';
import type { Db, TenantDb } from '../db';
import { businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { toDateOnly, todayDateOnly } from '../lib/http';
import { assertRefs } from '../lib/refs';

type Who = { tenantId: string; userId: string; userName: string };
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

/** Soma meses mantendo o dia (limitado ao fim do mês). */
export function addMonths(d: Date, n: number) {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + n);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

/** "aaaa-mm-dd" de uma data. Compara só o dia: colunas @db.Date vêm à meia-noite UTC e o "hoje" do sistema ao meio-dia. */
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export function isOverdue(t: { status: string; dueDate: Date }, today = todayDateOnly()) {
  return (t.status === 'ABERTO' || t.status === 'PARCIAL') && dayKey(t.dueDate) < dayKey(today);
}

/**
 * Multa e juros sugeridos para pagamento em atraso, conforme as configurações do tenant:
 * multa = % única sobre o saldo; juros = % ao mês pró-rata dia (mês comercial de 30 dias).
 */
export function suggestCharges(remaining: Prisma.Decimal, dueDate: Date, payDate: Date, cfg: { lateFeePercent: number; interestMonthlyPercent: number }) {
  const days = Math.floor((payDate.getTime() - dueDate.getTime()) / 864e5);
  if (days <= 0 || remaining.lte(0)) return { days: 0, fine: 0, interest: 0 };
  const fine = remaining.mul(cfg.lateFeePercent).div(100).toDecimalPlaces(2).toNumber();
  const interest = remaining.mul(cfg.interestMonthlyPercent).div(100).div(30).mul(days).toDecimalPlaces(2).toNumber();
  return { days, fine, interest };
}

export async function createTitles(db: TenantDb, who: Who, b: TitleInput) {
  if (b.kind === 'RECEBER' && b.supplierId) throw businessRule('Contas a receber devem ser vinculadas a clientes.');
  if (b.kind === 'PAGAR' && b.customerId) throw businessRule('Contas a pagar devem ser vinculadas a fornecedores.');
  return db.$transaction(async (tx) => {
    await assertRefs(tx, [
      { model: 'customer', ids: b.customerId, label: 'Cliente' },
      { model: 'supplier', ids: b.supplierId, label: 'Fornecedor' },
      { model: 'financialCategory', ids: b.categoryId, label: 'Categoria' },
      { model: 'financialAccount', ids: (b as { accountId?: string | null }).accountId, label: 'Conta financeira' },
    ]);
    const issue = toDateOnly(b.issueDate ?? null) ?? todayDateOnly();
    const due = toDateOnly(b.dueDate)!;
    const n = b.repeatMonths ?? 1;
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const t = await tx.financialTitle.create({
        data: {
          tenantId: who.tenantId,
          kind: b.kind,
          description: n > 1 ? `${b.description} (${i + 1}/${n})` : b.description,
          customerId: b.customerId || null,
          supplierId: b.supplierId || null,
          categoryId: b.categoryId || null,
          costCenter: b.costCenter || null,
          documentNumber: b.documentNumber || null,
          installment: i + 1,
          installmentsTotal: n,
          issueDate: issue,
          dueDate: addMonths(due, i),
          amount: b.amount,
          paymentMethod: b.paymentMethod || null,
          notes: b.notes || null,
        },
      });
      ids.push(t.id);
    }
    if (b.payNow) {
      await payTitleTx(tx, who, ids[0]!, { date: b.payNow.date, accountId: b.payNow.accountId, amount: b.amount, interest: 0, fine: 0, discount: 0, method: b.paymentMethod ?? null, notes: null });
    }
    await audit(tx, who, 'create', 'FinancialTitle', ids[0]!, `Lançou ${b.kind === 'RECEBER' ? 'conta a receber' : 'conta a pagar'} "${b.description}" de ${Number(b.amount).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}${n > 1 ? ` (${n} meses)` : ''}${b.payNow ? ' já quitada' : ''}`);
    return { ids };
  });
}

export async function updateTitle(db: TenantDb, who: Who, id: string, b: { description: string; categoryId?: string | null; costCenter?: string | null; documentNumber?: string | null; dueDate: string; amount: number; paymentMethod?: string | null; notes?: string | null }) {
  const t = await db.financialTitle.findFirst({ where: { id, deletedAt: null } });
  if (!t) throw notFound('Conta');
  if (t.status === 'CANCELADO' || t.status === 'PAGO') throw businessRule('Títulos quitados ou cancelados não podem ser alterados.');
  if (D(b.amount).lt(t.paidAmount)) throw businessRule('O valor não pode ser menor que o já pago.');
  await assertRefs(db, [{ model: 'financialCategory', ids: b.categoryId, label: 'Categoria' }]);
  if ((t.salesOrderId || t.purchaseId) && !D(b.amount).eq(t.amount)) throw businessRule('O valor de parcelas geradas por pedidos ou compras não pode ser alterado aqui.');
  const r = await db.financialTitle.update({
    where: { id },
    data: { description: b.description, categoryId: b.categoryId || null, costCenter: b.costCenter || null, documentNumber: b.documentNumber || null, dueDate: toDateOnly(b.dueDate)!, amount: b.amount, paymentMethod: b.paymentMethod || null, notes: b.notes || null },
  });
  await audit(db, who, 'update', 'FinancialTitle', id, `Alterou o título "${t.description}"`);
  return r;
}

/**
 * Baixa (total ou parcial). `amount` é o principal abatido do título (inclui a parte concedida
 * como desconto); o caixa movimenta amount + juros + multa − desconto.
 * Ex.: título de R$ 100 quitado com R$ 5 de desconto → amount 100, discount 5, total 95.
 */
export async function payTitleTx(tx: Db, who: Who, id: string, b: PaymentInput) {
  const t = await tx.financialTitle.findFirst({ where: { id, deletedAt: null } });
  if (!t) throw notFound('Conta');
  if (t.status === 'CANCELADO') throw businessRule('Este título está cancelado.');
  if (t.status === 'PAGO') throw businessRule('Este título já está quitado.');
  const account = await tx.financialAccount.findFirst({ where: { id: b.accountId, active: true } });
  if (!account) throw businessRule('Selecione uma conta/caixa ativa.');
  const remaining = t.amount.minus(t.paidAmount);
  const amount = D(b.amount);
  if (amount.gt(remaining)) throw businessRule(`O valor informado é maior que o saldo do título (${remaining.toNumber().toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}).`);
  const discount = D(b.discount ?? 0);
  const total = amount.plus(b.interest ?? 0).plus(b.fine ?? 0).minus(discount);
  if (total.lte(0)) throw businessRule('O valor movimentado precisa ser maior que zero.');
  const date = toDateOnly(b.date)!;
  if (discount.gt(amount)) throw businessRule('O desconto não pode ser maior que o valor abatido.');
  const settled = amount;
  const paid = t.paidAmount.plus(settled);
  const status = paid.gte(t.amount) ? 'PAGO' : 'PARCIAL';
  const p = await tx.payment.create({
    data: { tenantId: who.tenantId, titleId: id, accountId: b.accountId, date, amount: settled, interest: b.interest ?? 0, fine: b.fine ?? 0, discount, total, method: b.method || null, notes: b.notes || null, userName: who.userName },
  });
  await tx.financialTitle.update({ where: { id }, data: { paidAmount: paid, status, paidAt: status === 'PAGO' ? date : null } });
  await audit(tx, who, 'payment', 'FinancialTitle', id, `${t.kind === 'RECEBER' ? 'Recebeu' : 'Pagou'} ${total.toNumber().toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de "${t.description}"${status === 'PARCIAL' ? ' (parcial)' : ''}`);
  return { payment: p, status };
}

export const payTitle = (db: TenantDb, who: Who, id: string, b: PaymentInput) => db.$transaction((tx) => payTitleTx(tx, who, id, b));

export async function reversePayment(db: TenantDb, who: Who, paymentId: string) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findFirst({ where: { id: paymentId }, include: { title: true } });
    if (!p) throw notFound('Pagamento');
    const t = p.title;
    if (t.status === 'CANCELADO') throw businessRule('O título está cancelado.');
    await tx.payment.delete({ where: { id: paymentId } });
    const paid = t.paidAmount.minus(p.amount);
    await tx.financialTitle.update({ where: { id: t.id }, data: { paidAmount: paid.lt(0) ? 0 : paid, status: paid.lte(0) ? 'ABERTO' : 'PARCIAL', paidAt: null } });
    await audit(tx, who, 'reverse', 'FinancialTitle', t.id, `Estornou ${p.total.toNumber().toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} de "${t.description}"`);
    return { ok: true };
  });
}

export async function cancelTitle(db: TenantDb, who: Who, id: string) {
  const t = await db.financialTitle.findFirst({ where: { id, deletedAt: null } });
  if (!t) throw notFound('Conta');
  if (t.paidAmount.gt(0)) throw businessRule('Estorne os pagamentos antes de cancelar este título.');
  if (t.status === 'CANCELADO') return t;
  const r = await db.financialTitle.update({ where: { id }, data: { status: 'CANCELADO' } });
  await audit(db, who, 'status', 'FinancialTitle', id, `Cancelou o título "${t.description}"`);
  return r;
}

/** Saldo de cada conta: saldo inicial + recebimentos − pagamentos (até uma data, opcional). */
export async function accountBalances(db: Db, tenantId: string, until?: Date) {
  const accounts = await db.financialAccount.findMany({ orderBy: { name: 'asc' } });
  const rows = await db.$queryRaw<{ accountId: string; kind: string; total: number }[]>`
    SELECT p."accountId", t."kind"::text AS kind, COALESCE(SUM(p."total"),0)::float AS total
    FROM "Payment" p JOIN "FinancialTitle" t ON t.id = p."titleId"
    WHERE p."tenantId" = ${tenantId} ${until ? Prisma.sql`AND p."date" < ${until}::date` : Prisma.empty}
    GROUP BY p."accountId", t."kind"`;
  return accounts.map((a) => {
    const inflow = rows.filter((x) => x.accountId === a.id && x.kind === 'RECEBER').reduce((s, x) => s + x.total, 0);
    const outflow = rows.filter((x) => x.accountId === a.id && x.kind === 'PAGAR').reduce((s, x) => s + x.total, 0);
    return { ...a, initialBalance: a.initialBalance.toNumber(), inflow, outflow, balance: Math.round((a.initialBalance.toNumber() + inflow - outflow) * 100) / 100 };
  });
}

/**
 * Fluxo de caixa por período: realizado (pagamentos) e previsto (saldo em aberto dos títulos
 * pelo vencimento; vencidos entram no dia de hoje). Agrupa por dia ou mês.
 */
export async function cashflow(db: Db, tenantId: string, from: Date, to: Date, group: 'day' | 'month') {
  const trunc = group === 'day' ? 'day' : 'month';
  const today = todayDateOnly();
  const realized = await db.$queryRaw<{ bucket: Date; kind: string; total: number }[]>`
    SELECT date_trunc(${trunc}, p."date")::date AS bucket, t."kind"::text AS kind, SUM(p."total")::float AS total
    FROM "Payment" p JOIN "FinancialTitle" t ON t.id = p."titleId"
    WHERE p."tenantId" = ${tenantId} AND p."date" >= ${from}::date AND p."date" <= ${to}::date
    GROUP BY 1, 2`;
  const forecast = await db.$queryRaw<{ bucket: Date; kind: string; total: number }[]>`
    SELECT date_trunc(${trunc}, GREATEST(t."dueDate", ${today}::date))::date AS bucket, t."kind"::text AS kind, SUM(t."amount" - t."paidAmount")::float AS total
    FROM "FinancialTitle" t
    WHERE t."tenantId" = ${tenantId} AND t."deletedAt" IS NULL AND t."status" IN ('ABERTO','PARCIAL')
      AND GREATEST(t."dueDate", ${today}::date) >= ${from}::date AND GREATEST(t."dueDate", ${today}::date) <= ${to}::date
    GROUP BY 1, 2`;
  const opening = (await accountBalances(db, tenantId, from)).filter((a) => a.active).reduce((s, a) => s + a.balance, 0);
  const keys = new Set([...realized, ...forecast].map((r) => r.bucket.toISOString().slice(0, 10)));
  const buckets = [...keys].sort().map((k) => {
    const pick = (arr: typeof realized, kind: string) => arr.filter((r) => r.bucket.toISOString().slice(0, 10) === k && r.kind === kind).reduce((s, r) => s + r.total, 0);
    return { date: k, in: pick(realized, 'RECEBER'), out: pick(realized, 'PAGAR'), forecastIn: pick(forecast, 'RECEBER'), forecastOut: pick(forecast, 'PAGAR') };
  });
  return { opening: Math.round(opening * 100) / 100, buckets };
}
