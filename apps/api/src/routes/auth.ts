import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  VERTICAL_GROUPS,
  type Role,
} from '@atlas/shared';
import { forTenant, prisma } from '../db';
import { env } from '../env';
import { AppError, badRequest, conflict, unauthorized } from '../errors';
import { guard } from '../context';
import { findTenantExact, PLATFORM_BRANDING, publicBranding, tenantConfig } from '../tenants';
import { createTenant } from '../services/tenant-bootstrap';
import { getVertical, VERTICALS } from '../verticals';
import { audit } from '../lib/audit';

const REFRESH_COOKIE = 'atlas_rt';
const REFRESH_DAYS = 30;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

async function issueTokens(app: FastifyInstance, reply: FastifyReply, user: { id: string; tenantId: string; role: Role; name: string }) {
  const accessToken = app.jwt.sign(
    { sub: user.id, tid: user.tenantId, role: user.role, name: user.name },
    { expiresIn: '15m' },
  );
  const raw = randomBytes(48).toString('base64url');
  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + REFRESH_DAYS * 864e5) },
  });
  reply.setCookie(REFRESH_COOKIE, raw, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    path: '/api/auth',
    maxAge: REFRESH_DAYS * 86400,
  });
  return accessToken;
}

function userView(u: { id: string; name: string; email: string; role: Role; privateNotesEnabled?: boolean }) {
  return { id: u.id, name: u.name, email: u.email, role: u.role, privateNotesEnabled: !!u.privateNotesEnabled };
}

/** Slug único a partir do nome da empresa (ex.: "Móveis Silva Ltda" → "moveis-silva-ltda"). */
async function uniqueSlug(name: string) {
  const base =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'empresa';
  for (let i = 1; i < 1000; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await prisma.tenant.findUnique({ where: { slug } }))) return slug;
  }
  throw conflict('Não foi possível gerar um endereço para a empresa. Tente outro nome.');
}

export async function authRoutes(app: FastifyInstance) {
  // Marca pública: da empresa (por ?slug= ou domínio próprio) ou, sem empresa identificada, a da plataforma
  app.get('/public/tenant', async (req) => {
    const q = req.query as { slug?: string };
    const t = await findTenantExact({ slug: q.slug, host: req.headers['x-forwarded-host']?.toString() ?? req.hostname });
    return t ? publicBranding(t) : PLATFORM_BRANDING;
  });

  // Nichos disponíveis no cadastro
  app.get('/public/verticals', async () => ({
    groups: VERTICAL_GROUPS,
    verticals: VERTICALS.map((v) => ({ id: v.id, name: v.name, group: v.group, description: v.description, examples: v.examples, icon: v.icon, modules: v.defaultModules, labels: v.labels.modules })),
  }));

  // Cadastro self-service: cria a empresa já configurada para o nicho e entra no sistema
  app.post('/auth/signup', { config: { rateLimit: { max: env.isTest ? 1000 : 5, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const b = signupSchema.parse(req.body);
    const v = VERTICALS.find((x) => x.id === b.vertical);
    if (!v) throw badRequest('Nicho inválido.');
    const slug = await uniqueSlug(b.companyName);
    const tenant = await createTenant({
      slug,
      companyName: b.companyName,
      systemName: b.companyName,
      tagline: getVertical(v.id).name,
      vertical: v.id,
      phone: b.phone || null,
      email: b.email,
      admin: { name: b.name, email: b.email, password: b.password },
      withSuggestedMaterials: true,
    });
    const user = await prisma.user.findFirstOrThrow({ where: { tenantId: tenant.id, email: b.email } });
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const accessToken = await issueTokens(app, reply, user);
    await audit(forTenant(tenant.id), { tenantId: tenant.id, userId: user.id, userName: user.name }, 'create', 'Tenant', tenant.id, `Criou a empresa ${tenant.companyName} (nicho: ${v.name})`);
    return { accessToken, user: userView(user), tenant: tenantConfig(tenant) };
  });

  app.post(
    '/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = loginSchema.parse(req.body);
      // empresa explícita (?empresa= / domínio próprio) ou descoberta pelo e-mail
      const scoped = await findTenantExact({ slug: body.tenantSlug, host: req.headers['x-forwarded-host']?.toString() ?? req.hostname });
      const candidates = await prisma.user.findMany({
        where: { email: body.email, deletedAt: null, ...(scoped ? { tenantId: scoped.id } : {}), tenant: { active: true } },
        include: { tenant: true },
      });
      const matches = [];
      for (const u of candidates) if (await bcrypt.compare(body.password, u.passwordHash)) matches.push(u);
      if (!matches.length) throw unauthorized('E-mail ou senha incorretos.');
      if (matches.length > 1) {
        // a mesma pessoa em mais de uma empresa: o front pergunta qual abrir e reenvia com tenantSlug
        throw new AppError(409, 'ESCOLHER_EMPRESA', 'Você tem acesso a mais de uma empresa. Escolha qual deseja abrir.', {
          tenants: matches.map((m) => ({ slug: m.tenant.slug, name: m.tenant.systemName || m.tenant.companyName, companyName: m.tenant.companyName, logoUrl: m.tenant.logoUrl, primaryColor: m.tenant.primaryColor })),
        });
      }
      const user = matches[0]!;
      const tenant = user.tenant;
      if (!user.active) throw unauthorized('Usuário desativado. Fale com o administrador.');
      await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      const accessToken = await issueTokens(app, reply, user);
      await audit(forTenant(tenant.id), { tenantId: tenant.id, userId: user.id, userName: user.name }, 'login', 'User', user.id, 'Entrou no sistema');
      return { accessToken, user: userView(user), tenant: tenantConfig(tenant) };
    },
  );

  app.post('/auth/refresh', async (req, reply) => {
    const raw = req.cookies[REFRESH_COOKIE];
    if (!raw) throw unauthorized();
    const rt = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(raw) }, include: { user: { include: { tenant: true } } } });
    if (!rt || rt.revokedAt || rt.expiresAt < new Date() || !rt.user.active || rt.user.deletedAt || !rt.user.tenant.active) {
      reply.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
      throw unauthorized();
    }
    // rotação: o token usado é revogado e um novo é emitido
    await prisma.refreshToken.update({ where: { id: rt.id }, data: { revokedAt: new Date() } });
    const accessToken = await issueTokens(app, reply, rt.user);
    return { accessToken, user: userView(rt.user), tenant: tenantConfig(rt.user.tenant) };
  });

  app.post('/auth/logout', async (req, reply) => {
    const raw = req.cookies[REFRESH_COOKIE];
    if (raw) await prisma.refreshToken.updateMany({ where: { tokenHash: sha256(raw) }, data: { revokedAt: new Date() } });
    reply.clearCookie(REFRESH_COOKIE, { path: '/api/auth' });
    return { ok: true };
  });

  app.post(
    '/auth/forgot-password',
    { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } },
    async (req) => {
      const body = forgotPasswordSchema.parse(req.body);
      const scoped = await findTenantExact({ slug: body.tenantSlug, host: req.headers['x-forwarded-host']?.toString() ?? req.hostname });
      // sem empresa identificada: um link para cada empresa em que o e-mail tem acesso
      const users = await prisma.user.findMany({ where: { email: body.email, deletedAt: null, active: true, ...(scoped ? { tenantId: scoped.id } : {}) }, include: { tenant: { select: { slug: true } } } });
      for (const user of users) {
        const token = randomBytes(32).toString('base64url');
        await prisma.user.update({
          where: { id: user.id },
          data: { resetTokenHash: sha256(token), resetTokenExpiry: new Date(Date.now() + 3600_000) },
        });
        // SIMULADO: o link é exibido no console da API (não há envio de e-mail configurado).
        app.log.warn(`[RECUPERAÇÃO DE SENHA — e-mail simulado] Para ${user.email}: ${env.PUBLIC_URL}/redefinir-senha?token=${token}&empresa=${user.tenant.slug}`);
      }
      // resposta igual existindo ou não o e-mail (não revela usuários)
      return { ok: true, message: 'Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.' };
    },
  );

  app.post('/auth/reset-password', async (req) => {
    const body = resetPasswordSchema.parse(req.body);
    const user = await prisma.user.findFirst({
      where: { resetTokenHash: sha256(body.token), resetTokenExpiry: { gt: new Date() } },
    });
    if (!user) throw badRequest('Link de redefinição inválido ou expirado. Solicite um novo.');
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(body.password, 10), resetTokenHash: null, resetTokenExpiry: null },
    });
    await prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    return { ok: true };
  });

  app.get('/auth/me', { preHandler: guard() }, async (req) => {
    const user = await req.ctx.db.user.findUniqueOrThrow({ where: { id: req.ctx.userId } });
    return { user: userView(user), tenant: tenantConfig(req.ctx.tenant) };
  });

  app.post('/auth/change-password', { preHandler: guard() }, async (req) => {
    const body = changePasswordSchema.parse(req.body);
    const user = await req.ctx.db.user.findUniqueOrThrow({ where: { id: req.ctx.userId } });
    if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) throw badRequest('Senha atual incorreta.');
    await req.ctx.db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(body.newPassword, 10) } });
    return { ok: true };
  });
}
