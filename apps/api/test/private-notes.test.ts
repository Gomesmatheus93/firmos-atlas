import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { prisma } from '../src/db';
import { setupTenant, startApp, type Api } from './helpers';

let app: FastifyInstance;
let t: Awaited<ReturnType<typeof setupTenant>>;
let gerente: Api;
let vendedor: Api;
const vault = { salt: 'c2FsdC1kZS10ZXN0ZQ==', iterations: 600000, verifier: 'dmVyaWZpY2Fkb3I=' };

async function userId(email: string) {
  return (await prisma.user.findFirstOrThrow({ where: { email } })).id;
}
async function enable(email: string, on = true) {
  const id = await userId(email);
  const u = await prisma.user.findUniqueOrThrow({ where: { id } });
  return t.admin.put(`/users/${id}`, { name: u.name, email: u.email, role: u.role, active: true, privateNotesEnabled: on });
}

beforeAll(async () => {
  app = await startApp();
  t = await setupTenant(app, 'notas');
  gerente = await t.as('GERENTE');
  vendedor = await t.as('VENDEDOR');
});
afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

describe('Bloco de notas privado', () => {
  it('fica bloqueado até o administrador liberar para o usuário', async () => {
    expect((await gerente.get('/private-notes/vault')).status).toBe(403);
    expect((await gerente.get('/private-notes')).status).toBe(403);
    expect((await enable('gerente@notas.test')).status).toBe(200);
    expect((await gerente.get('/private-notes/vault')).body).toEqual({ exists: false });
    // o usuário passa a ver a liberação na sessão
    expect((await gerente.get('/auth/me')).body.user.privateNotesEnabled).toBe(true);
    expect((await vendedor.get('/auth/me')).body.user.privateNotesEnabled).toBe(false);
  });

  it('guarda só o conteúdo cifrado e cada usuário vê apenas as próprias notas', async () => {
    expect((await gerente.post('/private-notes', { ciphertext: 'YWJj' })).status).toBe(400); // sem senha criada
    expect((await gerente.post('/private-notes/vault', vault)).status).toBe(200);
    expect((await gerente.post('/private-notes/vault', vault)).status).toBe(409);
    expect((await gerente.post('/private-notes/vault', { ...vault, iterations: 1000 })).status).toBe(400);

    const n = (await gerente.post('/private-notes', { ciphertext: 'Y2lmcmFkbw==' })).body;
    expect((await gerente.post('/private-notes', { ciphertext: 'não é base64!' })).status).toBe(400);
    const list = (await gerente.get('/private-notes')).body;
    expect(list).toHaveLength(1);
    expect(list[0].ciphertext).toBe('Y2lmcmFkbw==');

    // outro usuário (liberado) da mesma empresa, inclusive o administrador, não enxerga nem altera
    await enable('admin@notas.test');
    expect((await t.admin.get('/private-notes')).body).toHaveLength(0);
    expect((await t.admin.put(`/private-notes/${n.id}`, { ciphertext: 'eA==' })).status).toBe(404);
    expect((await t.admin.del(`/private-notes/${n.id}`)).status).toBe(404);
    expect((await prisma.privateNote.findUniqueOrThrow({ where: { id: n.id } })).ciphertext).toBe('Y2lmcmFkbw==');

    // a auditoria registra a ação, nunca o conteúdo
    const logs = await prisma.auditLog.findMany({ where: { entity: 'NoteVault' } });
    expect(JSON.stringify(logs)).not.toContain('Y2lmcmFkbw==');
  });

  it('troca de senha recifra todas as notas juntas', async () => {
    const notes = (await gerente.get('/private-notes')).body as { id: string }[];
    expect((await gerente.put('/private-notes/vault', { ...vault, salt: 'bm92bw==', notes: [] })).status).toBe(400);
    const r = await gerente.put('/private-notes/vault', { ...vault, salt: 'bm92bw==', notes: notes.map((x) => ({ id: x.id, ciphertext: 'bm92YQ==' })) });
    expect(r.status).toBe(200);
    expect((await gerente.get('/private-notes/vault')).body.salt).toBe('bm92bw==');
    expect((await gerente.get('/private-notes')).body[0].ciphertext).toBe('bm92YQ==');
  });

  it('recomeçar exige a senha da conta e apaga tudo', async () => {
    expect((await gerente.post('/private-notes/vault/reset', { password: 'errada' })).status).toBe(400);
    expect((await gerente.post('/private-notes/vault/reset', { password: 'senha-teste-123' })).status).toBe(200);
    expect((await gerente.get('/private-notes/vault')).body).toEqual({ exists: false });
    expect(await prisma.privateNote.count({ where: { userId: await userId('gerente@notas.test') } })).toBe(0);
  });

  it('o administrador pode bloquear de novo', async () => {
    await enable('gerente@notas.test', false);
    expect((await gerente.get('/private-notes')).status).toBe(403);
  });
});
