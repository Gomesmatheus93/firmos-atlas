import type { FastifyInstance } from 'fastify';
import { guard } from '../context';
import { audit } from '../lib/audit';

/** Exportação de todos os dados do tenant (JSON). Senhas e tokens não são exportados. */
export async function backupRoutes(app: FastifyInstance) {
  app.get('/backup/export', { preHandler: guard('configuracoes', 'write') }, async (req) => {
    const db = req.ctx.db;
    const [users, suppliers, materials, purchases, rawStocks, rawMovements, products, productionOrders, fgStocks, fgMovements, customers, orders, deliveries, installations, employees, accounts, categories, titles, payments] =
      await Promise.all([
        db.user.findMany({ select: { id: true, name: true, email: true, role: true, active: true, createdAt: true } }),
        db.supplier.findMany(),
        db.material.findMany(),
        db.purchase.findMany({ include: { items: true } }),
        db.rawMaterialStock.findMany(),
        db.rawMaterialMovement.findMany(),
        db.product.findMany({ include: { bom: true } }),
        db.productionOrder.findMany({ include: { steps: true, losses: true } }),
        db.finishedGoodStock.findMany(),
        db.finishedGoodMovement.findMany(),
        db.customer.findMany({ include: { addresses: true } }),
        db.salesOrder.findMany({ include: { items: true } }),
        db.delivery.findMany(),
        db.installation.findMany({ include: { installers: { select: { id: true } } } }),
        db.employee.findMany(),
        db.financialAccount.findMany(),
        db.financialCategory.findMany(),
        db.financialTitle.findMany(),
        db.payment.findMany(),
      ]);
    await audit(db, req.ctx, 'export', 'Tenant', req.ctx.tenantId, 'Exportou o backup de dados');
    const { id, slug, companyName } = req.ctx.tenant;
    return {
      exportedAt: new Date().toISOString(),
      tenant: { id, slug, companyName },
      data: { users, suppliers, materials, purchases, rawStocks, rawMovements, products, productionOrders, fgStocks, fgMovements, customers, orders, deliveries, installations, employees, accounts, categories, titles, payments },
    };
  });
}
