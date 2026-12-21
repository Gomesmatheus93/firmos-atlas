import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import type { Prisma } from '@prisma/client';
import { brandingSchema, companySchema, modulesSchema, tenantSettingsSchema, userSchema } from '@atlas/shared';
import { prisma } from '../db';
import { guard } from '../context';
import { badRequest, notFound } from '../errors';
import { invalidateTenant, tenantConfig } from '../tenants';
import { audit } from '../lib/audit';
import { contains, pageArgs, parseList } from '../lib/http';

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/tenant', { preHandler: guard() }, async (req) => tenantConfig(req.ctx.tenant));

  async function updateTenant(req: { ctx: import('../context').Ctx }, data: Prisma.TenantUpdateInput, summary: string) {
    const t = await prisma.tenant.update({ where: { id: req.ctx.tenantId }, data });
    invalidateTenant(t.id);
    req.ctx.tenant = t;
    await audit(req.ctx.db, req.ctx, 'update', 'Tenant', t.id, summary);
    return tenantConfig(t);
  }

  app.put('/tenant/branding', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const b = brandingSchema.parse(req.body);
    return updateTenant(req, { ...b, tagline: b.tagline || null }, 'Alterou marca e aparência');
  });

  app.put('/tenant/company', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const c = companySchema.parse(req.body);
    return updateTenant(req, { ...c, email: c.email || null }, 'Alterou dados da empresa');
  });

  app.put('/tenant/modules', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const m = modulesSchema.parse(req.body);
    return updateTenant(req, { modules: m }, 'Alterou módulos ativos');
  });

  app.put('/tenant/settings', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const s = tenantSettingsSchema.parse(req.body);
    return updateTenant(req, { settings: s }, 'Alterou preferências (categorias, unidades, pagamentos, numeração)');
  });

  // ── Usuários e perfis ──
  app.get('/users', { preHandler: guard('usuarios') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(q.q ? { OR: [{ name: contains(q.q) }, { email: contains(q.q) }] } : {}),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.user.findMany({
        where,
        orderBy: { name: 'asc' },
        ...pageArgs(q),
        select: { id: true, name: true, email: true, role: true, active: true, privateNotesEnabled: true, lastLoginAt: true, createdAt: true },
      }),
      req.ctx.db.user.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });

  // lista enxuta (para selects como "vendedor") — qualquer usuário autenticado
  app.get('/users/options', { preHandler: guard() }, async (req) =>
    req.ctx.db.user.findMany({ where: { deletedAt: null, active: true }, select: { id: true, name: true, role: true }, orderBy: { name: 'asc' } }),
  );

  app.post('/users', { preHandler: guard('usuarios', 'write') }, async (req) => {
    const b = userSchema.parse(req.body);
    if (!b.password) throw badRequest('Defina uma senha inicial para o usuário.');
    const u = await req.ctx.db.user.create({
      data: { tenantId: req.ctx.tenantId, name: b.name, email: b.email, role: b.role, active: b.active, privateNotesEnabled: b.privateNotesEnabled, passwordHash: await bcrypt.hash(b.password, 10) },
    });
    await audit(req.ctx.db, req.ctx, 'create', 'User', u.id, `Criou o usuário ${u.name} (${u.role})`);
    return { id: u.id };
  });

  app.put('/users/:id', { preHandler: guard('usuarios', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    const b = userSchema.parse(req.body);
    if (id === req.ctx.userId && (b.role !== 'ADMIN' || !b.active)) {
      throw badRequest('Você não pode remover o próprio acesso de administrador.');
    }
    const before = await req.ctx.db.user.findFirst({ where: { id, deletedAt: null }, select: { privateNotesEnabled: true } });
    const u = await req.ctx.db.user.update({
      where: { id },
      data: {
        name: b.name,
        email: b.email,
        role: b.role,
        active: b.active,
        privateNotesEnabled: b.privateNotesEnabled,
        ...(b.password ? { passwordHash: await bcrypt.hash(b.password, 10) } : {}),
      },
    });
    const prev = before?.privateNotesEnabled;
    if (prev !== undefined && prev !== b.privateNotesEnabled) {
      await audit(req.ctx.db, req.ctx, 'update', 'User', u.id, `${b.privateNotesEnabled ? 'Liberou' : 'Bloqueou'} o bloco de notas privado de ${u.name}`);
    }
    if (!b.active) await prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'update', 'User', u.id, `Alterou o usuário ${u.name}`);
    return { id: u.id };
  });

  app.delete('/users/:id', { preHandler: guard('usuarios', 'write') }, async (req) => {
    const { id } = req.params as { id: string };
    if (id === req.ctx.userId) throw badRequest('Você não pode excluir o próprio usuário.');
    const u = await req.ctx.db.user.findFirst({ where: { id, deletedAt: null } });
    if (!u) throw notFound('Usuário');
    await req.ctx.db.user.update({ where: { id }, data: { deletedAt: new Date(), active: false, email: `${u.email}#excluido-${Date.now()}` } });
    await prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(req.ctx.db, req.ctx, 'delete', 'User', id, `Excluiu o usuário ${u.name}`);
    return { ok: true };
  });

  // ── Auditoria ──
  app.get('/audit', { preHandler: guard('auditoria') }, async (req) => {
    const q = parseList(req.query);
    const where: Prisma.AuditLogWhereInput = {
      ...(q.f.entity ? { entity: q.f.entity } : {}),
      ...(q.f.entityId ? { entityId: q.f.entityId } : {}),
      ...(q.q ? { OR: [{ summary: contains(q.q) }, { userName: contains(q.q) }] } : {}),
    };
    const [data, total] = await Promise.all([
      req.ctx.db.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      req.ctx.db.auditLog.count({ where }),
    ]);
    return { data, total, page: q.page, pageSize: q.pageSize };
  });
}
