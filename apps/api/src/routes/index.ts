import type { FastifyInstance } from 'fastify';
import { registryRoutes } from './registry';
import { backupRoutes } from './backup';
import { insightRoutes } from './insights';

/** Rotas dos módulos de negócio. */
export async function registerModuleRoutes(api: FastifyInstance) {
  await api.register(registryRoutes);
  await api.register(backupRoutes);
  await api.register(insightRoutes);
}
