import { Prisma, PrismaClient } from '@prisma/client';

// Decimal → number na serialização JSON (valores monetários e volumes chegam como número no frontend).
(Prisma.Decimal.prototype as unknown as { toJSON: () => number }).toJSON = function (this: Prisma.Decimal) {
  return this.toNumber();
};

export const prisma = new PrismaClient({
  log: process.env.PRISMA_LOG ? ['query', 'warn', 'error'] : ['warn', 'error'],
});

/** Modelos que NÃO são isolados por tenant. */
const GLOBAL_MODELS = new Set(['Tenant', 'RefreshToken']);

const WHERE_OPS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'upsert',
]);

/**
 * Cliente Prisma com isolamento de tenant: injeta `tenantId` no WHERE de toda
 * leitura/alteração e força o `tenantId` em toda criação. Mesmo que uma rota
 * esqueça o filtro, um tenant nunca enxerga ou altera dados de outro.
 */
function buildTenantClient(tenantId: string) {
  return prisma.$extends({
    name: 'tenant-isolation',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (GLOBAL_MODELS.has(model)) return query(args);
          const a = (args ?? {}) as Record<string, unknown>;
          if (WHERE_OPS.has(operation)) {
            a.where = { ...((a.where as object) ?? {}), tenantId };
          }
          if (operation === 'create') {
            a.data = { ...(a.data as object), tenantId };
          } else if (operation === 'createMany' || operation === 'createManyAndReturn') {
            const data = a.data as object | object[];
            a.data = Array.isArray(data) ? data.map((d) => ({ ...d, tenantId })) : { ...data, tenantId };
          } else if (operation === 'upsert') {
            a.create = { ...(a.create as object), tenantId };
          }
          return query(a as typeof args);
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof buildTenantClient>;
export type Tx = Parameters<Parameters<TenantDb['$transaction']>[0]>[0];
/** Aceita tanto o cliente do tenant quanto uma transação aberta nele. */
export type Db = TenantDb | Tx;

const cache = new Map<string, TenantDb>();
export function forTenant(tenantId: string): TenantDb {
  let c = cache.get(tenantId);
  if (!c) {
    c = buildTenantClient(tenantId);
    cache.set(tenantId, c);
  }
  return c;
}

export const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
export { Prisma };
