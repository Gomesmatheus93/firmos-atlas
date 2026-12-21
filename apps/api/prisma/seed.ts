/**
 * Seed de demonstração do Firmos Atlas.
 * Cria 2 tenants (marca Firmos "Firmos Atlas" (Serraria São José) e marca verde "Verde Vale") com usuários de cada perfil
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

  console.log('→ Criando tenant "Firmos Atlas" (marca Firmos)...');
  const a = await createTenant({
    slug: 'serraria-pro',
    companyName: 'Serraria São José Ltda',
    systemName: 'Firmos Atlas',
    tagline: 'Gestão empresarial',
    logoUrl: '/brand/firmus-mark.png',
    faviconUrl: '/brand/favicon-64.png',
    showPoweredBy: false,
    primaryColor: '#2563eb',
    accentColor: '#0ea5e9',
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

  // O seed roda "hoje": alinha as datas das movimentações às datas históricas dos documentos
  console.log('→ Ajustando datas históricas de movimentações...');
  await prisma.$executeRaw`UPDATE "RawMaterialMovement" m SET "createdAt" = p."receivedAt" FROM "Purchase" p WHERE m."refType" = 'PURCHASE' AND m."refId" = p.id AND p."receivedAt" IS NOT NULL`;
  await prisma.$executeRaw`UPDATE "RawMaterialMovement" m SET "createdAt" = o."startedAt" FROM "ProductionOrder" o WHERE m."refType" = 'PRODUCTION' AND m."refId" = o.id AND o."startedAt" IS NOT NULL`;
  await prisma.$executeRaw`UPDATE "FinishedGoodMovement" m SET "createdAt" = COALESCE(o."finishedAt", o."startedAt") FROM "ProductionOrder" o WHERE m."refType" = 'PRODUCTION' AND m."refId" = o.id AND o."startedAt" IS NOT NULL`;
  await prisma.$executeRaw`UPDATE "FinishedGoodMovement" m SET "createdAt" = COALESCE(o."approvedAt", m."createdAt") FROM "SalesOrder" o WHERE m."type" IN ('RESERVA', 'LIBERACAO_RESERVA') AND m."refId" = o.id`;
  await prisma.$executeRaw`UPDATE "ProductionLoss" l SET "createdAt" = COALESCE(o."finishedAt", o."startedAt", l."createdAt") FROM "ProductionOrder" o WHERE l."orderId" = o.id`;

  console.log('✔ Seed concluído.');
  console.log('  Firmos Atlas (Serraria São José) → http://localhost:5173/login?empresa=serraria-pro  (admin@serraria.com / admin123)');
  console.log('  Verde Vale   → http://localhost:5173/login?empresa=verde-vale    (admin@serraria.com / admin123)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
