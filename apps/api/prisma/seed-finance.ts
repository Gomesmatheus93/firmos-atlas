/**
 * Seed financeiro: despesas fixas de 12 meses e baixas dos títulos vencidos
 * (maioria em dia, alguns com atraso + multa/juros, alguns parciais), deixando
 * uma parte vencida em aberto para alimentar alertas e o relatório de aging.
 * Tudo via serviços (createTitles, payTitle).
 */
import { prisma, type TenantDb } from '../src/db';
import { addDays, toDateOnly } from '../src/lib/http';
import { tenantSettings } from '../src/tenants';
import { createTitles, payTitle, suggestCharges } from '../src/services/finance';
import { monthsAgo, type Rng, type Who } from './seed-business';

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function seedFinance(db: TenantDb, who: Who, r: Rng, scale: number) {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: who.tenantId } });
  const cfg = tenantSettings(tenant).finance;
  const cats = await db.financialCategory.findMany();
  const cat = (name: string) => cats.find((c) => c.name === name)?.id ?? null;
  const accounts = await db.financialAccount.findMany({ orderBy: { createdAt: 'asc' } });
  const bank = accounts.find((a) => a.type === 'BANCO') ?? accounts[0]!;
  const cash = accounts.find((a) => a.type === 'CAIXA') ?? bank;
  const today = toDateOnly(iso(new Date()))!;

  // despesas fixas e variáveis mensais (12 meses + mês corrente)
  const fixed = [
    { d: 'Folha de pagamento', c: 'Salários e encargos', v: 8600, day: 5, var: 0.03 },
    { d: 'Aluguel do galpão', c: 'Aluguel', v: 2400, day: 10, var: 0 },
    { d: 'Energia elétrica', c: 'Energia elétrica', v: 1700, day: 15, var: 0.18 },
    { d: 'Combustível da frota', c: 'Combustível', v: 850, day: 20, var: 0.2 },
    { d: 'Simples Nacional', c: 'Impostos', v: 2300, day: 20, var: 0.15 },
  ];
  for (let ago = 11; ago >= -1; ago--) {
    for (const f of fixed) {
      const due = monthsAgo(ago, f.day);
      const amount = Math.round(f.v * scale * (1 + (r.next() * 2 - 1) * f.var) * (1 + (11 - ago) * 0.005));
      await createTitles(db, who, { kind: 'PAGAR', description: `${f.d} — ${due.toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}`, categoryId: cat(f.c), issueDate: iso(addDays(due, -10)), dueDate: iso(due), amount, paymentMethod: f.c === 'Salários e encargos' ? 'Transferência' : 'Boleto', repeatMonths: 1, payNow: null });
    }
    if (r.chance(0.35)) {
      const due = monthsAgo(ago, r.int(3, 26));
      await createTitles(db, who, { kind: 'PAGAR', description: r.pick(['Troca de serra fita', 'Manutenção da plaina', 'Afiação de ferramentas', 'Revisão do caminhão']), categoryId: cat(r.pick(['Manutenção de máquinas', 'Manutenção de máquinas', 'Outras despesas'])), issueDate: iso(addDays(due, -5)), dueDate: iso(due), amount: Math.round(r.int(400, 2200) * scale), paymentMethod: 'Pix', repeatMonths: 1, payNow: null });
    }
  }

  // baixas: tudo que venceu até ontem é pago (com exceções controladas)
  const titles = await db.financialTitle.findMany({ where: { status: 'ABERTO', dueDate: { lt: today } }, orderBy: { dueDate: 'asc' } });
  for (const t of titles) {
    const ageDays = Math.round((today.getTime() - t.dueDate.getTime()) / 864e5);
    const isRec = t.kind === 'RECEBER';
    // inadimplência recente: parte dos recebíveis dos últimos ~75 dias fica vencida
    if (isRec && ageDays < 75 && r.chance(0.22)) continue;
    if (!isRec && ageDays < 12 && r.chance(0.3)) continue;
    const late = r.chance(isRec ? 0.25 : 0.08) ? r.int(2, 25) : 0;
    let payDate = addDays(t.dueDate, late || -r.int(0, 2));
    if (payDate < t.issueDate) payDate = t.issueDate;
    if (payDate >= today) payDate = addDays(today, -1);
    const remaining = t.amount.minus(t.paidAmount);
    const ch = suggestCharges(remaining, t.dueDate, payDate, cfg);
    const account = isRec && t.paymentMethod === 'Dinheiro' && r.chance(0.25) ? cash : bank; // sangrias do caixa não são modeladas
    const partial = isRec && ageDays < 120 && r.chance(0.06);
    const principal = partial ? Math.round(remaining.toNumber() * r.pick([0.3, 0.5])) : remaining.toNumber();
    await payTitle(db, who, t.id, {
      date: iso(payDate),
      accountId: account.id,
      amount: principal,
      interest: late ? ch.interest : 0,
      fine: late ? ch.fine : 0,
      discount: !late && isRec && r.chance(0.05) ? Math.round(principal * 0.03) : 0,
      method: t.paymentMethod,
      notes: partial ? 'Pagamento parcial; saldo combinado para a semana seguinte' : null,
    });
  }

  // saldo inicial coerente: começa o ano com capital de giro suficiente
  const { accountBalances } = await import('../src/services/finance');
  const bal = await accountBalances(db, who.tenantId);
  for (const a of bal) {
    const target = a.type === 'CAIXA' ? 2500 * scale : 60000 * scale;
    const min = a.type === 'CAIXA' ? 800 * scale : 25000 * scale;
    if (a.balance < min) await db.financialAccount.update({ where: { id: a.id }, data: { initialBalance: Math.round(a.initialBalance + (target - a.balance)) } });
  }
}
