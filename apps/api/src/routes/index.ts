import type { FastifyInstance } from 'fastify';
import { registryRoutes } from './registry';
import { backupRoutes } from './backup';
import { insightRoutes } from './insights';
import { purchasingRoutes } from './purchasing';

/** Rotas dos módulos de negócio. */
export async function registerModuleRoutes(api: FastifyInstance) {
  await api.register(registryRoutes);
  await api.register(backupRoutes);
  await api.register(insightRoutes);
  await api.register(purchasingRoutes);
}
