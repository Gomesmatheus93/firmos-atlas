/**
 * Seed de demonstração do Firmus Atlas.
 * Cria 2 tenants (marca marrom "Serraria Pro" e marca verde "Verde Vale") com usuários de cada perfil
 * e, a partir da fase de negócio, um histórico de 12 meses gerado pelas MESMAS regras de negócio da API.
 */
import { prisma } from '../src/db';
import { createTenant } from '../src/services/tenant-bootstrap';
import { seedBusinessData } from './seed-business';

async function truncateAll() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  }
}

const team = (domain: string) => [
  { name: 'Carla Menezes', email: `gerente@${domain}`, password: 'demo123', role: 'GERENTE' as const },
  { name: 'Joaquim Pereira', email: `producao@${domain}`, password: 'demo123', role: 'PRODUCAO' as const },
  { name: 'Renata Alves', email: `vendedor@${domain}`, password: 'demo123', role: 'VENDEDOR' as const },
  { name: 'Marcos Tavares', email: `financeiro@${domain}`, password: 'demo123', role: 'FINANCEIRO' as const },
];

async function main() {
  console.log('→ Limpando banco...');
  await truncateAll();

  console.log('→ Criando tenant "Serraria Pro" (marrom/madeira)...');
  const a = await createTenant({
    slug: 'serraria-pro',
    companyName: 'Serraria São José Ltda',
    systemName: 'Serraria Pro',
    tagline: 'Gestão empresarial',
    primaryColor: '#5b3a1e',
    accentColor: '#d4a24c',
    cnpj: '12.345.678/0001-95',
    phone: '(66) 3521-4400',
    email: 'contato@serrariasaojose.com.br',
    address: 'Rodovia MT-130, km 4, Distrito Industrial',
    city: 'Sinop',
    state: 'MT',
    admin: { name: 'Antônio Ribeiro', email: 'admin@serraria.com', password: 'admin123' },
    extraUsers: team('serraria.com'),
  });

  console.log('→ Criando tenant "Verde Vale" (verde)...');
  const b = await createTenant({
    slug: 'verde-vale',
    companyName: 'Madeireira Verde Vale ME',
    systemName: 'Verde Vale Gestão',
    tagline: 'Madeira certificada',
    primaryColor: '#166534',
    accentColor: '#84cc16',
    cnpj: '98.765.432/0001-98',
    phone: '(41) 3344-2211',
    email: 'contato@verdevale.com.br',
    address: 'Rua das Araucárias, 1200',
    city: 'Guarapuava',
    state: 'PR',
    admin: { name: 'Beatriz Konig', email: 'admin@serraria.com', password: 'admin123' },
    extraUsers: team('verdevale.com'),
  });

  await seedBusinessData(a.id, { scale: 1, seed: 42 });
  await seedBusinessData(b.id, { scale: 0.5, seed: 7 });

  console.log('✔ Seed concluído.');
  console.log('  Serraria Pro → http://localhost:5173/login?empresa=serraria-pro  (admin@serraria.com / admin123)');
  console.log('  Verde Vale   → http://localhost:5173/login?empresa=verde-vale    (admin@serraria.com / admin123)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
