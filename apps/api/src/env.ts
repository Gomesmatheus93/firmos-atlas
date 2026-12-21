import 'dotenv/config';

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Variável de ambiente ${name} não definida`);
  return v;
}

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: Number(process.env.PORT ?? 3333),
  DATABASE_URL: req('DATABASE_URL'),
  JWT_SECRET: req('JWT_SECRET'),
  WEB_ORIGIN: process.env.WEB_ORIGIN ?? 'http://localhost:5173',
  DEFAULT_TENANT_SLUG: process.env.DEFAULT_TENANT_SLUG ?? 'serraria-pro',
  PUBLIC_URL: process.env.PUBLIC_URL ?? 'http://localhost:5173',
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? new URL('../uploads/', import.meta.url).pathname,
  /** Pasta do frontend compilado (apps/web/dist). Se definida, a API também serve o site (deploy em um único container). */
  WEB_DIST: process.env.WEB_DIST ?? '',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test' || !!process.env.VITEST,
};
