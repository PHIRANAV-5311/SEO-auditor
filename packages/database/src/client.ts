import { Pool } from 'pg';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import * as schema from './schema/index.js';

export type DatabaseSchema = typeof schema;
export type AppDatabase = NodePgDatabase<DatabaseSchema>;

export interface DatabaseConnection {
  db: AppDatabase;
  driver: 'pg' | 'pglite';
  executeSql: (sql: string) => Promise<void>;
  close: () => Promise<void>;
}

export async function createDatabaseConnection(options?: {
  databaseUrl?: string;
  pgliteDataDir?: string;
}): Promise<DatabaseConnection> {
  const url = options?.databaseUrl ?? process.env.DATABASE_URL;
  if (url && !url.startsWith('pglite://') && !options?.pgliteDataDir) {
    const pool = new Pool({
      connectionString: url,
      max: 20,
      idleTimeoutMillis: 30000,
    });
    const db = drizzlePg(pool, { schema });
    return {
      db,
      driver: 'pg',
      executeSql: async (sql: string) => {
        await pool.query(sql);
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  const pgliteDir =
    options?.pgliteDataDir ??
    (url?.startsWith('pglite://') ? url.slice('pglite://'.length) : undefined);
  const client = pgliteDir ? new PGlite(pgliteDir) : new PGlite();
  await client.waitReady;
  const db = drizzlePglite(client, { schema }) as unknown as AppDatabase;
  return {
    db,
    driver: 'pglite',
    executeSql: async (sql: string) => {
      await client.exec(sql);
    },
    close: async () => {
      await client.close();
    },
  };
}
