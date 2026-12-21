import { mkdirSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import fstatic from '@fastify/static';
import { env } from './env';
import { errorHandler } from './errors';
import { authRoutes } from './routes/auth';
import { settingsRoutes } from './routes/settings';
import { uploadRoutes } from './routes/uploads';
import { registerModuleRoutes } from './routes';
import { prisma } from './db';

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? (env.isTest ? false : { level: 'info', transport: undefined }),
    trustProxy: true,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false });
  await app.register(cors, { origin: env.WEB_ORIGIN.split(','), credentials: true });
  await app.register(cookie);
  await app.register(jwt, { secret: env.JWT_SECRET });
  await app.register(rateLimit, { global: false });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  mkdirSync(env.UPLOAD_DIR, { recursive: true });
  await app.register(fstatic, { root: env.UPLOAD_DIR, prefix: '/uploads/', decorateReply: false });

  app.addHook('onClose', async () => prisma.$disconnect());
  app.setErrorHandler(errorHandler);
  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send({ error: { code: 'ROTA_NAO_ENCONTRADA', message: 'Rota não encontrada.' } }),
  );

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true, time: new Date().toISOString() }));
      await api.register(authRoutes);
      await api.register(settingsRoutes);
      await api.register(uploadRoutes);
      await registerModuleRoutes(api);
    },
    { prefix: '/api' },
  );

  return app;
}
