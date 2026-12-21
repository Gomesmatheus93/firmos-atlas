import type { FastifyInstance, FastifyRequest } from 'fastify';
import bcrypt from 'bcryptjs';
import { hasPrivateNotes, noteVaultResetSchema, noteVaultRekeySchema, noteVaultSchema, privateNoteSchema } from '@atlas/shared';
import { guard } from '../context';
import { badRequest, conflict, forbidden, notFound } from '../errors';
import { audit } from '../lib/audit';

/**
 * Bloco de notas privado.
 *
 * O título e o texto das notas são cifrados no navegador (AES-GCM, chave derivada da senha do
 * cofre com PBKDF2). O servidor guarda só o conteúdo cifrado e nunca recebe a senha do cofre:
 * nem administradores nem quem tiver acesso ao banco conseguem ler as notas.
 *
 * Disponível para os usuários com perfil Administrador. Cada um tem o próprio cofre: as notas
 * não são compartilhadas, nem entre administradores. A auditoria registra as ações, nunca o conteúdo.
 */
export async function privateNotesRoutes(app: FastifyInstance) {
  /** Só administradores (perfil conferido no banco, não só no token). */
  async function ensureEnabled(req: FastifyRequest) {
    const u = await req.ctx.db.user.findFirst({ where: { id: req.ctx.userId, deletedAt: null, active: true }, select: { role: true } });
    if (!hasPrivateNotes(u?.role)) throw forbidden('O bloco de notas privado é exclusivo do administrador da empresa.');
  }

  app.get('/private-notes/vault', { preHandler: guard() }, async (req) => {
    await ensureEnabled(req);
    const v = await req.ctx.db.noteVault.findFirst({ where: { userId: req.ctx.userId } });
    return v ? { exists: true, salt: v.salt, iterations: v.iterations, verifier: v.verifier } : { exists: false };
  });

  app.post('/private-notes/vault', { preHandler: guard(), config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    await ensureEnabled(req);
    const b = noteVaultSchema.parse(req.body);
    const exists = await req.ctx.db.noteVault.findFirst({ where: { userId: req.ctx.userId }, select: { id: true } });
    if (exists) throw conflict('O bloco de notas já tem senha. Para trocá-la, use "Alterar senha".');
    await req.ctx.db.noteVault.create({ data: { tenantId: req.ctx.tenantId, userId: req.ctx.userId, ...b } });
    await audit(req.ctx.db, req.ctx, 'create', 'NoteVault', req.ctx.userId, 'Criou a senha do bloco de notas privado');
    return { ok: true };
  });

  /** Troca a senha do cofre: o navegador já mandou todas as notas recifradas com a chave nova. */
  app.put('/private-notes/vault', { preHandler: guard() }, async (req) => {
    await ensureEnabled(req);
    const b = noteVaultRekeySchema.parse(req.body);
    const db = req.ctx.db;
    const current = await db.privateNote.findMany({ where: { userId: req.ctx.userId }, select: { id: true } });
    const sent = new Set(b.notes.map((n) => n.id));
    // todas as notas precisam ser recifradas juntas; senão alguma ficaria ilegível com a senha nova
    if (current.length !== sent.size || current.some((n) => !sent.has(n.id))) {
      throw badRequest('As notas mudaram durante a troca de senha. Recarregue a página e tente de novo.');
    }
    await db.$transaction(async (tx) => {
      await tx.noteVault.update({ where: { userId: req.ctx.userId }, data: { salt: b.salt, iterations: b.iterations, verifier: b.verifier } });
      for (const n of b.notes) await tx.privateNote.update({ where: { id: n.id, userId: req.ctx.userId }, data: { ciphertext: n.ciphertext } });
    });
    await audit(db, req.ctx, 'update', 'NoteVault', req.ctx.userId, 'Alterou a senha do bloco de notas privado');
    return { ok: true };
  });

  /** Esqueceu a senha do cofre: apaga cofre e notas (irrecuperáveis). Exige a senha da conta. */
  app.post('/private-notes/vault/reset', { preHandler: guard(), config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req) => {
    await ensureEnabled(req);
    const b = noteVaultResetSchema.parse(req.body);
    const db = req.ctx.db;
    const user = await db.user.findUniqueOrThrow({ where: { id: req.ctx.userId } });
    if (!(await bcrypt.compare(b.password, user.passwordHash))) throw badRequest('Senha da conta incorreta.');
    const { count } = await db.privateNote.deleteMany({ where: { userId: req.ctx.userId } });
    await db.noteVault.deleteMany({ where: { userId: req.ctx.userId } });
    await audit(db, req.ctx, 'delete', 'NoteVault', req.ctx.userId, `Apagou o bloco de notas privado (${count} nota(s)) para recomeçar com nova senha`);
    return { ok: true };
  });

  app.get('/private-notes', { preHandler: guard() }, async (req) => {
    await ensureEnabled(req);
    return req.ctx.db.privateNote.findMany({
      where: { userId: req.ctx.userId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, ciphertext: true, createdAt: true, updatedAt: true },
    });
  });

  app.post('/private-notes', { preHandler: guard() }, async (req) => {
    await ensureEnabled(req);
    const b = privateNoteSchema.parse(req.body);
    const vault = await req.ctx.db.noteVault.findFirst({ where: { userId: req.ctx.userId }, select: { id: true } });
    if (!vault) throw badRequest('Crie a senha do bloco de notas antes de anotar.');
    const n = await req.ctx.db.privateNote.create({
      data: { tenantId: req.ctx.tenantId, userId: req.ctx.userId, ciphertext: b.ciphertext },
      select: { id: true, createdAt: true, updatedAt: true },
    });
    return n;
  });

  app.put('/private-notes/:id', { preHandler: guard() }, async (req) => {
    await ensureEnabled(req);
    const { id } = req.params as { id: string };
    const b = privateNoteSchema.parse(req.body);
    const found = await req.ctx.db.privateNote.findFirst({ where: { id, userId: req.ctx.userId }, select: { id: true } });
    if (!found) throw notFound('Nota');
    return req.ctx.db.privateNote.update({ where: { id }, data: { ciphertext: b.ciphertext }, select: { id: true, updatedAt: true } });
  });

  app.delete('/private-notes/:id', { preHandler: guard() }, async (req) => {
    await ensureEnabled(req);
    const { id } = req.params as { id: string };
    const { count } = await req.ctx.db.privateNote.deleteMany({ where: { id, userId: req.ctx.userId } });
    if (!count) throw notFound('Nota');
    return { ok: true };
  });
}
