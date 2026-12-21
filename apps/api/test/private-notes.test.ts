import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/db';
import { login, setupTenant, startApp, type Api } from './helpers';

let app: FastifyInstance;
let t: Awaited<ReturnType<typeof setupTenant>>;
let admin2: Api;
const vault = { salt: 'c2FsdC1kZS10ZXN0ZQ==', iterations: 600000, verifier: 'dmVyaWZpY2Fkb3I=' };

beforeAll(async () => {
  app = await startApp();
  t = await setupTenant(app, 'notas');
  // segundo administrador da mesma empresa
  await prisma.user.create({
    data: { tenantId: t.tenant.id, name: 'Sócia', email: 'socia@notas.test', role: 'ADMIN', passwordHash: await bcrypt.hash('senha-teste-123', 10) },
  });
  admin2 = await login(app, 'notas', 'socia@notas.test');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('Bloco de notas privado', () => {
  it('é exclusivo do perfil Administrador', async () => {
    for (const role of ['GERENTE', 'VENDEDOR', 'PRODUCAO', 'FINANCEIRO'] as const) {
      const api = await t.as(role);
      expect((await api.get('/private-notes/vault')).status).toBe(403);
      expect((await api.post('/private-notes/vault', vault)).status).toBe(403);
    }
    expect((await t.admin.get('/private-notes/vault')).body).toEqual({ exists: false });
  });

  it('guarda só o conteúdo cifrado e não compartilha nem entre administradores', async () => {
    expect((await t.admin.post('/private-notes', { ciphertext: 'YWJj' })).status).toBe(400); // sem senha criada
    expect((await t.admin.post('/private-notes/vault', vault)).status).toBe(200);
    expect((await t.admin.post('/private-notes/vault', vault)).status).toBe(409);
    expect((await t.admin.post('/private-notes/vault', { ...vault, iterations: 1000 })).status).toBe(400);

    const n = (await t.admin.post('/private-notes', { ciphertext: 'Y2lmcmFkbw==' })).body;
    expect((await t.admin.post('/private-notes', { ciphertext: 'não é base64!' })).status).toBe(400);
    const list = (await t.admin.get('/private-notes')).body;
    expect(list).toHaveLength(1);
    expect(list[0].ciphertext).toBe('Y2lmcmFkbw==');

    // o outro administrador tem o próprio bloco, vazio, e não toca na nota do primeiro
    expect((await admin2.get('/private-notes/vault')).body).toEqual({ exists: false });
    await admin2.post('/private-notes/vault', vault);
    expect((await admin2.get('/private-notes')).body).toHaveLength(0);
    expect((await admin2.put(`/private-notes/${n.id}`, { ciphertext: 'eA==' })).status).toBe(404);
    expect((await admin2.del(`/private-notes/${n.id}`)).status).toBe(404);
    expect((await prisma.privateNote.findUniqueOrThrow({ where: { id: n.id } })).ciphertext).toBe('Y2lmcmFkbw==');

    // a auditoria registra a ação, nunca o conteúdo
    const logs = await prisma.auditLog.findMany({ where: { entity: 'NoteVault' } });
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain('Y2lmcmFkbw==');
  });

  it('troca de senha recifra todas as notas juntas', async () => {
    const notes = (await t.admin.get('/private-notes')).body as { id: string }[];
    expect((await t.admin.put('/private-notes/vault', { ...vault, salt: 'bm92bw==', notes: [] })).status).toBe(400);
    const r = await t.admin.put('/private-notes/vault', { ...vault, salt: 'bm92bw==', notes: notes.map((x) => ({ id: x.id, ciphertext: 'bm92YQ==' })) });
    expect(r.status).toBe(200);
    expect((await t.admin.get('/private-notes/vault')).body.salt).toBe('bm92bw==');
    expect((await t.admin.get('/private-notes')).body[0].ciphertext).toBe('bm92YQ==');
  });

  it('recomeçar exige a senha da conta e apaga só o próprio bloco', async () => {
    expect((await t.admin.post('/private-notes/vault/reset', { password: 'errada' })).status).toBe(400);
    expect((await t.admin.post('/private-notes/vault/reset', { password: 'senha-teste-123' })).status).toBe(200);
    expect((await t.admin.get('/private-notes/vault')).body).toEqual({ exists: false });
    expect(await prisma.privateNote.count({ where: { userId: (await prisma.user.findFirstOrThrow({ where: { email: 'admin@notas.test' } })).id } })).toBe(0);
    expect((await admin2.get('/private-notes/vault')).body.exists).toBe(true);
  });
});
