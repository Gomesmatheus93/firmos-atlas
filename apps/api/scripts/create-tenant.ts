/**
 * Cria um novo cliente (tenant) no banco.
 * Uso: pnpm tenant:create --slug madeireira-x --empresa "Madeireira X Ltda" --nome "X Gestão" \
 *        --cor "#1e3a8a" --destaque "#f59e0b" --admin-email admin@x.com.br --admin-senha "troque123"
 * Opções: --dominio gestao.x.com.br  --setor serraria  --admin-nome "Fulano"
 */
import { parseArgs } from 'node:util';
import { createTenant } from '../src/services/tenant-bootstrap';
import { prisma } from '../src/db';

const { values } = parseArgs({
  options: {
    slug: { type: 'string' },
    empresa: { type: 'string' },
    nome: { type: 'string' },
    slogan: { type: 'string' },
    cor: { type: 'string' },
    destaque: { type: 'string' },
    dominio: { type: 'string' },
    setor: { type: 'string', default: 'serraria' },
    'admin-nome': { type: 'string', default: 'Administrador' },
    'admin-email': { type: 'string' },
    'admin-senha': { type: 'string' },
  },
});

if (!values.slug || !values.empresa || !values['admin-email'] || !values['admin-senha']) {
  console.error('Obrigatório: --slug, --empresa, --admin-email e --admin-senha. Veja o cabeçalho deste script.');
  process.exit(1);
}

const t = await createTenant({
  slug: values.slug,
  companyName: values.empresa,
  systemName: values.nome ?? null,
  tagline: values.slogan ?? null,
  primaryColor: values.cor,
  accentColor: values.destaque,
  domain: values.dominio ?? null,
  vertical: values.setor,
  admin: { name: values['admin-nome']!, email: values['admin-email'], password: values['admin-senha'] },
  withSuggestedMaterials: true,
});
console.log(`✔ Tenant criado: ${t.companyName} (slug: ${t.slug}, id: ${t.id})`);
console.log(`  Acesse: http://localhost:5173/login?empresa=${t.slug}`);
await prisma.$disconnect();
