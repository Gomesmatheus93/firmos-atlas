import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  type Role,
} from '@atlas/shared';
import { forTenant, prisma } from '../db';
import { env } from '../env';
import { badRequest, unauthorized } from '../errors';
import { guard } from '../context';
import { publicBranding, resolveTenant, tenantConfig } from '../tenants';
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

function userView(u: { id: string; name: string; email: string; role: Role }) {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

export async function authRoutes(app: FastifyInstance) {
  // Marca pública do tenant (tela de login, favicon e título antes de autenticar)
  app.get('/public/tenant', async (req) => {
    const q = req.query as { slug?: string };
    const t = await resolveTenant({ slug: q.slug, host: req.headers['x-forwarded-host']?.toString() ?? req.hostname });
    if (!t) throw badRequest('Nenhuma empresa configurada. Rode o seed ou `pnpm tenant:create`.');
    return publicBranding(t);
  });

  app.post(
    '/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = loginSchema.parse(req.body);
      const tenant = await resolveTenant({ slug: body.tenantSlug, host: req.hostname });
      if (!tenant) throw unauthorized('Empresa não encontrada.');
      const user = await prisma.user.findFirst({
        where: { tenantId: tenant.id, email: body.email, deletedAt: null },
      });
      const ok = user ? await bcrypt.compare(body.password, user.passwordHash) : false;
      if (!user || !ok) throw unauthorized('E-mail ou senha incorretos.');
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
      const tenant = await resolveTenant({ slug: body.tenantSlug, host: req.hostname });
      const user = tenant
        ? await prisma.user.findFirst({ where: { tenantId: tenant.id, email: body.email, deletedAt: null, active: true } })
        : null;
      if (user) {
        const token = randomBytes(32).toString('base64url');
        await prisma.user.update({
          where: { id: user.id },
          data: { resetTokenHash: sha256(token), resetTokenExpiry: new Date(Date.now() + 3600_000) },
        });
        // SIMULADO: em desenvolvimento o link é exibido no console da API (não há envio de e-mail configurado).
        app.log.warn(
          `[RECUPERAÇÃO DE SENHA — e-mail simulado] Para ${user.email}: ${env.PUBLIC_URL}/redefinir-senha?token=${token}&empresa=${tenant!.slug}`,
        );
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
