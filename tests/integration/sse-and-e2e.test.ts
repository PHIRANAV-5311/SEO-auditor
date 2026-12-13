import { describe, expect, it } from 'vitest';
import { createDatabaseConnection, runMigrations } from '@seo-auditor/database';
import { ObjectStorageService } from '@seo-auditor/report-engine';
import {
  buildApiApp,
  createInProcessDispatcher,
  InMemoryProgressBus,
} from '@seo-auditor/api';
import http from 'node:http';

describe('Integration: Real-Time SSE Progress Replay & Reconnection', () => {
  it('streams SSE events and replays persisted events after browser reconnect', async () => {
    const siteServer = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><head><title>SSE Site</title><meta name="description" content="Ok"></head><body><h1>Hello</h1></body></html>');
    });
    await new Promise<void>((resolve) => siteServer.listen(0, '127.0.0.1', resolve));
    const siteAddr = siteServer.address() as { port: number };
    const siteUrl = `http://127.0.0.1:${siteAddr.port}`;

    const conn = await createDatabaseConnection();
    await runMigrations(conn);
    const storage = new ObjectStorageService({ localBaseDir: './storage/test-sse-artifacts' });
    const progressBus = new InMemoryProgressBus();
    const ssrfOpts = { allowLoopbackForTesting: true, allowedPorts: undefined };
    const dispatcher = createInProcessDispatcher(conn.db, storage, progressBus, ssrfOpts);

    const app = await buildApiApp({
      db: conn.db,
      dbDriver: conn.driver,
      storage,
      dispatcher,
      progressBus,
      ssrfOptions: ssrfOpts,
    });

    try {
      const apiAddr = await app.listen({ port: 0, host: '127.0.0.1' });

      const createRes = await fetch(`${apiAddr}/api/audits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: siteUrl,
          config: { enableRendering: false, enablePageSpeed: false },
        }),
      });
      expect(createRes.status).toBe(201);
      const { audit, guestSessionToken } = (await createRes.json()) as {
        audit: { id: string };
        guestSessionToken: string;
      };

      // Connect SSE stream with cross-origin Origin header and verify CORS + SSE headers
      const sseRes = await fetch(`${apiAddr}/api/audits/${audit.id}/progress`, {
        headers: {
          Authorization: `Bearer ${guestSessionToken}`,
          Origin: 'http://localhost:3000',
        },
      });
      expect(sseRes.status).toBe(200);
      expect(sseRes.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
      expect(sseRes.headers.get('access-control-allow-credentials')).toBe('true');
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream');
      const sseText = await sseRes.text();
      expect(sseText).toContain('event: progress');
      expect(sseText).toContain('event: done');

      // Reconnect after completion -> must replay persisted events immediately and close cleanly without restarting audit
      const reconnectRes = await fetch(`${apiAddr}/api/audits/${audit.id}/progress`, {
        headers: { Authorization: `Bearer ${guestSessionToken}` },
      });
      const reconnectText = await reconnectRes.text();
      expect(reconnectText).toContain('Audit completed');
      expect(reconnectText).toContain('event: done');
      expect(reconnectText).toContain('audit_score_calculated');

      // Telemetry topology API returns persisted nodes and routes backed by DB records
      const telRes = await fetch(`${apiAddr}/api/audits/${audit.id}/telemetry`, {
        headers: { Authorization: `Bearer ${guestSessionToken}` },
      });
      expect(telRes.status).toBe(200);
      const telJson = (await telRes.json()) as {
        nodes: Array<{ url: string; statusCode: number | null }>;
        summary: { crawledCount: number };
      };
      expect(telJson.nodes.length).toBeGreaterThanOrEqual(1);
      expect(telJson.summary.crawledCount).toBeGreaterThanOrEqual(1);
    } finally {
      await app.close();
      await conn.close();
      await new Promise<void>((resolve) => siteServer.close(() => resolve()));
    }
  });
});
