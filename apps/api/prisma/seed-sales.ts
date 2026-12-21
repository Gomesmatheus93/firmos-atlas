/**
 * Seed de clientes e vendas: ~30 clientes e ~60 pedidos ao longo de 12 meses,
 * com faturamento crescente. Tudo passa pelos serviços reais (createOrder,
 * approveOrder, produção, markOrderDelivered), e as datas são reescritas
 * depois para refletir o histórico.
 */
import { prisma, type TenantDb } from '../src/db';
import { addDays, toDateOnly } from '../src/lib/http';
import { createPurchase, receivePurchase } from '../src/services/purchases';
import { moveProductionOrder, requirementsFor } from '../src/services/production';
import { approveOrder, cancelOrder, createOrder, markOrderDelivered, onInstallationDone } from '../src/services/sales';
import { changeDeliveryStatus, scheduleInstallation, updateDelivery, updateInstallation } from '../src/services/field-services';
import { AppError } from '../src/errors';
import { monthsAgo, type Rng, type Who } from './seed-business';

const iso = (d: Date) => d.toISOString().slice(0, 10);

function genCPF(r: Rng) {
  const n = Array.from({ length: 9 }, () => r.int(0, 9));
  for (const len of [9, 10]) {
    const sum = n.slice(0, len).reduce((s, d, i) => s + d * (len + 1 - i), 0);
    const dv = (sum * 10) % 11;
    n.push(dv === 10 ? 0 : dv);
  }
  return n.join('');
}
function genCNPJ(r: Rng) {
  const n = [...Array.from({ length: 8 }, () => r.int(0, 9)), 0, 0, 0, 1];
  for (const w of [[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]]) {
    const sum = w.reduce((s, x, i) => s + x * n[i]!, 0);
    const dv = sum % 11 < 2 ? 0 : 11 - (sum % 11);
    n.push(dv);
  }
  return n.join('');
}

const FIRST = ['Ana', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique', 'Isabela', 'João', 'Karina', 'Lucas', 'Mariana', 'Nelson', 'Olívia', 'Paulo', 'Renata', 'Sérgio', 'Tatiane', 'Vinícius', 'Juliana', 'Rafael', 'Camila', 'Marcos'];
const LAST = ['Almeida', 'Barbosa', 'Cardoso', 'Dias', 'Fernandes', 'Gomes', 'Lima', 'Martins', 'Nogueira', 'Oliveira', 'Pereira', 'Rocha', 'Santos', 'Teixeira', 'Vieira', 'Zanetti', 'Schmitt', 'Moreira'];
const COMPANIES = ['Construtora Horizonte', 'Engenharia Ponte Alta', 'Imobiliária Bela Vista', 'Reformas Prime', 'Construtora Três Irmãos', 'Arquitetura Raiz', 'Condomínio Parque das Águas', 'Construtora Solaris', 'Madeiras & Cia Revenda', 'Casa Nova Empreendimentos'];
const STREETS = ['Rua das Palmeiras', 'Av. Brasil', 'Rua Sete de Setembro', 'Rua dos Ipês', 'Av. das Itaúbas', 'Rua Rui Barbosa', 'Rua Tiradentes', 'Av. Getúlio Vargas', 'Rua das Acácias', 'Rua Marechal Deodoro'];
const DISTRICTS = ['Centro', 'Jardim América', 'Vila Nova', 'Setor Industrial', 'Jardim Botânico', 'Residencial Aurora', 'Bairro Alto'];

async function seedCustomers(db: TenantDb, who: Who, r: Rng, scale: number, city: string, state: string) {
  const n = Math.round(30 * scale);
  const ddd = state === 'PR' ? '42' : '66';
  const used = new Set<string>();
  for (let k = 0; k < n; k++) {
    const pj = k % 4 === 0;
    let name = pj ? COMPANIES[(k / 4) % COMPANIES.length]! : `${r.pick(FIRST)} ${r.pick(LAST)}`;
    while (used.has(name)) name = `${r.pick(FIRST)} ${r.pick(LAST)} ${r.pick(LAST)}`;
    used.add(name);
    const phone = `${ddd}9${r.int(8000, 9999)}${r.int(1000, 9999)}`;
    const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');
    const addrs = [
      { label: pj ? 'Sede' : 'Residência', isDefault: true },
      ...(r.chance(pj ? 0.8 : 0.35) ? [{ label: pj ? `Obra ${r.pick(['Residencial', 'Edifício', 'Loteamento'])} ${r.pick(['Aurora', 'Ipê', 'Jatobá', 'Primavera'])}` : 'Obra', isDefault: false }] : []),
    ];
    await db.customer.create({
      data: {
        tenantId: who.tenantId,
        type: pj ? 'PJ' : 'PF',
        name: pj ? `${name} Ltda` : name,
        tradeName: pj ? name : null,
        document: r.chance(0.9) ? (pj ? genCNPJ(r) : genCPF(r)) : null,
        phone: r.chance(0.4) ? `${ddd}3${r.int(100, 999)}${r.int(1000, 9999)}` : null,
        whatsapp: phone,
        email: r.chance(0.7) ? `${slug}@${pj ? 'empresa.com.br' : 'email.com'}` : null,
        createdAt: monthsAgo(12, r.int(1, 28)),
        addresses: {
          create: addrs.map((a) => ({ tenantId: who.tenantId, ...a, street: r.pick(STREETS), number: String(r.int(10, 2500)), district: r.pick(DISTRICTS), city, state, zip: `${state === 'PR' ? '85' : '78'}${r.int(100, 999)}-${r.int(100, 999)}` })),
        },
      },
    });
  }
}

/** Nunca no futuro: limita a data a 1 hora atrás. */
const past = (d: Date) => (d.getTime() > Date.now() - 36e5 ? new Date(Date.now() - 36e5) : d);

/** Compra e recebe o que faltar para produzir (reposição "emergencial" do seed). */
async function ensureSupply(db: TenantDb, who: Who, r: Rng, productId: string, qty: number, h: number | null, w: number | null, date: Date) {
  const reqs = await requirementsFor(db, productId, qty, h, w);
  const missing = reqs.filter((x) => x.missing > 0);
  if (!missing.length) return;
  const mats = await db.material.findMany({ where: { id: { in: missing.map((m) => m.materialId) } } });
  const supplier = await db.supplier.findFirstOrThrow({ where: mats.some((m) => m.kind === 'MADEIRA') ? { name: { not: { contains: 'Ferragens' } } } : { name: { contains: 'Ferragens' } } });
  const items = missing.map((m) => {
    const mat = mats.find((x) => x.id === m.materialId)!;
    if (mat.kind === 'MADEIRA') {
      const volume = Math.ceil(m.missing * 1.5 * 1000 + 300) / 1000;
      const pieces = Math.max(1, Math.round(volume / (0.025 * 0.3 * 3)));
      return { materialId: mat.id, form: 'TABUA', thicknessCm: 2.5, widthCm: 30, lengthM: 3, quantity: pieces, volume: Math.round(pieces * 0.025 * 0.3 * 3 * 1000) / 1000, unitPrice: 2400 + r.int(0, 600) };
    }
    const q = Math.ceil(m.missing * 2 + 20);
    return { materialId: mat.id, form: null, quantity: q, volume: q, unitPrice: mat.unit === 'un' ? 8 : 40 };
  });
  const p = await createPurchase(db, who, { supplierId: supplier.id, date: iso(date), invoiceNumber: String(r.int(10000, 99999)), freight: 0, paymentMethod: 'Boleto', installments: 1, firstDueDate: iso(addDays(date, 28)), intervalDays: 30, notes: 'Reposição para atender pedido', items });
  await receivePurchase(db, who, p.id, iso(date));
}

/** Leva as OPs do pedido até o status alvo, comprando matéria-prima se faltar. */
async function runOps(db: TenantDb, who: Who, r: Rng, orderId: string, target: 'EM_PRODUCAO' | 'ACABAMENTO' | 'CONCLUIDA', date: Date) {
  const ops = await db.productionOrder.findMany({ where: { salesOrderId: orderId, status: 'AGUARDANDO' } });
  for (const op of ops) {
    await ensureSupply(db, who, r, op.productId, op.quantity, op.customHeightCm?.toNumber() ?? null, op.customWidthCm?.toNumber() ?? null, addDays(date, -1));
    await moveProductionOrder(db, who, op.id, 'EM_PRODUCAO');
    if (target !== 'EM_PRODUCAO') await moveProductionOrder(db, who, op.id, target);
    const started = past(addDays(date, r.int(0, 2)));
    await db.productionOrder.update({ where: { id: op.id }, data: { createdAt: date, startedAt: started, ...(target === 'CONCLUIDA' ? { finishedAt: past(addDays(started, r.int(3, 8))) } : {}) } });
    // perdas de corte (rachaduras, nós, erros de medida) em parte das OPs que passaram do corte
    if (target !== 'EM_PRODUCAO' && r.chance(0.45)) {
      const reqs = await requirementsFor(db, op.productId, op.quantity, op.customHeightCm?.toNumber() ?? null, op.customWidthCm?.toNumber() ?? null);
      const woods = await db.material.findMany({ where: { id: { in: reqs.map((x) => x.materialId) }, kind: 'MADEIRA' }, select: { id: true } });
      const wood = reqs.find((x) => woods.some((w) => w.id === x.materialId));
      if (wood) {
        await db.productionLoss.create({
          data: { tenantId: who.tenantId, orderId: op.id, materialId: wood.materialId, quantity: Math.round(wood.required * (0.03 + r.next() * 0.1) * 1000) / 1000 + 0.001, reason: r.pick(['Rachadura no corte', 'Nó solto', 'Erro de medida', 'Empeno']), deducted: false, userName: who.userName },
        });
      }
    }
  }
}

export async function seedSales(db: TenantDb, who: Who, r: Rng, scale: number) {
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: who.tenantId } });
  await seedCustomers(db, who, r, scale, tenant.city ?? 'Sinop', tenant.state ?? 'MT');
  const customers = await db.customer.findMany({ include: { addresses: true } });
  const products = await db.product.findMany({ where: { active: true } });
  const std = products.filter((p) => !p.isCustom);
  const custom = products.filter((p) => p.isCustom);
  const doorsWindows = std.filter((p) => ['Porta', 'Janela'].includes(p.category));
  const sellers = await db.user.findMany({ where: { role: { in: ['VENDEDOR', 'GERENTE', 'ADMIN'] } } });
  const vendor = sellers.find((s) => s.role === 'VENDEDOR') ?? sellers[0]!;
  const drivers = await db.employee.findMany({ where: { role: 'MOTORISTA' } });
  const installers = await db.employee.findMany({ where: { role: { in: ['INSTALADOR', 'AJUDANTE'] } } });
  const methods = ['Pix', 'Boleto', 'Cartão de crédito', 'Dinheiro', 'Transferência'];

  // faturamento crescente: cada mês gera pedidos até atingir uma meta que sobe ~6% ao mês
  const today = toDateOnly(iso(new Date()))!;
  const base = 19000 * scale;

  type Target = 'ORCAMENTO' | 'RECUSADO' | 'CANCELADO' | 'APROVADO' | 'EM_PRODUCAO' | 'PRONTO' | 'ENTREGUE' | 'CONCLUIDO';
  const makeOrder = async (issue: Date, mi: number, forced?: { target: Target; installation: boolean }): Promise<number> => {
    const c = r.pick(customers);
    const nItems = r.int(1, 3);
    const items: { productId: string; quantity: number; unitPrice: number; customHeightCm?: number | null; customWidthCm?: number | null; description: string }[] = [];
    for (let j = 0; j < nItems; j++) {
      const useCustom = r.chance(0.15);
      const p = useCustom ? r.pick(custom) : j === 0 ? r.pick(doorsWindows) : r.pick(std);
      if (items.some((i) => i.productId === p.id)) continue;
      const bulk = ['Rodapé', 'Forro', 'Outros', 'Batente', 'Guarnição'].includes(p.category);
      const qty = bulk ? r.int(4, 12) : r.int(1, c.type === 'PJ' ? 4 : 2);
      const growth = 1 + mi * 0.01; // reajuste ao longo do ano
      items.push({
        productId: p.id,
        quantity: qty,
        unitPrice: Math.round(p.salePrice.toNumber() * growth),
        description: '',
        ...(p.isCustom ? { customHeightCm: r.pick([200, 210, 220, 230]) - (p.category === 'Janela' ? 90 : 0), customWidthCm: r.pick([70, 80, 90, 100, 120]) } : {}),
      });
    }
    const ageDays = Math.round((today.getTime() - issue.getTime()) / 864e5);
    const recent = ageDays <= 30;
    const hasDelivery = r.chance(recent ? 0.9 : 0.75);
    const hasInstallation = hasDelivery && items.some((i) => doorsWindows.some((d) => d.id === i.productId) || custom.some((d) => d.id === i.productId)) && (forced ? forced.installation : r.chance(recent ? 0.65 : 0.45));
    const installments = r.pick([1, 1, 2, 3, 4]);
    const addr = c.addresses.find((a) => !a.isDefault) ?? c.addresses[0];
    const order = await createOrder(db, { ...who, userId: (r.chance(0.6) ? vendor : r.pick(sellers)).id }, {
      customerId: c.id,
      sellerId: (r.chance(0.6) ? vendor : r.pick(sellers)).id,
      issueDate: iso(issue),
      validUntil: iso(addDays(issue, 15)),
      discountType: r.chance(0.3) ? 'PERCENT' : 'VALOR',
      discountValue: r.chance(0.35) ? r.pick([3, 5, 8, 10]) : 0,
      freight: hasDelivery ? r.pick([0, 80, 120, 150, 200]) : 0,
      hasDelivery,
      deliveryAddressId: hasDelivery || hasInstallation ? (addr?.id ?? null) : null,
      hasInstallation,
      installationValue: hasInstallation ? r.pick([250, 350, 450, 600]) : 0,
      paymentMethod: r.pick(methods),
      installments,
      firstDueDays: installments === 1 ? r.pick([0, 0, 15, 30]) : 30,
      intervalDays: 30,
      notes: r.chance(0.3) ? r.pick(['Entregar pela manhã.', 'Cliente vai retirar a ferragem separadamente.', 'Confirmar medidas na obra antes de produzir.', 'Garantia de 12 meses contra defeitos de fabricação.']) : null,
      items: items.map((i) => ({ ...i, customHeightCm: i.customHeightCm ?? null, customWidthCm: i.customWidthCm ?? null })),
    });
    await db.salesOrder.update({ where: { id: order.id }, data: { createdAt: issue } });

    // destino do pedido conforme a idade
    let target: Target;
    if (ageDays > 50) target = r.chance(0.04) ? 'CANCELADO' : r.chance(0.03) ? 'ORCAMENTO' : 'CONCLUIDO';
    else if (ageDays > 30) target = r.pick(['CONCLUIDO', 'CONCLUIDO', 'CONCLUIDO', 'ENTREGUE'] as Target[]);
    else if (ageDays > 12) target = r.pick(['CONCLUIDO', 'ENTREGUE', 'ENTREGUE', 'PRONTO', 'PRONTO', 'EM_PRODUCAO'] as Target[]);
    else target = r.pick(['ORCAMENTO', 'ORCAMENTO', 'APROVADO', 'EM_PRODUCAO', 'EM_PRODUCAO', 'PRONTO'] as Target[]);
    if (forced) target = forced.target;
    if (target === 'ENTREGUE' && !hasInstallation) target = 'CONCLUIDO';
    const billedNow = target !== 'ORCAMENTO' && target !== 'CANCELADO' && target !== 'RECUSADO' ? order.total.toNumber() : 0;
    if (target === 'ORCAMENTO') return billedNow;
    if (target === 'RECUSADO') {
      // orçamento recusado pelo cliente (cancelado sem nunca ter sido aprovado)
      await cancelOrder(db, who, order.id);
      await db.salesOrder.update({ where: { id: order.id }, data: { canceledAt: addDays(issue, r.int(3, 12)) } });
      return 0;
    }

    const approvedAt = past(addDays(issue, r.int(0, 4)));
    const rawDay = addDays(approvedAt, r.int(7, 18));
    const isDone = target === 'CONCLUIDO' || target === 'ENTREGUE';
    const deliveryDay = isDone && rawDay >= addDays(today, -5) ? addDays(today, -r.int(5, 8)) : rawDay;
    const futureDelivery = deliveryDay > today ? iso(deliveryDay) : iso(addDays(today, r.int(1, 10)));
    const isActive = !['CONCLUIDO', 'ENTREGUE', 'CANCELADO'].includes(target);
    await approveOrder(db, { ...who, vertical: 'serraria' }, order.id, {
      deliveryDate: hasDelivery && (isActive ? r.chance(0.7) : true) ? (isActive ? futureDelivery : iso(deliveryDay)) : null,
      installationDate: hasInstallation && (isActive ? r.chance(0.5) : true) ? (isActive ? iso(addDays(toDateOnly(futureDelivery)!, r.int(1, 4))) : iso(addDays(deliveryDay, r.int(1, 5)))) : null,
    });
    // reescreve datas do financeiro gerado na aprovação
    const titles = await db.financialTitle.findMany({ where: { salesOrderId: order.id }, orderBy: { installment: 'asc' } });
    for (const t of titles) {
      await db.financialTitle.update({ where: { id: t.id }, data: { issueDate: approvedAt, dueDate: addDays(approvedAt, order.firstDueDays + (t.installment - 1) * order.intervalDays), createdAt: approvedAt } });
    }
    await db.salesOrder.update({ where: { id: order.id }, data: { approvedAt } });
    await db.delivery.updateMany({ where: { salesOrderId: order.id }, data: { createdAt: approvedAt } });
    await db.installation.updateMany({ where: { salesOrderId: order.id }, data: { createdAt: approvedAt } });
    await db.productionOrder.updateMany({ where: { salesOrderId: order.id }, data: { createdAt: approvedAt, dueDate: deliveryDay } });

    if (target === 'CANCELADO') {
      await cancelOrder(db, who, order.id);
      await db.salesOrder.update({ where: { id: order.id }, data: { canceledAt: addDays(approvedAt, r.int(1, 6)) } });
      return billedNow;
    }
    if (target === 'APROVADO') return billedNow;
    if (target === 'EM_PRODUCAO') {
      await runOps(db, who, r, order.id, r.chance(0.5) ? 'EM_PRODUCAO' : 'ACABAMENTO', approvedAt);
      return billedNow;
    }
    await runOps(db, who, r, order.id, 'CONCLUIDA', approvedAt);
    if (target === 'PRONTO') return billedNow;

    // entregue / concluído
    const deliveredAt = new Date(`${iso(deliveryDay)}T${String(r.int(8, 16)).padStart(2, '0')}:${r.pick(['00', '15', '30', '45'])}:00`);
    const inst = await db.installation.findFirst({ where: { salesOrderId: order.id } });
    const installDone = target === 'CONCLUIDO' && inst;
    if (installDone) {
      const at = addDays(deliveredAt, r.int(1, 3));
      await db.installation.update({
        where: { id: inst.id },
        data: {
          status: 'CONCLUIDA', scheduledAt: at, completedAt: new Date(at.getTime() + 5 * 36e5), customerAccepted: true, acceptedByName: c.type === 'PJ' ? 'Engenheiro responsável' : c.name, acceptedAt: new Date(at.getTime() + 5 * 36e5),
          checklist: (inst.checklist as { label: string }[]).map((x) => ({ ...x, done: true })),
          installers: { connect: installers.slice(0, r.int(1, 2)).map((e) => ({ id: e.id })) },
        },
      });
    }
    const dlv = await db.delivery.findFirst({ where: { salesOrderId: order.id } });
    await db.$transaction((tx) => markOrderDelivered(tx, who, order.id, { refType: dlv ? 'DELIVERY' : 'ORDER', refId: dlv?.id ?? order.id }));
    if (dlv) await db.delivery.update({ where: { id: dlv.id }, data: { status: 'ENTREGUE', scheduledAt: new Date(deliveredAt.getTime() - 2 * 36e5), deliveredAt, driverId: r.pick(drivers)?.id ?? null, vehicle: r.pick(['Caminhão 3/4 — ABC1D23', 'Caminhonete — QRS4E56']), receivedBy: c.type === 'PJ' ? r.pick(['Mestre de obras', 'Engenheiro responsável', 'Almoxarife']) : c.name.split(' ')[0] } });
    if (installDone) await db.$transaction((tx) => onInstallationDone(tx, who, order.id));
    const done = await db.salesOrder.findUniqueOrThrow({ where: { id: order.id } });
    await db.salesOrder.update({ where: { id: order.id }, data: { deliveredAt, ...(done.status === 'CONCLUIDO' ? { completedAt: installDone ? addDays(deliveredAt, 4) : deliveredAt } : {}) } });
    await db.finishedGoodMovement.updateMany({ where: { refId: { in: [order.id, dlv?.id ?? ''] } }, data: { createdAt: deliveredAt } });
    return billedNow;
  };

  for (let mi = 0; mi < 12; mi++) {
    const ago = 11 - mi;
    const monthFraction = ago === 0 ? Math.max(0.75, Math.min(1, (today.getUTCDate() - 1) / 30)) : 1;
    const goal = base * (1 + mi * 0.065) * (0.93 + r.next() * 0.14) * monthFraction;
    let billed = 0;
    for (let guard = 0; billed < goal && guard < 40; guard++) {
      const day = ago === 0 ? r.int(1, Math.max(1, today.getUTCDate() - 1)) : r.int(1, 28);
      const issue = monthsAgo(ago, day);
      if (issue > today) continue;
      billed += await makeOrder(issue, mi);
    }
    // orçamentos que não viraram pedido (recusados ou vencidos): conversão realista de ~55–65%
    const lost = Math.round(r.int(3, 6) * scale);
    for (let k = 0; k < lost; k++) {
      const day = ago === 0 ? r.int(1, Math.max(1, today.getUTCDate() - 20)) : r.int(1, 28);
      const issue = monthsAgo(ago, day);
      if (issue > addDays(today, -16)) continue;
      await makeOrder(issue, mi, { target: r.chance(0.55) ? 'ORCAMENTO' : 'RECUSADO', installation: false });
    }
  }

  // carteira em andamento: pedidos recentes em cada etapa, para demonstrar a operação
  const pipeline: { target: Target; installation: boolean; age: [number, number] }[] = [
    { target: 'APROVADO', installation: false, age: [1, 3] },
    { target: 'EM_PRODUCAO', installation: true, age: [3, 8] },
    { target: 'EM_PRODUCAO', installation: false, age: [4, 9] },
    { target: 'PRONTO', installation: false, age: [8, 14] },
    { target: 'PRONTO', installation: true, age: [9, 15] },
    { target: 'PRONTO', installation: false, age: [10, 16] },
    { target: 'ENTREGUE', installation: true, age: [14, 22] },
    { target: 'ENTREGUE', installation: true, age: [15, 24] },
  ];
  for (const p of pipeline.slice(0, Math.max(5, Math.round(pipeline.length * scale)))) {
    await makeOrder(addDays(today, -r.int(p.age[0], p.age[1])), 11, { target: p.target, installation: p.installation });
  }
}

const at = (d: Date, h: number) => {
  const x = new Date(d);
  x.setHours(h, 0, 0, 0);
  return x.toISOString();
};

/** Agenda entregas e instalações em aberto (próximos dias) usando os serviços reais. */
export async function seedFieldServices(db: TenantDb, who: Who, r: Rng) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const drivers = await db.employee.findMany({ where: { role: 'MOTORISTA' } });
  const team = await db.employee.findMany({ where: { role: { in: ['INSTALADOR', 'AJUDANTE'] } } });
  const vehicles = ['Caminhão 3/4 — ABC1D23', 'Caminhonete — QRS4E56'];

  const deliveries = await db.delivery.findMany({ where: { status: { in: ['PENDENTE', 'AGENDADA'] } }, include: { salesOrder: true }, orderBy: { number: 'asc' } });
  let failedDone = false;
  let routeDone = false;
  for (const [k, d] of deliveries.entries()) {
    if (k === deliveries.length - 1 && deliveries.length > 2) continue; // uma fica pendente de agendamento
    const ready = d.salesOrder.status === 'PRONTO';
    if (ready && !failedDone && deliveries.length > 3) {
      // tentativa que falhou ontem
      await updateDelivery(db, who, d.id, { address: d.address, scheduledAt: at(addDays(today, -1), 14), driverId: r.pick(drivers).id, vehicle: vehicles[0], notes: null });
      await changeDeliveryStatus(db, who, d.id, { status: 'FALHOU', notes: 'Cliente ausente no endereço; reagendar por telefone.' });
      failedDone = true;
      continue;
    }
    const day = ready ? addDays(today, routeDone ? r.int(0, 3) : 0) : addDays(today, r.int(2, 12));
    await updateDelivery(db, who, d.id, { address: d.address, scheduledAt: at(day, r.pick([8, 9, 10, 13, 14, 15])), driverId: r.pick(drivers).id, vehicle: r.pick(vehicles), notes: null });
    if (ready && !routeDone) {
      await changeDeliveryStatus(db, who, d.id, { status: 'EM_ROTA' });
      routeDone = true;
    }
  }

  const installs = await db.installation.findMany({ where: { status: { in: ['PENDENTE', 'AGENDADA'] } }, include: { salesOrder: true }, orderBy: { number: 'asc' } });
  let runningDone = false;
  let issueDone = false;
  for (const i of installs) {
    const delivered = i.salesOrder.status === 'ENTREGUE';
    const del = await db.delivery.findFirst({ where: { salesOrderId: i.salesOrderId } });
    const base = delivered ? addDays(today, r.int(0, 4)) : del?.scheduledAt ? addDays(del.scheduledAt, r.int(1, 3)) : addDays(today, r.int(5, 14));
    const crew = [r.pick(team.filter((t) => t.role === 'INSTALADOR')), ...(r.chance(0.6) ? [r.pick(team.filter((t) => t.role === 'AJUDANTE'))] : [])].filter(Boolean);
    let hour = r.pick([8, 13]);
    for (let tries = 0; tries < 6; tries++) {
      try {
        await scheduleInstallation(db, who, i.id, { address: i.address, scheduledAt: at(addDays(base, Math.floor(tries / 2)), hour), durationHours: r.pick([3, 4, 6]), installerIds: crew.map((c) => c.id), notes: null });
        break;
      } catch (e) {
        if (!(e instanceof AppError) || e.code !== 'CONFLITO_AGENDA') throw e;
        hour = hour === 8 ? 13 : 8;
      }
    }
    if (delivered && !runningDone) {
      const cl = (i.checklist as { label: string; done: boolean }[]).map((c, idx) => ({ ...c, done: idx < 2 }));
      await scheduleInstallation(db, who, i.id, { address: i.address, scheduledAt: at(today, 8), durationHours: 6, installerIds: crew.map((c) => c.id), notes: null, ignoreConflicts: true });
      await updateInstallation(db, who, i.id, { status: 'EM_ANDAMENTO', checklist: cl });
      runningDone = true;
    } else if (delivered && !issueDone) {
      await scheduleInstallation(db, who, i.id, { address: i.address, scheduledAt: at(addDays(today, -2), 8), durationHours: 4, installerIds: crew.map((c) => c.id), notes: null, ignoreConflicts: true });
      await updateInstallation(db, who, i.id, { status: 'EM_ANDAMENTO' });
      await updateInstallation(db, who, i.id, { status: 'PENDENCIA', notes: 'Faltou a fechadura do modelo escolhido; retorno após chegada da peça.', checklist: (i.checklist as { label: string; done: boolean }[]).map((c, idx) => ({ ...c, done: idx < 3 })) });
      issueDone = true;
    }
  }
}
