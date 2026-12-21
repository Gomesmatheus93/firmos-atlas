import type { Prisma } from '@prisma/client';
import type { DeliveryStatus, InstallationStatus } from '@atlas/shared';
import type { Db, TenantDb } from '../db';
import { AppError, businessRule, notFound } from '../errors';
import { audit } from '../lib/audit';
import { nextNumber } from '../lib/sequence';
import { getVertical } from '../verticals';
import { markOrderDelivered, onInstallationDone } from './sales';
import { assertRefs } from '../lib/refs';

type Who = { tenantId: string; userId: string; userName: string };

const DELIVERY_FLOW: Record<DeliveryStatus, DeliveryStatus[]> = {
  PENDENTE: ['AGENDADA', 'EM_ROTA', 'ENTREGUE'],
  AGENDADA: ['EM_ROTA', 'ENTREGUE', 'FALHOU', 'REAGENDADA'],
  REAGENDADA: ['EM_ROTA', 'ENTREGUE', 'FALHOU', 'REAGENDADA'],
  EM_ROTA: ['ENTREGUE', 'FALHOU'],
  FALHOU: ['REAGENDADA'],
  ENTREGUE: [],
  CANCELADA: [],
};

export const parseDateTime = (v: string | null | undefined) => (v ? new Date(v.length === 10 ? `${v}T08:00:00` : v) : null);

/** Cria uma entrega manual para um pedido aprovado que ainda não tem entrega ativa. */
export async function createDelivery(db: TenantDb, who: Who, b: { salesOrderId: string; address: string; scheduledAt?: string | null; driverId?: string | null; vehicle?: string | null; notes?: string | null }) {
  await assertRefs(db, [{ model: 'employee', ids: b.driverId, label: 'Motorista' }]);
  return db.$transaction(async (tx) => {
    const o = await tx.salesOrder.findFirst({ where: { id: b.salesOrderId, deletedAt: null }, include: { deliveries: true } });
    if (!o) throw notFound('Pedido');
    if (!['APROVADO', 'EM_PRODUCAO', 'PRONTO'].includes(o.status)) throw businessRule('Só é possível agendar entrega de pedidos aprovados que ainda não foram entregues.');
    if (o.deliveries.some((d) => !['CANCELADA', 'FALHOU'].includes(d.status))) throw businessRule(`O pedido nº ${o.number} já tem uma entrega em aberto.`);
    const at = parseDateTime(b.scheduledAt);
    const d = await tx.delivery.create({
      data: { tenantId: who.tenantId, number: await nextNumber(tx, who.tenantId, 'delivery'), salesOrderId: o.id, address: b.address, scheduledAt: at, driverId: b.driverId || null, vehicle: b.vehicle || null, notes: b.notes || null, status: at ? 'AGENDADA' : 'PENDENTE' },
    });
    if (!o.hasDelivery) await tx.salesOrder.update({ where: { id: o.id }, data: { hasDelivery: true } });
    await audit(tx, who, 'create', 'Delivery', d.id, `Criou a entrega nº ${d.number} do pedido nº ${o.number}`);
    return d;
  });
}

export async function updateDelivery(db: TenantDb, who: Who, id: string, b: { address: string; scheduledAt?: string | null; driverId?: string | null; vehicle?: string | null; notes?: string | null }) {
  const d = await db.delivery.findFirst({ where: { id } });
  if (!d) throw notFound('Entrega');
  if (['ENTREGUE', 'CANCELADA'].includes(d.status)) throw businessRule('Entregas concluídas ou canceladas não podem ser alteradas.');
  await assertRefs(db, [{ model: 'employee', ids: b.driverId, label: 'Motorista' }]);
  const at = parseDateTime(b.scheduledAt);
  const status = d.status === 'PENDENTE' && at ? 'AGENDADA' : d.status === 'AGENDADA' && !at ? 'PENDENTE' : d.status;
  const r = await db.delivery.update({ where: { id }, data: { address: b.address, scheduledAt: at, driverId: b.driverId || null, vehicle: b.vehicle || null, notes: b.notes || null, status } });
  await audit(db, who, 'update', 'Delivery', id, `Atualizou a entrega nº ${d.number}${at ? ` (agendada para ${at.toLocaleDateString('pt-BR')})` : ''}`);
  return r;
}

/**
 * Muda o status da entrega. ENTREGUE dá baixa nas reservas do pedido
 * (estoque de acabados) e atualiza o pedido; exige o pedido PRONTO.
 */
export async function changeDeliveryStatus(db: TenantDb, who: Who, id: string, b: { status: DeliveryStatus; scheduledAt?: string | null; receivedBy?: string | null; proofPhotoUrl?: string | null; notes?: string | null }) {
  return db.$transaction(async (tx) => {
    const d = await tx.delivery.findFirst({ where: { id }, include: { salesOrder: true } });
    if (!d) throw notFound('Entrega');
    if (!DELIVERY_FLOW[d.status].includes(b.status)) throw businessRule(`Não é possível passar a entrega de "${d.status}" para "${b.status}".`);
    const o = d.salesOrder;
    if ((b.status === 'EM_ROTA' || b.status === 'ENTREGUE') && o.status !== 'PRONTO' && o.status !== 'ENTREGUE') {
      throw businessRule(`O pedido nº ${o.number} ainda não está pronto: aguarde a conclusão da produção (todos os itens precisam estar reservados no estoque).`);
    }
    const data: Prisma.DeliveryUpdateInput = { status: b.status };
    if (b.notes) data.notes = d.notes ? `${d.notes}\n${b.notes}` : b.notes;
    if (b.status === 'REAGENDADA') {
      const at = parseDateTime(b.scheduledAt);
      if (!at) throw new AppError(400, 'VALIDACAO', 'Informe a nova data.', { fields: { scheduledAt: 'Informe a nova data' } });
      data.scheduledAt = at;
    }
    if (b.status === 'ENTREGUE') {
      data.deliveredAt = new Date();
      data.receivedBy = b.receivedBy ?? null;
      data.proofPhotoUrl = b.proofPhotoUrl ?? null;
    }
    const r = await tx.delivery.update({ where: { id }, data });
    if (b.status === 'ENTREGUE') await markOrderDelivered(tx, who, o.id, { refType: 'DELIVERY', refId: d.id });
    const labels: Record<string, string> = { EM_ROTA: 'saiu para entrega', ENTREGUE: `entregue (recebido por ${b.receivedBy})`, FALHOU: 'não realizada', REAGENDADA: 'reagendada', AGENDADA: 'agendada' };
    await audit(tx, who, 'status', 'Delivery', id, `Entrega nº ${d.number} do pedido nº ${o.number}: ${labels[b.status] ?? b.status}`);
    return r;
  });
}

// ───────── Instalações ─────────

export interface ScheduleConflict { id: string; number: number; scheduledAt: Date; durationHours: number; installers: string[]; customer: string }

/** Instalações (não canceladas/concluídas) que se sobrepõem no tempo e compartilham instalador. */
export async function findConflicts(db: Db, at: Date | null, durationHours: number, installerIds: string[], excludeId?: string): Promise<ScheduleConflict[]> {
  if (!at || !installerIds.length) return [];
  const end = new Date(at.getTime() + durationHours * 36e5);
  const dayStart = new Date(at.getTime() - 3 * 864e5);
  const rows = await db.installation.findMany({
    where: {
      id: excludeId ? { not: excludeId } : undefined,
      status: { notIn: ['CANCELADA', 'CONCLUIDA'] },
      scheduledAt: { gte: dayStart, lt: end },
      installers: { some: { id: { in: installerIds } } },
    },
    include: { installers: { select: { id: true, name: true } }, salesOrder: { select: { customer: { select: { name: true } } } } },
  });
  return rows
    .filter((r) => r.scheduledAt && new Date(r.scheduledAt.getTime() + r.durationHours.toNumber() * 36e5) > at)
    .map((r) => ({
      id: r.id,
      number: r.number,
      scheduledAt: r.scheduledAt!,
      durationHours: r.durationHours.toNumber(),
      installers: r.installers.filter((i) => installerIds.includes(i.id)).map((i) => i.name),
      customer: r.salesOrder.customer.name,
    }));
}

function conflictError(conflicts: ScheduleConflict[]) {
  const names = [...new Set(conflicts.flatMap((c) => c.installers))].join(', ');
  return new AppError(409, 'CONFLITO_AGENDA', `Conflito de agenda: ${names} já ${conflicts.length > 1 ? 'têm instalações' : 'tem instalação'} nesse horário.`, { conflicts });
}

export async function createInstallation(db: TenantDb, who: Who & { vertical?: string }, b: { salesOrderId: string; address: string; scheduledAt?: string | null; durationHours: number; installerIds: string[]; notes?: string | null; ignoreConflicts?: boolean }) {
  await assertRefs(db, [{ model: 'employee', ids: b.installerIds, label: 'Instalador' }]);
  return db.$transaction(async (tx) => {
    const o = await tx.salesOrder.findFirst({ where: { id: b.salesOrderId, deletedAt: null }, include: { installations: true } });
    if (!o) throw notFound('Pedido');
    if (!['APROVADO', 'EM_PRODUCAO', 'PRONTO', 'ENTREGUE'].includes(o.status)) throw businessRule('Só é possível agendar instalação de pedidos aprovados e não concluídos.');
    if (o.installations.some((i) => !['CANCELADA', 'CONCLUIDA'].includes(i.status))) throw businessRule(`O pedido nº ${o.number} já tem uma instalação em aberto.`);
    const at = parseDateTime(b.scheduledAt);
    if (!b.ignoreConflicts) {
      const c = await findConflicts(tx, at, b.durationHours, b.installerIds);
      if (c.length) throw conflictError(c);
    }
    const i = await tx.installation.create({
      data: {
        tenantId: who.tenantId,
        number: await nextNumber(tx, who.tenantId, 'installation'),
        salesOrderId: o.id,
        address: b.address,
        scheduledAt: at,
        durationHours: b.durationHours,
        status: at ? 'AGENDADA' : 'PENDENTE',
        notes: b.notes || null,
        checklist: getVertical(who.vertical).installationChecklist.map((label) => ({ label, done: false })),
        installers: { connect: b.installerIds.map((id) => ({ id })) },
      },
    });
    if (!o.hasInstallation) await tx.salesOrder.update({ where: { id: o.id }, data: { hasInstallation: true } });
    await audit(tx, who, 'create', 'Installation', i.id, `Criou a instalação nº ${i.number} do pedido nº ${o.number}`);
    return i;
  });
}

export async function scheduleInstallation(db: TenantDb, who: Who, id: string, b: { address: string; scheduledAt?: string | null; durationHours: number; installerIds: string[]; notes?: string | null; checklist?: { label: string; done: boolean }[]; ignoreConflicts?: boolean }) {
  await assertRefs(db, [{ model: 'employee', ids: b.installerIds, label: 'Instalador' }]);
  return db.$transaction(async (tx) => {
    const i = await tx.installation.findFirst({ where: { id } });
    if (!i) throw notFound('Instalação');
    if (['CONCLUIDA', 'CANCELADA'].includes(i.status)) throw businessRule('Instalações concluídas ou canceladas não podem ser alteradas.');
    const at = parseDateTime(b.scheduledAt);
    if (!b.ignoreConflicts) {
      const c = await findConflicts(tx, at, b.durationHours, b.installerIds, id);
      if (c.length) throw conflictError(c);
    }
    const status: InstallationStatus = (i.status === 'PENDENTE' || i.status === 'PENDENCIA') && at ? 'AGENDADA' : i.status === 'AGENDADA' && !at ? 'PENDENTE' : i.status;
    const r = await tx.installation.update({
      where: { id },
      data: { address: b.address, scheduledAt: at, durationHours: b.durationHours, notes: b.notes || null, status, installers: { set: b.installerIds.map((x) => ({ id: x })) }, ...(b.checklist ? { checklist: b.checklist } : {}) },
    });
    await audit(tx, who, 'update', 'Installation', id, `Atualizou a instalação nº ${i.number}${at ? ` (agendada para ${at.toLocaleDateString('pt-BR')})` : ''}`);
    return r;
  });
}

const INSTALL_FLOW: Record<InstallationStatus, InstallationStatus[]> = {
  PENDENTE: ['AGENDADA', 'EM_ANDAMENTO'],
  AGENDADA: ['EM_ANDAMENTO'],
  EM_ANDAMENTO: ['CONCLUIDA', 'PENDENCIA'],
  PENDENCIA: ['EM_ANDAMENTO', 'CONCLUIDA'],
  CONCLUIDA: [],
  CANCELADA: [],
};

/** Atualiza checklist/fotos/aceite e, opcionalmente, o status da instalação. */
export async function updateInstallation(
  db: TenantDb,
  who: Who,
  id: string,
  b: { status?: InstallationStatus; checklist?: { label: string; done: boolean }[]; photosBefore?: string[]; photosAfter?: string[]; customerAccepted?: boolean; acceptedByName?: string | null; notes?: string | null },
) {
  return db.$transaction(async (tx) => {
    const i = await tx.installation.findFirst({ where: { id }, include: { salesOrder: true } });
    if (!i) throw notFound('Instalação');
    if (['CONCLUIDA', 'CANCELADA'].includes(i.status)) throw businessRule('Esta instalação já foi encerrada.');
    const checklist = b.checklist ?? (i.checklist as { label: string; done: boolean }[]);
    const accepted = b.customerAccepted ?? i.customerAccepted;
    const acceptedBy = b.acceptedByName !== undefined ? b.acceptedByName : i.acceptedByName;
    const data: Prisma.InstallationUpdateInput = {
      checklist,
      ...(b.photosBefore ? { photosBefore: b.photosBefore } : {}),
      ...(b.photosAfter ? { photosAfter: b.photosAfter } : {}),
      customerAccepted: accepted,
      acceptedByName: acceptedBy || null,
      acceptedAt: accepted && !i.customerAccepted ? new Date() : accepted ? i.acceptedAt : null,
      ...(b.notes !== undefined ? { notes: b.notes || null } : {}),
    };
    const o = i.salesOrder;
    if (b.status && b.status !== i.status) {
      if (!INSTALL_FLOW[i.status].includes(b.status)) throw businessRule(`Não é possível passar a instalação de "${i.status}" para "${b.status}".`);
      if (b.status === 'CONCLUIDA') {
        const pending = checklist.filter((c) => !c.done);
        if (pending.length) throw businessRule(`Conclua o checklist antes de finalizar (faltam: ${pending.map((p) => p.label).join(', ')}). Se algo ficou para depois, registre como pendência.`);
        if (!accepted || !acceptedBy) throw businessRule('Registre o aceite do cliente (nome de quem aprovou o serviço) para concluir.');
        if (o.hasDelivery && !['ENTREGUE', 'CONCLUIDO'].includes(o.status)) throw businessRule(`A entrega do pedido nº ${o.number} ainda não foi confirmada.`);
        if (!o.hasDelivery && o.status !== 'PRONTO' && o.status !== 'ENTREGUE' && o.status !== 'CONCLUIDO') throw businessRule(`O pedido nº ${o.number} ainda não está pronto para instalação.`);
        data.completedAt = new Date();
      }
      const goodsOnSite = o.hasDelivery ? ['ENTREGUE', 'CONCLUIDO'].includes(o.status) : ['PRONTO', 'ENTREGUE', 'CONCLUIDO'].includes(o.status);
      if (b.status === 'EM_ANDAMENTO' && !goodsOnSite) throw businessRule(o.hasDelivery ? `A entrega do pedido nº ${o.number} ainda não foi confirmada.` : `O pedido nº ${o.number} ainda não está pronto.`);
      if (b.status === 'PENDENCIA' && !b.notes && !i.notes) throw businessRule('Descreva a pendência nas observações.');
      data.status = b.status;
    }
    const r = await tx.installation.update({ where: { id }, data });
    if (data.status === 'CONCLUIDA') {
      // sem entrega separada: a equipe leva os itens, então a instalação dá baixa no pedido
      if (!o.hasDelivery && o.status === 'PRONTO') await markOrderDelivered(tx, who, o.id, { refType: 'INSTALLATION', refId: i.id });
      else await onInstallationDone(tx, who, o.id);
    }
    if (data.status) {
      const labels: Record<string, string> = { EM_ANDAMENTO: 'iniciada', CONCLUIDA: `concluída (aceite de ${acceptedBy})`, PENDENCIA: 'com pendência', AGENDADA: 'agendada' };
      await audit(tx, who, 'status', 'Installation', id, `Instalação nº ${i.number} do pedido nº ${o.number}: ${labels[data.status as string] ?? data.status}`);
    }
    return r;
  });
}
