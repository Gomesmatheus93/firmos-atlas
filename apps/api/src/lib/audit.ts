import type { Prisma } from '@prisma/client';
import type { Db } from '../db';
import type { Ctx } from '../context';

export async function audit(
  db: Db,
  ctx: Pick<Ctx, 'tenantId' | 'userId' | 'userName'>,
  action: string,
  entity: string,
  entityId: string | null,
  summary: string,
  data?: Prisma.InputJsonValue,
) {
  await db.auditLog.create({
    data: {
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      userName: ctx.userName,
      action,
      entity,
      entityId,
      summary,
      data,
    },
  });
}
