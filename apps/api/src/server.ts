import { createDatabaseConnection, runMigrations } from '@seo-auditor/database';
import { ObjectStorageService } from '@seo-auditor/report-engine';
import {
  buildApiApp,
  createBullMqDispatcher,
  createInProcessDispatcher,
  getAuthSigningSecret,
  getIntegrationEncryptionSecret,
  InMemoryProgressBus,
  RedisProgressBus,
} from './app.js';
import { ensureAdminAccount } from './auth.js';

async function main() {
  getIntegrationEncryptionSecret();
  getAuthSigningSecret();
  const dbConn = await createDatabaseConnection();
  await runMigrations(dbConn);

  const seedAdminEmail = process.env.SEED_ADMIN_EMAIL?.trim();
  const seedAdminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (seedAdminEmail && seedAdminPassword) {
    await ensureAdminAccount({
      db: dbConn.db,
      email: seedAdminEmail,
      password: seedAdminPassword,
      name: process.env.SEED_ADMIN_NAME,
    });
    console.log(`CERBOVANT Master R&D Admin ready: ${seedAdminEmail}`);
  }

  const storage = new ObjectStorageService();
  const redisUrl = process.env.REDIS_URL;

  const progressBus = redisUrl ? new RedisProgressBus(redisUrl) : new InMemoryProgressBus();
  const dispatcher = redisUrl
    ? createBullMqDispatcher(redisUrl)
    : createInProcessDispatcher(dbConn.db, storage, progressBus);

  const app = await buildApiApp({
    db: dbConn.db,
    dbDriver: dbConn.driver,
    storage,
    dispatcher,
    progressBus,
  });

  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 4000);
  await app.listen({ port, host: '0.0.0.0' });
  console.log(`CERBOVANT API listening on http://0.0.0.0:${port} (db=${dbConn.driver}, queue=${redisUrl ? 'bullmq' : 'in-process'})`);

  const shutdown = async () => {
    await app.close();
    await dispatcher.close?.();
    await progressBus.close?.();
    await dbConn.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('API startup failed:', err);
  process.exit(1);
});
