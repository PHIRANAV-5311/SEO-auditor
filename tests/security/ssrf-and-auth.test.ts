import { describe, expect, it } from 'vitest';
import { createDatabaseConnection, runMigrations } from '@seo-auditor/database';
import { ObjectStorageService } from '@seo-auditor/report-engine';
import { SsrfBlockedError, validateAndResolveUrl, validateIpAddress } from '@seo-auditor/crawler';
import {
  buildApiApp,
  ensureAdminAccount,
  getIntegrationEncryptionSecret,
  InMemoryProgressBus,
  SESSION_COOKIE_NAME,
} from '@seo-auditor/api';

describe('Security: SSRF Protection', () => {
  it('blocks private IPv4, loopback, CGNAT, link-local, metadata, and multicast ranges', () => {
    const blockedIps = [
      '127.0.0.1',
      '10.0.0.1',
      '172.16.5.10',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '240.0.0.1',
    ];
    for (const ip of blockedIps) {
      expect(validateIpAddress(ip, false).blocked).toBe(true);
    }
    expect(validateIpAddress('8.8.8.8', false).blocked).toBe(false);
  });

  it('blocks IPv6 loopback, ULA, link-local, EC2 metadata, IPv4-mapped, and NAT64 bypasses', () => {
    const blockedV6 = [
      '::1',
      '::',
      'fc00::1',
      'fd00:ec2::254',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
      '::ffff:10.0.0.1',
      '64:ff9b::169.254.169.254',
    ];
    for (const ip of blockedV6) {
      expect(validateIpAddress(ip, false).blocked).toBe(true);
    }
  });

  it('rejects metadata hostnames, file:// schemes, credentials in URL, and non-80/443 ports', async () => {
    const badUrls = [
      'http://169.254.169.254/latest/meta-data/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://localhost:4000/api/health',
      'http://internal.localhost/secret',
      'file:///etc/passwd',
      'ftp://example.com/file',
      'https://user:pass@example.com/',
      'https://example.com:8443/admin',
    ];
    for (const url of badUrls) {
      await expect(validateAndResolveUrl(url)).rejects.toThrow(SsrfBlockedError);
    }
  });
});

describe('Security: Multi-User SaaS Data Isolation & Authorization', () => {
  it('strictly prevents Customer B or Guest B from reading Customer A audits, findings, or reports', async () => {
    const conn = await createDatabaseConnection();
    await runMigrations(conn);
    const storage = new ObjectStorageService({ localBaseDir: './storage/test-sec-artifacts' });
    const progressBus = new InMemoryProgressBus();
    const dispatcher = {
      enqueueAudit: async (auditId: string) => ({ bullJobId: `noop-${auditId}` }),
    };

    const app = await buildApiApp({
      db: conn.db,
      dbDriver: conn.driver,
      storage,
      dispatcher,
      progressBus,
      ssrfOptions: { allowLoopbackForTesting: true, allowedPorts: undefined },
    });

    // Register User A
    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'alice@example.com', password: 'Password123!', name: 'Alice' },
    });
    expect(regA.statusCode).toBe(201);
    const tokenA = (regA.json() as { token: string }).token;

    // Register User B
    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'bob@example.com', password: 'Password123!', name: 'Bob' },
    });
    expect(regB.statusCode).toBe(201);
    const tokenB = (regB.json() as { token: string }).token;

    // User A creates an audit
    const createA = await app.inject({
      method: 'POST',
      url: '/api/audits',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { url: 'http://127.0.0.1:65432/' },
    });
    expect(createA.statusCode).toBe(201);
    const auditIdA = (createA.json() as { audit: { id: string } }).audit.id;

    // Unauthenticated request is rejected (401)
    const unauth = await app.inject({ method: 'GET', url: `/api/audits/${auditIdA}/results` });
    expect(unauth.statusCode).toBe(401);

    // User B tries to access User A's audit, findings, fixes, and PDF -> 403 Forbidden
    for (const path of [
      `/api/audits/${auditIdA}`,
      `/api/audits/${auditIdA}/results`,
      `/api/audits/${auditIdA}/findings`,
      `/api/audits/${auditIdA}/recommendations`,
      `/api/audits/${auditIdA}/report`,
    ]) {
      const resB = await app.inject({
        method: 'GET',
        url: path,
        headers: { authorization: `Bearer ${tokenB}` },
      });
      expect(resB.statusCode).toBe(403);
    }

    const fixB = await app.inject({
      method: 'POST',
      url: `/api/audits/${auditIdA}/fixes`,
      headers: { authorization: `Bearer ${tokenB}` },
      payload: { issueFamily: 'broken_internal_links', status: 'marked_completed_unverified' },
    });
    expect(fixB.statusCode).toBe(403);

    // SSRF attempt via POST /api/audits with metadata URL is blocked even when authenticated
    const ssrfApp = await buildApiApp({
      db: conn.db,
      dbDriver: conn.driver,
      storage,
      dispatcher,
      progressBus,
      ssrfOptions: { allowLoopbackForTesting: false },
    });
    const ssrfReq = await ssrfApp.inject({
      method: 'POST',
      url: '/api/audits',
      headers: { authorization: `Bearer ${tokenA}` },
      payload: { url: 'http://169.254.169.254/latest/meta-data/' },
    });
    expect(ssrfReq.statusCode).toBe(400);
    expect((ssrfReq.json() as { error: string }).error).toContain('SSRF protection blocked');

    // Non-admin user cannot access /api/admin/overview -> 403
    const nonAdminOverview = await app.inject({
      method: 'GET',
      url: '/api/admin/overview',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(nonAdminOverview.statusCode).toBe(403);

    // Master Admin provisioning & instance-wide R&D control
    await ensureAdminAccount({
      db: conn.db,
      email: 'admin@seonexa.local',
      password: 'TestAdminPassword!99',
      name: 'R&D Admin',
    });
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'admin@seonexa.local', password: 'TestAdminPassword!99' },
    });
    expect(adminLogin.statusCode).toBe(200);
    const adminToken = (adminLogin.json() as { token: string }).token;

    const adminOverview = await app.inject({
      method: 'GET',
      url: '/api/admin/overview',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminOverview.statusCode).toBe(200);
    expect((adminOverview.json() as { audits: Array<{ id: string }> }).audits.some((a) => a.id === auditIdA)).toBe(true);

    // Admin can inspect User A's audit directly & launch 10,000-page audit
    const adminReadA = await app.inject({
      method: 'GET',
      url: `/api/audits/${auditIdA}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(adminReadA.statusCode).toBe(200);

    const adminBigAudit = await app.inject({
      method: 'POST',
      url: '/api/audits',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { url: 'http://127.0.0.1:65432/', config: { maxPages: 10000, concurrency: 20, maxRenderPages: 500 } },
    });
    expect(adminBigAudit.statusCode).toBe(201);

    await ssrfApp.close();
    await app.close();
    await conn.close();
  });

  it('enforces production encryption secrets, security headers, cookie CSRF Origin check, and OAuth state validation', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevEncKey = process.env.INTEGRATION_ENCRYPTION_KEY;
    const prevAuthSec = process.env.AUTH_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.INTEGRATION_ENCRYPTION_KEY;
      delete process.env.AUTH_SECRET;
      expect(() => getIntegrationEncryptionSecret()).toThrow(/FATAL/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevEncKey !== undefined) process.env.INTEGRATION_ENCRYPTION_KEY = prevEncKey;
      if (prevAuthSec !== undefined) process.env.AUTH_SECRET = prevAuthSec;
    }

    const conn = await createDatabaseConnection();
    await runMigrations(conn);
    const storage = new ObjectStorageService({ localBaseDir: './storage/test-sec-m1-artifacts' });
    const progressBus = new InMemoryProgressBus();
    const app = await buildApiApp({
      db: conn.db,
      dbDriver: conn.driver,
      storage,
      dispatcher: { enqueueAudit: async (id) => ({ bullJobId: `noop-${id}` }) },
      progressBus,
      ssrfOptions: { allowLoopbackForTesting: true, allowedPorts: undefined },
    });

    const health = await app.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('DENY');

    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'csrf-check@example.com', password: 'StrongPassword!123', name: 'CSRF User' },
    });
    expect(reg.statusCode).toBe(201);
    const token = (reg.json() as { token: string }).token;

    // Cross-origin cookie-authenticated POST must be blocked
    const crossOriginPost = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: {
        origin: 'https://evil-attacker.example',
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
      },
      payload: { name: 'Blocked Project' },
    });
    expect(crossOriginPost.statusCode).toBe(403);

    // GSC OAuth callback without valid state must fail with 400
    const badOauth = await app.inject({
      method: 'GET',
      url: '/api/integrations/gsc/callback?code=dummy&state=tampered-state',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(badOauth.statusCode).toBe(400);

    await app.close();
    await conn.close();
  });
});
