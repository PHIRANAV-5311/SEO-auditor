import { createDatabaseConnection } from './client.js';
import { runMigrations } from './migrate.js';

async function main() {
  const conn = await createDatabaseConnection();
  try {
    await runMigrations(conn);
    console.log(`Database migrations completed (${conn.driver}).`);
  } finally {
    await conn.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
