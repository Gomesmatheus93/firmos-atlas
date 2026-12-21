import { buildApp } from './app';
import { env } from './env';

const app = await buildApp();
try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}

// desligamento limpo (docker stop / systemd): termina as requisições em andamento e fecha o banco
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sig, async () => {
    app.log.info(`${sig} recebido, encerrando…`);
    await app.close();
    process.exit(0);
  });
}
