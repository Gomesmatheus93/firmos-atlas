import { existsSync, mkdirSync } from 'node:fs';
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
  // Deploy em um único container: a API também entrega o frontend compilado (SPA).
  const serveWeb = !!env.WEB_DIST && existsSync(`${env.WEB_DIST}/index.html`);
  if (serveWeb) {
    await app.register(fstatic, {
      root: env.WEB_DIST,
      prefix: '/',
      index: false,
      // "/" é diretório: sem isto o @fastify/static responde 403 em vez de cair no index.html
      allowedPath: (pathName) => pathName !== '/',
      setHeaders: (res, filePath) => {
        // arquivos com hash no nome podem ficar em cache para sempre; o resto é revalidado
        res.setHeader('Cache-Control', filePath.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
  }

  app.setNotFoundHandler((req, reply) => {
    // /api, /uploads e arquivos estáticos ausentes (/assets/x.js) respondem 404 de verdade
    const isApi = req.url.startsWith('/api') || req.url.startsWith('/uploads') || req.url.startsWith('/assets/');
    // rotas do React (ex.: /vendas, /login): devolve o index.html para o roteador do navegador
    if (serveWeb && !isApi && (req.method === 'GET' || req.method === 'HEAD')) {
      return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    }
    return reply.status(404).send({ error: { code: 'ROTA_NAO_ENCONTRADA', message: 'Rota não encontrada.' } });
  });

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
