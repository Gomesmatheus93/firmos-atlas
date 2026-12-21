import type { FastifyInstance } from 'fastify';
import { registryRoutes } from './registry';
import { backupRoutes } from './backup';
import { insightRoutes } from './insights';
import { purchasingRoutes } from './purchasing';
import { catalogRoutes } from './catalog';
import { productionRoutes } from './production';
import { salesRoutes } from './sales';
import { servicesRoutes } from './services';
import { financeRoutes } from './finance';
import { reportsRoutes } from './reports';
import { privateNotesRoutes } from './private-notes';

/** Rotas dos módulos de negócio. */
export async function registerModuleRoutes(api: FastifyInstance) {
  await api.register(registryRoutes);
  await api.register(backupRoutes);
  await api.register(insightRoutes);
  await api.register(purchasingRoutes);
  await api.register(catalogRoutes);
  await api.register(productionRoutes);
  await api.register(salesRoutes);
  await api.register(servicesRoutes);
  await api.register(financeRoutes);
  await api.register(reportsRoutes);
  await api.register(privateNotesRoutes);
}
