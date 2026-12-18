import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import { guard } from '../context';
import { env } from '../env';
import { badRequest } from '../errors';

const ALLOWED: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
};

export async function uploadRoutes(app: FastifyInstance) {
  app.post('/uploads', { preHandler: guard() }, async (req) => {
    const file = await req.file();
    if (!file) throw badRequest('Nenhum arquivo enviado.');
    const ext = ALLOWED[file.mimetype];
    if (!ext) throw badRequest('Formato não suportado. Envie PNG, JPG, WEBP, GIF ou ICO.');
    const dir = path.join(env.UPLOAD_DIR, req.ctx.tenantId);
    await mkdir(dir, { recursive: true });
    const name = `${randomUUID()}.${ext}`;
    await pipeline(file.file, createWriteStream(path.join(dir, name)));
    if (file.file.truncated) throw badRequest('Arquivo muito grande (máximo 5 MB).');
    return { url: `/uploads/${req.ctx.tenantId}/${name}` };
  });
}
