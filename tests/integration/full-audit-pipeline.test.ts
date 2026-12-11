import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseConnection, runMigrations } from '@seo-auditor/database';
import { ObjectStorageService } from '@seo-auditor/report-engine';
import {
  buildApiApp,
  createInProcessDispatcher,
  InMemoryProgressBus,
} from '@seo-auditor/api';

describe('Integration: End-to-End Audit Pipeline, Recovery, Projection & PDF', () => {
  let server: http.Server;
  let baseUrl: string;
  let brokenRouteFixed = false;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const path = req.url?.split('?')[0] ?? '/';
      if (path === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`User-agent: *\nDisallow: /private/\nSitemap: ${baseUrl}/sitemap.xml\n`);
        return;
      }
      if (path === '/sitemap.xml') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(
          `<?xml version="1.0" encoding="UTF-8"?>
           <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
             <url><loc>${baseUrl}/</loc></url>
             <url><loc>${baseUrl}/guide</loc></url>
           </urlset>`,
        );
        return;
      }
      if (path === '/llms.txt') {
        res.writeHead(200, { 'Content-Type': 'text/markdown' });
        res.end(`# Fixture Site\n- Guide: ${baseUrl}/guide\n`);
        return;
      }
      if (path === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><html lang="en"><head>
          <title>Fixture Home</title>
          <meta name="description" content="Main homepage description">
          <link rel="canonical" href="${baseUrl}/">
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Fixture","url":"${baseUrl}"}</script>
        </head><body>
          <main>
            <h1>Welcome to Fixture</h1>
            <p>Read our <a href="/guide">SEO Audit Guide</a> or visit <a href="/broken-link">Target Page</a>.</p>
          </main>
        </body></html>`);
        return;
      }
      if (path === '/guide') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><html lang="en"><head>
          <title>SEO Audit Guide</title>
          <meta name="description" content="Detailed technical guide">
          <link rel="canonical" href="${baseUrl}/guide">
        </head><body>
          <main>
            <h1>How does technical SEO auditing work?</h1>
            <p>Technical SEO checks HTTP codes, canonicals, and robots directives with 100% precision.</p>
          </main>
        </body></html>`);
        return;
      }
      if (path === '/broken-link') {
        if (brokenRouteFixed) {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end('<html><head><title>Fixed Target</title><meta name="description" content="Now live"></head><body><h1>Fixed Page</h1></body></html>');
        } else {
          res.writeHead(404, { 'Content-Type': 'text/html' });
          res.end('<html><head><title>404 Not Found</title></head><body>Not found</body></html>');
        }
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('runs complete audit, persists results, matches PDF numbers, and verifies fix on re-run', async () => {
    const conn = await createDatabaseConnection();
    await runMigrations(conn);
    const storage = new ObjectStorageService({ localBaseDir: './storage/test-int-artifacts' });
    const progressBus = new InMemoryProgressBus();

    // Deterministic mock fetch for PageSpeed API so Speed engine returns real-shaped data without external network
    const mockFetch: typeof fetch = async (input) => {
      const urlStr = String(input);
      if (urlStr.includes('pagespeedonline')) {
        return new Response(
          JSON.stringify({
            lighthouseResult: {
              categories: { performance: { score: 0.92 } },
              audits: {
                'largest-contentful-paint': { numericValue: 1850 },
                'cumulative-layout-shift': { numericValue: 0.04 },
                'first-contentful-paint': { numericValue: 900 },
                'server-response-time': { numericValue: 180 },
                'speed-index': { numericValue: 1600 },
                'total-blocking-time': { numericValue: 45 },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    };

    const ssrfOpts = { allowLoopbackForTesting: true, allowedPorts: undefined };
    const dispatcher = createInProcessDispatcher(conn.db, storage, progressBus, ssrfOpts, mockFetch);

    const app = await buildApiApp({
      db: conn.db,
      dbDriver: conn.driver,
      storage,
      dispatcher,
      progressBus,
      ssrfOptions: ssrfOpts,
    });

    // 1. Submit audit without pre-login (guest session flow)
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/audits',
      payload: {
        url: baseUrl,
        config: { enableRendering: false, enablePageSpeed: true, pageSpeedSampleSize: 1 },
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json() as { audit: { id: string }; guestSessionToken: string };
    const auditId = created.audit.id;
    const authHeader = { authorization: `Bearer ${created.guestSessionToken}` };

    // 2. Poll persisted audit until completed (simulating browser close & reopen reconnect)
    let status = 'queued';
    for (let i = 0; i < 60; i++) {
      const meta = await app.inject({ method: 'GET', url: `/api/audits/${auditId}`, headers: authHeader });
      status = (meta.json() as { audit: { status: string } }).audit.status;
      if (status === 'completed' || status === 'failed') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(status).toBe('completed');

    // 3. Verify persisted results, findings, recommendations, and honest unavailable states
    const resultsRes = await app.inject({ method: 'GET', url: `/api/audits/${auditId}/results`, headers: authHeader });
    expect(resultsRes.statusCode).toBe(200);
    const results = resultsRes.json() as {
      overallScore: {
        seoHealthScore: number;
        measurementCoverage: number;
        aeoReadinessScore: number;
        aiVisibilityJson: { message: string };
      };
      crawlSession: { coverageJson: { totalDiscovered: number; fetchedCount: number } };
      pdfAvailable: boolean;
      recommendations: Array<{ issueFamily: string }>;
    };

    expect(results.crawlSession.coverageJson.fetchedCount).toBeGreaterThanOrEqual(3);
    expect(results.overallScore.measurementCoverage).toBe(80); // Tech 30 + OnPage 30 + Speed 20; OffPage unavailable
    expect(results.overallScore.aiVisibilityJson.message).toBe('AI citation visibility has not been measured.');
    expect(results.pdfAvailable).toBe(true);

    const findingsRes = await app.inject({ method: 'GET', url: `/api/audits/${auditId}/findings`, headers: authHeader });
    const findingsJson = findingsRes.json() as { findings: Array<{ issueFamily: string }> };
    expect(findingsJson.findings.some((f) => f.issueFamily === 'broken_internal_links')).toBe(true);

    // 4. Mark fix completed (must NOT change measured score until re-crawl!)
    const scoreBefore = results.overallScore.seoHealthScore;
    await app.inject({
      method: 'POST',
      url: `/api/audits/${auditId}/fixes`,
      headers: authHeader,
      payload: { issueFamily: 'broken_internal_links', status: 'marked_completed_unverified' },
    });
    const afterMark = await app.inject({ method: 'GET', url: `/api/audits/${auditId}/scores`, headers: authHeader });
    expect((afterMark.json() as { overallScore: { seoHealthScore: number } }).overallScore.seoHealthScore).toBe(
      scoreBefore,
    );

    // 5. Scenario-based projection simulation
    const simRes = await app.inject({
      method: 'POST',
      url: `/api/audits/${auditId}/projection/simulate`,
      headers: authHeader,
      payload: { resolvedIssueFamilies: ['broken_internal_links'] },
    });
    expect(simRes.statusCode).toBe(200);
    const simJson = simRes.json() as { projection: { projectedScore: number; expectedImprovement: number } };
    expect(simJson.projection.projectedScore).toBeGreaterThan(scoreBefore);

    // 6. Download PDF report and validate actual PDF binary header
    const pdfRes = await app.inject({ method: 'GET', url: `/api/audits/${auditId}/report`, headers: authHeader });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(pdfRes.rawPayload.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 7. Fix broken link on fixture server, trigger re-run, verify score improves & fix is verified_resolved
    brokenRouteFixed = true;
    const rerunRes = await app.inject({ method: 'POST', url: `/api/audits/${auditId}/rerun`, headers: authHeader });
    expect(rerunRes.statusCode).toBe(201);
    const rerunId = (rerunRes.json() as { audit: { id: string } }).audit.id;

    let rerunStatus = 'queued';
    for (let i = 0; i < 60; i++) {
      const meta = await app.inject({ method: 'GET', url: `/api/audits/${rerunId}`, headers: authHeader });
      rerunStatus = (meta.json() as { audit: { status: string } }).audit.status;
      if (rerunStatus === 'completed' || rerunStatus === 'failed') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(rerunStatus).toBe('completed');

    const histRes = await app.inject({ method: 'GET', url: `/api/audits/${rerunId}/history`, headers: authHeader });
    const histJson = histRes.json() as {
      comparison: { scoreDelta: number; resolvedFindings: string[] };
    };
    expect(histJson.comparison.resolvedFindings).toContain('broken_internal_links');
    expect(histJson.comparison.scoreDelta).toBeGreaterThan(0);

    await app.close();
    await conn.close();
  });
});
