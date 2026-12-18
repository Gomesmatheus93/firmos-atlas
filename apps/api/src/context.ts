import type { Tenant } from '@prisma/client';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { can, MODULE_KEYS, type Access, type ModuleKey, type Resource, type Role } from '@atlas/shared';
import { forTenant, type TenantDb } from './db';
import { forbidden, unauthorized } from './errors';
import { getTenantById, tenantModules } from './tenants';

export interface Ctx {
  tenantId: string;
  tenant: Tenant;
  userId: string;
  userName: string;
  role: Role;
  db: TenantDb;
}

export interface AccessTokenPayload {
  sub: string;
  tid: string;
  role: Role;
  name: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    ctx: Ctx;
  }
}
declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AccessTokenPayload;
    user: AccessTokenPayload;
  }
}

export async function authenticate(req: FastifyRequest) {
  if (req.ctx) return;
  try {
    await req.jwtVerify();
  } catch {
    throw unauthorized();
  }
  const p = req.user;
  const tenant = await getTenantById(p.tid);
  if (!tenant || !tenant.active) throw unauthorized('Empresa inativa ou não encontrada.');
  req.ctx = { tenantId: tenant.id, tenant, userId: p.sub, userName: p.name, role: p.role, db: forTenant(tenant.id) };
}

/** Guard de rota: autenticação + permissão do perfil + módulo ativo no tenant. */
export function guard(resource?: Resource, access: Access = 'read') {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    await authenticate(req);
    if (!resource) return;
    if (!can(req.ctx.role, resource, access)) throw forbidden();
    if ((MODULE_KEYS as readonly string[]).includes(resource)) {
      const mods = tenantModules(req.ctx.tenant);
      if (!mods[resource as ModuleKey]) throw forbidden('Este módulo está desativado para a sua empresa.');
    }
  };
}

/** Guard que aceita QUALQUER um dos recursos (ex.: entregas podem ser lidas por vendas ou entregas). */
export function guardAny(resources: Resource[], access: Access = 'read') {
  return async (req: FastifyRequest) => {
    await authenticate(req);
    if (!resources.some((r) => can(req.ctx.role, r, access))) throw forbidden();
  };
}
