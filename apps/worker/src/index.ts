import http from 'node:http';
import { Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { createDatabaseConnection, runMigrations, auditJobs, eq } from '@seo-auditor/database';
import { ObjectStorageService } from '@seo-auditor/report-engine';
import { executeAuditPipeline } from './pipeline.js';

export const AUDIT_QUEUE_NAME = 'seo-auditor-jobs';

async function startWorker() {
  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const dbConn = await createDatabaseConnection();
  await runMigrations(dbConn);

  const storage = new ObjectStorageService();
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const pubClient = new Redis(redisUrl);

  const worker = new Worker<{ auditId: string }>(
    AUDIT_QUEUE_NAME,
    async (job) => {
      const { auditId } = job.data;
      await dbConn.db
        .update(auditJobs)
        .set({ status: 'active', startedAt: new Date(), attempts: job.attemptsMade + 1 })
        .where(eq(auditJobs.bullJobId, String(job.id)));

      await executeAuditPipeline(
        {
          db: dbConn.db,
          storage,
          publishProgress: async (event) => {
            await pubClient.publish(`audit:progress:${auditId}`, JSON.stringify(event));
          },
        },
        auditId,
      );

      await dbConn.db
        .update(auditJobs)
        .set({ status: 'completed', finishedAt: new Date() })
        .where(eq(auditJobs.bullJobId, String(job.id)));
    },
    {
      connection: connection as never,
      concurrency: Number(process.env.WORKER_CONCURRENCY ?? 3),
    },
  );

  worker.on('failed', async (job, err) => {
    if (job) {
      await dbConn.db
        .update(auditJobs)
        .set({ status: 'failed', lastError: err.message, finishedAt: new Date() })
        .where(eq(auditJobs.bullJobId, String(job.id)));
    }
    console.error(`[Worker] Job ${job?.id} failed:`, err);
  });

  // Health check server for container orchestration (ECS/Cloud Run/Kubernetes)
  const port = Number(process.env.WORKER_HEALTH_PORT ?? 4001);
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'worker', dbDriver: dbConn.driver }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(port, '0.0.0.0', () => {
    console.log(`SEO Auditor Worker running (health :${port}, queue ${AUDIT_QUEUE_NAME})`);
  });

  const shutdown = async () => {
    await worker.close();
    await pubClient.quit();
    await connection.quit();
    server.close();
    await dbConn.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isEntryPoint = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isEntryPoint) {
  startWorker().catch((err) => {
    console.error('Worker startup failed:', err);
    process.exit(1);
  });
}

export * from './pipeline.js';
