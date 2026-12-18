import type { FastifyInstance } from 'fastify';
import { guard } from '../context';

/** Alertas, busca global e dashboard (completados na fase 7). */
export async function insightRoutes(app: FastifyInstance) {
  app.get('/alerts', { preHandler: guard() }, async () => ({ counts: {}, items: [] }));
  app.get('/search', { preHandler: guard() }, async () => []);
}
