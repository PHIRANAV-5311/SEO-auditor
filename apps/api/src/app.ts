import { EventEmitter } from 'node:events';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import {
  auditConfigSchema,
  classifyTelemetryPageType,
  CRAWLER_REGISTRY,
  createAuditRequestSchema,
  CURRENT_RUBRIC,
  DEFAULT_AUDIT_CONFIG,
  forgotPasswordRequestSchema,
  formatTelemetryUrlLabel,
  loginRequestSchema,
  normalizeUrlPreserveParams,
  registerRequestSchema,
  resetPasswordRequestSchema,
  SCORING_RULES,
  simulateProjectionSchema,
  updateFixStatusSchema,
  upsertIntegrationSchema,
  type AuditProgressEvent,
  type AuditTelemetryResponse,
  type CrawlCoverageSummary,
  type CrawlerTelemetryEvent,
  type CrawlerTopologyNode,
  type CrawlerTopologyRoute,
  type FixStatus,
  type NormalizedFinding,
  type OverallScoreResult,
  type RecommendationItem,
} from '@seo-auditor/shared';
import {
  and,
  auditEvents,
  auditFindings,
  auditJobs,
  audits,
  crawledPages,
  crawlSessions,
  desc,
  discoveredUrls,
  eq,
  findingEvidence,
  fixStates,
  integrationConnections,
  organizations,
  overallScores,
  passwordResetTokens,
  pillarScores,
  projects,
  recommendations,
  redirectChains,
  reportArtifacts,
  robotsSnapshots,
  sessions,
  sitemapRecords,
  users,
  websites,
  type AppDatabase,
} from '@seo-auditor/database';
import { SsrfBlockedError, validateAndResolveUrl, type SsrfValidationOptions } from '@seo-auditor/crawler';
import { buildGscAuthUrl, encryptCredentials, exchangeGscCode } from '@seo-auditor/integrations';
import { simulateScoreProjection } from '@seo-auditor/scoring-engine';
import { ObjectStorageService } from '@seo-auditor/report-engine';
import { AUDIT_QUEUE_NAME, executeAuditPipeline } from '@seo-auditor/worker';
import {
  createGuestSession,
  createUserAccountAndSession,
  generateSessionToken,
  hashPassword,
  hashToken,
  resolveAuthContext,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyPassword,
} from './auth.js';

export interface JobDispatcher {
  enqueueAudit(auditId: string): Promise<{ bullJobId: string }>;
  close?: () => Promise<void>;
}

export interface ProgressBus {
  publish(event: AuditProgressEvent): Promise<void>;
  subscribe(auditId: string, handler: (event: AuditProgressEvent) => void): () => void;
  close?: () => Promise<void>;
}

export class InMemoryProgressBus implements ProgressBus {
  private readonly emitter = new EventEmitter();

  async publish(event: AuditProgressEvent): Promise<void> {
    this.emitter.emit(event.auditId, event);
  }

  subscribe(auditId: string, handler: (event: AuditProgressEvent) => void): () => void {
    this.emitter.on(auditId, handler);
    return () => {
      this.emitter.off(auditId, handler);
    };
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}

export class RedisProgressBus implements ProgressBus {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private readonly emitter = new EventEmitter();

  constructor(redisUrl: string) {
    this.pub = new Redis(redisUrl);
    this.sub = new Redis(redisUrl);
    this.sub.psubscribe('audit:progress:*').catch(() => undefined);
    this.sub.on('pmessage', (_pattern, channel, message) => {
      const auditId = channel.replace('audit:progress:', '');
      try {
        const parsed = JSON.parse(message) as AuditProgressEvent;
        this.emitter.emit(auditId, parsed);
      } catch {
        // ignore malformed message
      }
    });
  }

  async publish(event: AuditProgressEvent): Promise<void> {
    await this.pub.publish(`audit:progress:${event.auditId}`, JSON.stringify(event));
  }

  subscribe(auditId: string, handler: (event: AuditProgressEvent) => void): () => void {
    this.emitter.on(auditId, handler);
    return () => {
      this.emitter.off(auditId, handler);
    };
  }

  async close(): Promise<void> {
    await this.pub.quit();
    await this.sub.quit();
  }
}

export function createBullMqDispatcher(redisUrl: string): JobDispatcher {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(AUDIT_QUEUE_NAME, {
    connection: connection as never,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: { count: 200 },
      removeOnFail: { count: 200 },
    },
  });

  return {
    async enqueueAudit(auditId: string) {
      const job = await queue.add(
        'run-audit',
        { auditId },
        { jobId: `audit-${auditId}` },
      );
      return { bullJobId: String(job.id) };
    },
    async close() {
      await queue.close();
      await connection.quit();
    },
  };
}

export function createInProcessDispatcher(
  db: AppDatabase,
  storage: ObjectStorageService,
  progressBus: ProgressBus,
  ssrfOptions: SsrfValidationOptions = {},
  fetchImpl?: typeof fetch,
): JobDispatcher {
  return {
    async enqueueAudit(auditId: string) {
      const bullJobId = `inproc-${auditId}`;
      setImmediate(() => {
        executeAuditPipeline(
          {
            db,
            storage,
            publishProgress: (ev) => progressBus.publish(ev),
            ssrfOptions,
            fetchImpl,
          },
          auditId,
        ).catch((err) => {
          console.error('[InProcessWorker] Audit failed:', err);
        });
      });
      return { bullJobId };
    },
  };
}

export interface BuildAppOptions {
  db: AppDatabase;
  dbDriver: 'pg' | 'pglite';
  storage: ObjectStorageService;
  dispatcher: JobDispatcher;
  progressBus: ProgressBus;
  ssrfOptions?: SsrfValidationOptions;
  corsOrigins?: string[];
}

const DEV_ONLY_FALLBACK_SECRET = 'seonexa-local-dev-only-key-32-chars';

export function getIntegrationEncryptionSecret(): string {
  const configured = process.env.INTEGRATION_ENCRYPTION_KEY?.trim() || process.env.AUTH_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32 || configured.includes('replace-with') || configured === 'dev-secret-change-me') {
      throw new Error('FATAL: INTEGRATION_ENCRYPTION_KEY or AUTH_SECRET (>= 32 chars) must be set in production.');
    }
    return configured;
  }
  return configured && configured.length >= 16 ? configured : DEV_ONLY_FALLBACK_SECRET;
}

export function getAuthSigningSecret(): string {
  const configured = process.env.AUTH_SECRET?.trim() || process.env.INTEGRATION_ENCRYPTION_KEY?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32 || configured.includes('replace-with') || configured === 'dev-secret-change-me') {
      throw new Error('FATAL: AUTH_SECRET (>= 32 chars) must be set in production.');
    }
    return configured;
  }
  return configured && configured.length >= 16 ? configured : DEV_ONLY_FALLBACK_SECRET;
}

const GSC_OAUTH_STATE_COOKIE = 'seonexa_gsc_oauth_state';

export async function buildApiApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const { db, storage, dispatcher, progressBus } = opts;
  const ssrfOptions = opts.ssrfOptions ?? {};
  // Validate production secrets immediately on app construction
  getIntegrationEncryptionSecret();
  getAuthSigningSecret();

  const app = Fastify({ logger: false });

  const allowedOrigins =
    opts.corsOrigins ??
    (process.env.CORS_ORIGINS?.split(',').map((s) => s.trim()) ?? [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);

  await app.register(cookie);
  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
  });
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // HTTP Security Headers on all API responses
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (process.env.NODE_ENV === 'production') {
      reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
  });

  // CSRF Origin validation for cookie-authenticated state-changing requests
  app.addHook('preHandler', async (req, reply) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
    const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
    const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE_NAME]);
    if (hasSessionCookie && !hasBearer) {
      const origin = req.headers.origin;
      if (origin && !allowedOrigins.includes(origin)) {
        return reply.status(403).send({ error: 'Forbidden: cross-origin state mutation blocked.' });
      }
    }
  });

  const docsEnabled = process.env.NODE_ENV !== 'production' || process.env.ENABLE_OPENAPI_DOCS === 'true';
  if (docsEnabled) {
    await app.register(swagger, {
      openapi: {
        info: {
          title: 'CERBOVANT V4 API',
          description: 'Production-grade SEO & AEO Website Intelligence API',
          version: '4.0.0',
        },
      },
    });
    await app.register(swaggerUi, {
      routePrefix: '/docs',
    });

    app.get('/openapi.json', async () => app.swagger());
  }

  // Health Check
  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'api',
    version: '4.0.0',
    dbDriver: opts.dbDriver,
    storageProvider: storage.provider,
    timestamp: new Date().toISOString(),
  }));

  // AUTH ROUTES
  const authRateLimit = { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } };

  app.post('/api/auth/register', authRateLimit, async (req, reply) => {
    const parsed = registerRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', details: parsed.error.flatten() });
    }
    const email = parsed.data.email.toLowerCase();
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) {
      return reply.status(409).send({ error: 'An account with this email already exists.' });
    }

    const created = await createUserAccountAndSession({
      db,
      email,
      password: parsed.data.password,
      name: parsed.data.name,
      organizationName: parsed.data.organizationName,
    });
    setSessionCookie(reply, created.rawToken, 30 * 24 * 60 * 60);
    return reply.status(201).send({
      user: { id: created.userId, email, name: parsed.data.name, role: 'user' },
      organizationId: created.organizationId,
      token: created.rawToken,
    });
  });

  app.post('/api/auth/login', authRateLimit, async (req, reply) => {
    const parsed = loginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Validation error', details: parsed.error.flatten() });
    }
    const email = parsed.data.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email));
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return reply.status(401).send({ error: 'Invalid email or password.' });
    }

    const [orgRow] = await db
      .select()
      .from(projects)
      .where(eq(projects.createdByUserId, user.id))
      .limit(1);

    let organizationId = orgRow?.organizationId;
    if (!organizationId) {
      const [newOrg] = await db
        .insert(organizations)
        .values({ name: `${user.name}'s Workspace`, slug: `org-${randomUUID().slice(0, 8)}`, isPersonal: true })
        .returning();
      organizationId = newOrg!.id;
    }

    const rawToken = generateSessionToken();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({
      tokenHash: hashToken(rawToken),
      userId: user.id,
      organizationId,
      isGuest: false,
      expiresAt,
    });
    setSessionCookie(reply, rawToken, 30 * 24 * 60 * 60);
    return {
      user: { id: user.id, email: user.email, name: user.name, role: user.role === 'admin' ? 'admin' : 'user' },
      organizationId,
      token: rawToken,
    };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (auth) {
      await db.delete(sessions).where(eq(sessions.id, auth.sessionId));
    }
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) {
      return reply.status(401).send({ error: 'Not authenticated' });
    }
    return {
      userId: auth.userId,
      organizationId: auth.organizationId,
      isGuest: auth.isGuest,
      role: auth.role,
      email: auth.email ?? null,
      name: auth.name ?? (auth.isGuest ? 'Guest User' : null),
    };
  });

  app.post('/api/auth/forgot-password', authRateLimit, async (req, reply) => {
    const parsed = forgotPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid email' });
    }
    const [user] = await db.select().from(users).where(eq(users.email, parsed.data.email.toLowerCase()));
    if (user) {
      const rawReset = generateSessionToken();
      await db.insert(passwordResetTokens).values({
        userId: user.id,
        tokenHash: hashToken(rawReset),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
    }
    return {
      ok: true,
      message: 'If an account matches that email, a password reset link has been issued.',
    };
  });

  app.post('/api/auth/reset-password', authRateLimit, async (req, reply) => {
    const parsed = resetPasswordRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid reset payload' });
    }
    const [prt] = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, hashToken(parsed.data.token)));

    if (!prt || prt.usedAt || prt.expiresAt < new Date()) {
      return reply.status(400).send({ error: 'Reset token is invalid or expired.' });
    }

    await db
      .update(users)
      .set({ passwordHash: await hashPassword(parsed.data.newPassword), updatedAt: new Date() })
      .where(eq(users.id, prt.userId));
    await db.update(passwordResetTokens).set({ usedAt: new Date() }).where(eq(passwordResetTokens.id, prt.id));
    return { ok: true };
  });

  // Helper to verify audit ownership strictly at organization boundary (master admin has instance-wide R&D control)
  async function requireAuthorizedAudit(req: FastifyRequest, reply: FastifyReply, auditId: string) {
    const auth = await resolveAuthContext(db, req);
    if (!auth) {
      reply.status(401).send({ error: 'Authentication or active audit session required.' });
      return null;
    }
    const [auditRow] = await db.select().from(audits).where(eq(audits.id, auditId));
    if (!auditRow) {
      reply.status(404).send({ error: 'Audit not found.' });
      return null;
    }
    if (auth.role !== 'admin' && auditRow.organizationId !== auth.organizationId) {
      reply.status(403).send({ error: 'Forbidden: audit belongs to another workspace.' });
      return null;
    }
    return { auth, audit: auditRow };
  }

  async function requireMasterAdmin(req: FastifyRequest, reply: FastifyReply) {
    const auth = await resolveAuthContext(db, req);
    if (!auth) {
      reply.status(401).send({ error: 'Authentication required.' });
      return null;
    }
    if (auth.role !== 'admin') {
      reply.status(403).send({ error: 'Forbidden: Master Admin role required.' });
      return null;
    }
    return auth;
  }

  // PROJECTS
  app.get('/api/projects', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) return reply.status(401).send({ error: 'Authentication required' });
    const rows = await db
      .select()
      .from(projects)
      .where(eq(projects.organizationId, auth.organizationId))
      .orderBy(desc(projects.createdAt));
    return { projects: rows };
  });

  app.post('/api/projects', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) return reply.status(401).send({ error: 'Authentication required' });
    const body = (req.body ?? {}) as { name?: string; description?: string };
    if (!body.name?.trim()) return reply.status(400).send({ error: 'Project name is required' });

    const [created] = await db
      .insert(projects)
      .values({
        organizationId: auth.organizationId,
        name: body.name.trim(),
        description: body.description?.trim() ?? null,
        createdByUserId: auth.userId,
      })
      .returning();
    return reply.status(201).send({ project: created });
  });

  // CREATE AUDIT
  app.post('/api/audits', async (req, reply) => {
    const parsed = createAuditRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid audit request', details: parsed.error.flatten() });
    }

    let normalized;
    try {
      normalized = normalizeUrlPreserveParams(parsed.data.url);
    } catch (err) {
      return reply.status(400).send({ error: (err as Error).message });
    }

    try {
      await validateAndResolveUrl(normalized.normalizedUrl, ssrfOptions);
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        return reply.status(400).send({ error: err.message });
      }
      return reply.status(400).send({ error: (err as Error).message });
    }

    let auth = await resolveAuthContext(db, req);
    let defaultProjectId: string | undefined;
    let issuedGuestToken: string | undefined;

    if (!auth) {
      const guest = await createGuestSession(db, reply);
      auth = guest.auth;
      defaultProjectId = guest.defaultProjectId;
      issuedGuestToken = guest.rawToken;
    }

    const config = auditConfigSchema.parse({
      ...DEFAULT_AUDIT_CONFIG,
      ...(parsed.data.config ?? {}),
    });

    // Large audits (> 500 pages) require registered non-guest account for abuse protection
    if (config.maxPages > 500 && auth.isGuest) {
      return reply.status(403).send({
        error: 'Audits larger than 500 pages require a registered account to enforce crawl quotas.',
      });
    }

    // Clamp advanced R&D overrides for non-admin accounts
    if (auth.role !== 'admin') {
      if (config.concurrency > 15) config.concurrency = 15;
      if (config.maxRenderPages !== undefined && config.maxRenderPages > 25) {
        config.maxRenderPages = 25;
      }
    }

    let projectId = parsed.data.projectId ?? defaultProjectId;
    if (!projectId) {
      const [firstProj] = await db
        .select()
        .from(projects)
        .where(eq(projects.organizationId, auth.organizationId))
        .limit(1);
      if (firstProj) {
        projectId = firstProj.id;
      } else {
        const [newProj] = await db
          .insert(projects)
          .values({
            organizationId: auth.organizationId,
            name: 'Default Project',
            createdByUserId: auth.userId,
          })
          .returning();
        projectId = newProj!.id;
      }
    }

    // Verify project belongs to auth.organizationId
    const [projCheck] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, auth.organizationId)));
    if (!projCheck) {
      return reply.status(403).send({ error: 'Project does not belong to your workspace.' });
    }

    // Upsert website
    let [site] = await db
      .select()
      .from(websites)
      .where(and(eq(websites.projectId, projectId), eq(websites.origin, normalized.origin)));
    if (!site) {
      const [insertedSite] = await db
        .insert(websites)
        .values({
          organizationId: auth.organizationId,
          projectId,
          origin: normalized.origin,
          hostname: normalized.hostname,
          displayName: normalized.hostname,
        })
        .returning();
      site = insertedSite!;
    }

    const [auditRow] = await db
      .insert(audits)
      .values({
        organizationId: auth.organizationId,
        projectId,
        websiteId: site.id,
        createdByUserId: auth.userId,
        guestSessionId: auth.isGuest ? auth.sessionId : null,
        targetUrl: normalized.normalizedUrl,
        normalizedOrigin: normalized.origin,
        status: 'queued',
        currentStage: 'queued',
        configJson: config,
      })
      .returning();

    const dispatched = await dispatcher.enqueueAudit(auditRow!.id);
    await db.insert(auditJobs).values({
      auditId: auditRow!.id,
      queueName: AUDIT_QUEUE_NAME,
      bullJobId: dispatched.bullJobId,
      stage: 'queued',
      status: 'waiting',
    });

    return reply.status(201).send({
      audit: auditRow,
      guestSessionToken: issuedGuestToken,
    });
  });

  // LIST AUDITS
  app.get<{ Querystring: { scope?: string } }>('/api/audits', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) return reply.status(401).send({ error: 'Authentication required' });

    const showAllForAdmin = auth.role === 'admin' && req.query.scope === 'all';
    const rows = showAllForAdmin
      ? await db.select().from(audits).orderBy(desc(audits.createdAt)).limit(100)
      : await db
          .select()
          .from(audits)
          .where(eq(audits.organizationId, auth.organizationId))
          .orderBy(desc(audits.createdAt))
          .limit(50);

    const enriched = await Promise.all(
      rows.map(async (a) => {
        const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, a.id));
        const [cs] = await db.select().from(crawlSessions).where(eq(crawlSessions.auditId, a.id));
        return {
          ...a,
          seoHealthScore: ov?.seoHealthScore ?? null,
          aeoReadinessScore: ov?.aeoReadinessScore ?? null,
          measurementCoverage: ov?.measurementCoverage ?? null,
          coverage: cs?.coverageJson ?? null,
        };
      }),
    );

    return { audits: enriched };
  });

  // GET AUDIT METADATA
  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;
    const [cs] = await db.select().from(crawlSessions).where(eq(crawlSessions.auditId, ctx.audit.id));
    const events = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.auditId, ctx.audit.id))
      .orderBy(auditEvents.createdAt);
    return {
      audit: ctx.audit,
      crawlSession: cs ?? null,
      events,
    };
  });

  // SSE PROGRESS STREAM (with full persisted history replay for browser refresh/reconnect!)
  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/progress', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const reqOrigin = req.headers.origin;
    const sseHeaders: Record<string, string> = {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      Vary: 'Origin',
    };
    if (reqOrigin && allowedOrigins.includes(reqOrigin)) {
      sseHeaders['Access-Control-Allow-Origin'] = reqOrigin;
      sseHeaders['Access-Control-Allow-Credentials'] = 'true';
    }

    reply.hijack();
    reply.raw.writeHead(200, sseHeaders);
    reply.raw.write(': connected\n\n');

    const sendEvent = (event: AuditProgressEvent) => {
      reply.raw.write(`id: ${event.id}\n`);
      reply.raw.write(`event: progress\n`);
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    const pastEvents = await db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.auditId, ctx.audit.id))
      .orderBy(auditEvents.createdAt);

    for (const ev of pastEvents) {
      const rawMetrics = ev.metricsJson as (AuditProgressEvent['metrics'] & { telemetry?: CrawlerTelemetryEvent }) | null;
      const telemetry = rawMetrics?.telemetry;
      sendEvent({
        id: ev.id,
        auditId: ev.auditId,
        stage: ev.stage as AuditProgressEvent['stage'],
        message: ev.message,
        metrics: rawMetrics ?? undefined,
        telemetry,
        timestamp: ev.createdAt.toISOString(),
      });
    }

    if (['completed', 'failed', 'cancelled'].includes(ctx.audit.status)) {
      reply.raw.write(`event: done\ndata: ${JSON.stringify({ status: ctx.audit.status })}\n\n`);
      reply.raw.end();
      return;
    }

    const unsubscribe = progressBus.subscribe(ctx.audit.id, (ev) => {
      sendEvent(ev);
      if (['completed', 'failed', 'cancelled'].includes(ev.stage)) {
        reply.raw.write(`event: done\ndata: ${JSON.stringify({ status: ev.stage })}\n\n`);
        unsubscribe();
        clearInterval(heartbeat);
        reply.raw.end();
      }
    });

    const heartbeat = setInterval(() => {
      reply.raw.write(': keepalive\n\n');
    }, 15000);

    req.raw.on('close', () => {
      unsubscribe();
      clearInterval(heartbeat);
    });
  });

  // FULL RESULTS BUNDLE
  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/results', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, ctx.audit.id));
    const pillars = await db.select().from(pillarScores).where(eq(pillarScores.auditId, ctx.audit.id));
    const [cs] = await db.select().from(crawlSessions).where(eq(crawlSessions.auditId, ctx.audit.id));
    const [robots] = await db.select().from(robotsSnapshots).where(eq(robotsSnapshots.auditId, ctx.audit.id));
    const sitemaps = await db.select().from(sitemapRecords).where(eq(sitemapRecords.auditId, ctx.audit.id));
    const recs = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.auditId, ctx.audit.id))
      .orderBy(recommendations.rank);
    const fixes = await db.select().from(fixStates).where(eq(fixStates.auditId, ctx.audit.id));
    const [pdfArtifact] = await db
      .select()
      .from(reportArtifacts)
      .where(and(eq(reportArtifacts.auditId, ctx.audit.id), eq(reportArtifacts.artifactType, 'pdf_report')));

    const fixMap = new Map(fixes.map((f) => [f.issueFamily, f.status as FixStatus]));

    return {
      audit: ctx.audit,
      crawlSession: cs ?? null,
      robotsSnapshot: robots ?? null,
      sitemaps,
      overallScore: ov ?? null,
      pillarScores: pillars,
      recommendations: recs.map((r) => ({
        ...r,
        fixStatus: fixMap.get(r.issueFamily) ?? 'open',
      })),
      pdfAvailable: Boolean(pdfArtifact),
    };
  });

  // PAGINATED CRAWLED PAGES
  app.get<{ Params: { auditId: string }; Querystring: { page?: string; limit?: string } }>(
    '/api/audits/:auditId/pages',
    async (req, reply) => {
      const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
      if (!ctx) return;
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 25)));
      const offset = (page - 1) * limit;

      const rows = await db
        .select()
        .from(crawledPages)
        .where(eq(crawledPages.auditId, ctx.audit.id))
        .limit(limit)
        .offset(offset);

      const discRows = await db
        .select()
        .from(discoveredUrls)
        .where(eq(discoveredUrls.auditId, ctx.audit.id))
        .limit(limit)
        .offset(offset);

      return { page, limit, pages: rows, discoveredUrls: discRows };
    },
  );

  // PERSISTED CRAWLER TELEMETRY & TOPOLOGY (powers Earth Radar, Crawler Network, and Route Telemetry)
  app.get<{ Params: { auditId: string } }>(
    '/api/audits/:auditId/telemetry',
    async (req, reply): Promise<AuditTelemetryResponse | void> => {
      const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
      if (!ctx) return;

      const seedOrigin = ctx.audit.normalizedOrigin;
      const pagesRows = await db
        .select({
          id: crawledPages.id,
          discoveredUrlId: crawledPages.discoveredUrlId,
          url: crawledPages.url,
          finalUrl: crawledPages.finalUrl,
          statusCode: crawledPages.statusCode,
          responseTimeMs: crawledPages.responseTimeMs,
          title: crawledPages.title,
          createdAt: crawledPages.createdAt,
        })
        .from(crawledPages)
        .where(eq(crawledPages.auditId, ctx.audit.id))
        .limit(250);

      // Load extracted links only for a bounded hub subset to avoid excessive JSON payload transfer
      const linkSourceRows = await db
        .select({
          url: crawledPages.url,
          createdAt: crawledPages.createdAt,
          extractedDataJson: crawledPages.extractedDataJson,
        })
        .from(crawledPages)
        .where(eq(crawledPages.auditId, ctx.audit.id))
        .limit(25);
      const linksByUrl = new Map(linkSourceRows.map((r) => [r.url, r.extractedDataJson]));

      const discRows = await db
        .select()
        .from(discoveredUrls)
        .where(eq(discoveredUrls.auditId, ctx.audit.id))
        .limit(350);

      const redirectRows = await db
        .select()
        .from(redirectChains)
        .where(eq(redirectChains.auditId, ctx.audit.id))
        .limit(150);

      const discByUrl = new Map(discRows.map((d) => [d.normalizedUrl, d]));
      const redirByStart = new Map(redirectRows.map((r) => [r.startUrl, r]));
      const pageByUrl = new Map(pagesRows.map((p) => [p.url, p]));

      const nodeMap = new Map<string, CrawlerTopologyNode>();
      const routes: CrawlerTopologyRoute[] = [];
      const seenEdges = new Set<string>();
      const MAX_NODES = 350;
      const MAX_ROUTES = 750;

      const ensureNode = (
        url: string,
        opts: {
          depth?: number;
          discoveryMethod?: string;
          processed?: boolean;
        } = {},
      ) => {
        const existing = nodeMap.get(url);
        if (existing) return existing;
        if (nodeMap.size >= MAX_NODES) return null;

        const crawled = pageByUrl.get(url);
        const disc = discByUrl.get(url);
        const redir = redirByStart.get(url);
        const statusCode = crawled?.statusCode ?? null;
        const depth = opts.depth ?? disc?.depth ?? 1;
        const hasRedirect = Boolean(redir) || (crawled ? crawled.finalUrl !== crawled.url : false);
        const isInternal = (() => {
          try {
            return new URL(url).origin === new URL(seedOrigin).origin;
          } catch {
            return false;
          }
        })();

        const node: CrawlerTopologyNode = {
          id: crawled?.id ?? disc?.id ?? `node-${nodeMap.size}`,
          url,
          label: formatTelemetryUrlLabel(url, seedOrigin),
          pageType: classifyTelemetryPageType({
            url,
            seedOrigin,
            statusCode,
            hasRedirect,
            processed: opts.processed ?? Boolean(crawled),
            depth,
          }),
          statusCode,
          crawlDepth: depth,
          discoveryMethod: opts.discoveryMethod ?? disc?.discoverySource ?? 'discovered_url',
          title: crawled?.title ?? null,
          responseTimeMs: crawled?.responseTimeMs ?? null,
          inboundCount: disc?.inboundInternalLinksCount ?? 0,
          outboundCount: 0,
          isInternal,
          redirectDestination: redir?.finalUrl ?? (crawled && crawled.finalUrl !== crawled.url ? crawled.finalUrl : null),
          errorMessage: disc?.outcome === 'failed' ? (disc.skipReason ?? 'Request failed') : null,
        };
        nodeMap.set(url, node);
        return node;
      };

      // 1. Seed / root node first
      const seedUrl = normalizeUrlPreserveParams(ctx.audit.targetUrl).normalizedUrl;
      ensureNode(seedUrl, { depth: 0, discoveryMethod: 'seed', processed: true });

      // 2. Ensure crawled pages and discovered URLs exist as nodes
      for (const p of pagesRows) {
        ensureNode(p.url, { processed: true });
      }
      for (const d of discRows) {
        if (nodeMap.size >= MAX_NODES) break;
        ensureNode(d.normalizedUrl, {
          depth: d.depth,
          discoveryMethod: d.discoverySource,
          processed: d.outcome !== 'discovered' && d.outcome !== 'skipped',
        });
      }

      // 3. Build routes from extracted links on bounded hub pages
      for (const srcPage of pagesRows) {
        if (routes.length >= MAX_ROUTES) break;
        const srcNode = nodeMap.get(srcPage.url);
        const discSrc = discByUrl.get(srcPage.url);
        const extracted = linksByUrl.get(srcPage.url) as {
          links?: Array<{
            resolvedUrl?: string | null;
            anchorText?: string | null;
            linkType?: string;
            isInternal?: boolean;
          }>;
        } | null | undefined;

        const links = extracted?.links ?? [];
        for (const lnk of links) {
          if (routes.length >= MAX_ROUTES) break;
          if (!lnk.resolvedUrl) continue;
          if (lnk.linkType && !['internal_http', 'external_http'].includes(lnk.linkType)) continue;

          const destUrl = lnk.resolvedUrl;
          const edgeKey = `${srcPage.url}::${destUrl}`;
          if (seenEdges.has(edgeKey)) continue;

          const destCrawled = pageByUrl.get(destUrl);
          const destDisc = discByUrl.get(destUrl);
          // Prioritize crawled/discovered URLs or key external links within cap
          if (!destCrawled && !destDisc && nodeMap.size >= MAX_NODES) continue;

          const destNode = ensureNode(destUrl, {
            depth: (discSrc?.depth ?? 0) + 1,
            discoveryMethod: lnk.isInternal === false ? 'external_link' : 'internal_html_link',
            processed: Boolean(destCrawled),
          });
          if (!destNode) continue;

          seenEdges.add(edgeKey);
          if (srcNode) srcNode.outboundCount += 1;
          destNode.inboundCount = Math.max(destNode.inboundCount, 1);

          const statusCode = destCrawled?.statusCode ?? null;
          const redir = redirByStart.get(destUrl);
          const hasRedirect = Boolean(redir) || (destCrawled ? destCrawled.finalUrl !== destCrawled.url : false) || (statusCode !== null && statusCode >= 300 && statusCode < 400);
          const state: CrawlerTopologyRoute['state'] =
            statusCode === 0 || (statusCode !== null && statusCode >= 400) || destDisc?.outcome === 'failed'
              ? 'error'
              : hasRedirect
                ? 'redirect'
                : statusCode !== null && statusCode >= 200 && statusCode < 300
                  ? 'success'
                  : 'pending';

          routes.push({
            id: `route-${routes.length + 1}`,
            routeNumber: routes.length + 1,
            sourceUrl: srcPage.url,
            sourceLabel: formatTelemetryUrlLabel(srcPage.url, seedOrigin),
            destinationUrl: destUrl,
            destinationLabel: formatTelemetryUrlLabel(destUrl, seedOrigin),
            httpStatus: statusCode,
            responseTimeMs: destCrawled?.responseTimeMs ?? null,
            discoveryMethod: destDisc?.discoverySource ?? (lnk.isInternal === false ? 'External link' : 'Internal HTML link'),
            crawlDepth: destDisc?.depth ?? (discSrc?.depth ?? 0) + 1,
            redirectDestination: redir?.finalUrl ?? (destCrawled && destCrawled.finalUrl !== destCrawled.url ? destCrawled.finalUrl : null),
            referrerUrl: srcPage.url,
            anchorText: lnk.anchorText ? lnk.anchorText.slice(0, 120) : null,
            isInternal: lnk.isInternal ?? destNode.isInternal,
            timestamp: (destCrawled?.createdAt ?? srcPage.createdAt).toISOString(),
            attemptNumber: 1,
            errorMessage: destDisc?.outcome === 'failed' ? (destDisc.skipReason ?? 'Request failed') : null,
            state,
          });
        }
      }

      // 4. Fallback: ensure any crawled/discovered URL not yet covered via HTML links gets a seed/sitemap/discovery route
      for (const node of nodeMap.values()) {
        if (routes.length >= MAX_ROUTES) break;
        if (node.url === seedUrl) continue;
        const alreadyTarget = routes.some((r) => r.destinationUrl === node.url);
        if (alreadyTarget) continue;

        const state: CrawlerTopologyRoute['state'] =
          node.statusCode === 0 || (node.statusCode !== null && node.statusCode >= 400) || node.errorMessage
            ? 'error'
            : node.redirectDestination || (node.statusCode !== null && node.statusCode >= 300 && node.statusCode < 400)
              ? 'redirect'
              : node.statusCode !== null && node.statusCode >= 200 && node.statusCode < 300
                ? 'success'
                : 'pending';

        routes.push({
          id: `route-${routes.length + 1}`,
          routeNumber: routes.length + 1,
          sourceUrl: seedUrl,
          sourceLabel: formatTelemetryUrlLabel(seedUrl, seedOrigin),
          destinationUrl: node.url,
          destinationLabel: node.label,
          httpStatus: node.statusCode,
          responseTimeMs: node.responseTimeMs,
          discoveryMethod: node.discoveryMethod,
          crawlDepth: node.crawlDepth,
          redirectDestination: node.redirectDestination,
          referrerUrl: seedUrl,
          anchorText: null,
          isInternal: node.isInternal,
          timestamp: (pageByUrl.get(node.url)?.createdAt ?? discByUrl.get(node.url)?.createdAt ?? ctx.audit.createdAt).toISOString(),
          attemptNumber: 1,
          errorMessage: node.errorMessage,
          state,
        });
      }

      let successfulCount = 0;
      let redirectedCount = 0;
      let failedCount = 0;
      for (const r of routes) {
        if (r.state === 'success') successfulCount++;
        else if (r.state === 'redirect') redirectedCount++;
        else if (r.state === 'error') failedCount++;
      }

      return {
        auditId: ctx.audit.id,
        seedOrigin,
        status: ctx.audit.status,
        nodes: Array.from(nodeMap.values()),
        routes,
        summary: {
          totalDiscovered: discRows.length || nodeMap.size,
          crawledCount: pagesRows.length,
          routeCount: routes.length,
          successfulCount,
          redirectedCount,
          failedCount,
          truncated: discRows.length >= 500 || pagesRows.length >= 350 || routes.length >= MAX_ROUTES,
        },
      };
    },
  );

  // FINDINGS + EVIDENCE
  app.get<{
    Params: { auditId: string };
    Querystring: { category?: string; severity?: string; page?: string; limit?: string };
  }>('/api/audits/:auditId/findings', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(1000, Math.max(1, Number(req.query.limit ?? 50)));
    const offset = (page - 1) * limit;

    const conditions = [eq(auditFindings.auditId, ctx.audit.id)];
    if (req.query.category) conditions.push(eq(auditFindings.category, req.query.category));
    if (req.query.severity) conditions.push(eq(auditFindings.severity, req.query.severity));

    const allMatchingFindings = await db
      .select({
        id: auditFindings.id,
        ruleId: auditFindings.ruleId,
        category: auditFindings.category,
        severity: auditFindings.severity,
        title: auditFindings.title,
        affectedUrl: auditFindings.affectedUrl,
      })
      .from(auditFindings)
      .where(and(...conditions));

    const findingsRows = await db
      .select()
      .from(auditFindings)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset);

    const evRows = await db.select().from(findingEvidence).where(eq(findingEvidence.auditId, ctx.audit.id));
    const evByFinding = new Map(evRows.map((e) => [e.findingId, e]));

    const severitySummary = { Critical: 0, High: 0, Medium: 0, Low: 0, Informational: 0 };
    const groupMap = new Map<
      string,
      {
        ruleId: string;
        category: string;
        severity: string;
        title: string;
        urls: Set<string>;
        rawOccurrencesCount: number;
        persistedRecordsCount: number;
        sampleUrl: string;
      }
    >();
    const allAffectedUrls = new Set<string>();
    let totalRawOccurrences = 0;

    for (const row of allMatchingFindings) {
      if (row.severity === 'Critical') severitySummary.Critical++;
      else if (row.severity === 'High') severitySummary.High++;
      else if (row.severity === 'Medium') severitySummary.Medium++;
      else if (row.severity === 'Informational') severitySummary.Informational++;
      else severitySummary.Low++;

      allAffectedUrls.add(row.affectedUrl);
      const ev = evByFinding.get(row.id);
      const matchOcc = ev?.detectedValue?.match(/^(\d+)\s+(?:informative images|generic internal anchors)/i);
      const occ = matchOcc ? Number(matchOcc[1]) : 1;
      totalRawOccurrences += occ;

      const grp = groupMap.get(row.ruleId) ?? {
        ruleId: row.ruleId,
        category: row.category,
        severity: row.severity,
        title: row.title,
        urls: new Set<string>(),
        rawOccurrencesCount: 0,
        persistedRecordsCount: 0,
        sampleUrl: row.affectedUrl,
      };
      grp.urls.add(row.affectedUrl);
      grp.rawOccurrencesCount += occ;
      grp.persistedRecordsCount++;
      groupMap.set(row.ruleId, grp);
    }

    return {
      page,
      limit,
      totalCount: allMatchingFindings.length,
      affectedPagesCount: allAffectedUrls.size,
      totalRawOccurrences,
      severitySummary,
      groupedSummary: Array.from(groupMap.values()).map((g) => ({
        ruleId: g.ruleId,
        category: g.category,
        severity: g.severity,
        title: g.title,
        affectedPagesCount: g.urls.size,
        rawOccurrencesCount: g.rawOccurrencesCount,
        persistedRecordsCount: g.persistedRecordsCount,
        sampleUrl: g.sampleUrl,
      })),
      findings: findingsRows.map((f) => ({
        ...f,
        evidence: evByFinding.get(f.id) ?? null,
      })),
    };
  });

  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/recommendations', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;
    const recs = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.auditId, ctx.audit.id))
      .orderBy(recommendations.rank);
    const fixes = await db.select().from(fixStates).where(eq(fixStates.auditId, ctx.audit.id));
    const fixMap = new Map(fixes.map((f) => [f.issueFamily, f]));
    return {
      recommendations: recs.map((r) => ({
        ...r,
        fixStatus: fixMap.get(r.issueFamily)?.status ?? 'open',
        fixNotes: fixMap.get(r.issueFamily)?.notes ?? null,
      })),
    };
  });

  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/scores', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;
    const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, ctx.audit.id));
    const pillars = await db.select().from(pillarScores).where(eq(pillarScores.auditId, ctx.audit.id));
    return { overallScore: ov ?? null, pillarScores: pillars };
  });

  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/projection', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;
    const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, ctx.audit.id));
    const inputs = (ov?.scoringInputsJson ?? {}) as { projection?: unknown };
    return { projection: inputs.projection ?? null };
  });

  app.post<{ Params: { auditId: string } }>(
    '/api/audits/:auditId/projection/simulate',
    async (req, reply) => {
      const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
      if (!ctx) return;

      const parsed = simulateProjectionSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid simulation payload' });
      }

      const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, ctx.audit.id));
      const pillars = await db.select().from(pillarScores).where(eq(pillarScores.auditId, ctx.audit.id));
      const findingsRows = await db.select().from(auditFindings).where(eq(auditFindings.auditId, ctx.audit.id));
      const evRows = await db.select().from(findingEvidence).where(eq(findingEvidence.auditId, ctx.audit.id));
      const evMap = new Map(evRows.map((e) => [e.findingId, e]));

      const normalizedFindings: NormalizedFinding[] = findingsRows.map((f) => {
        const ev = evMap.get(f.id);
        return {
          id: f.id,
          ruleId: f.ruleId,
          ruleVersion: f.ruleVersion,
          issueFamily: f.issueFamily,
          category: f.category as NormalizedFinding['category'],
          title: f.title,
          description: f.description,
          severity: f.severity as NormalizedFinding['severity'],
          confidence: f.confidence as NormalizedFinding['confidence'],
          confidenceExplanation: f.confidenceExplanation,
          detectionMethod: f.detectionMethod,
          source: f.source,
          isHeuristic: f.isHeuristic,
          affectedUrl: f.affectedUrl,
          remediationGuidance: f.remediationGuidance,
          timestamp: f.createdAt.toISOString(),
          evidence: {
            url: ev?.url ?? f.affectedUrl,
            detectedValue: ev?.detectedValue ?? '',
            expectedCondition: ev?.expectedCondition ?? '',
          },
        };
      });

      const pillarAvail = {
        technical: {
          available: pillars.find((p) => p.pillar === 'technical')?.available ?? false,
          reason: pillars.find((p) => p.pillar === 'technical')?.unavailableReason ?? undefined,
        },
        onpage: {
          available: pillars.find((p) => p.pillar === 'onpage')?.available ?? false,
          reason: pillars.find((p) => p.pillar === 'onpage')?.unavailableReason ?? undefined,
        },
        speed: {
          available: pillars.find((p) => p.pillar === 'speed')?.available ?? false,
          reason: pillars.find((p) => p.pillar === 'speed')?.unavailableReason ?? undefined,
        },
        offpage: {
          available: pillars.find((p) => p.pillar === 'offpage')?.available ?? false,
          reason: pillars.find((p) => p.pillar === 'offpage')?.unavailableReason ?? undefined,
        },
      };

      const inputs = (ov?.scoringInputsJson ?? {}) as { totalPagesEvaluated?: number };
      const projection = simulateScoreProjection(
        {
          totalPagesEvaluated: inputs.totalPagesEvaluated ?? 1,
          findings: normalizedFindings,
          pillarAvailability: pillarAvail,
          aeoScoreBreakdown: (ov?.aeoBreakdownJson ?? {
            score: 0,
            confidence: 'UNAVAILABLE',
            subscores: [],
            methodologyNote: '',
            disclaimer: '',
          }) as unknown as OverallScoreResult['aeoReadinessScore'],
        },
        parsed.data.resolvedIssueFamilies,
        false,
      );

      return { projection };
    },
  );

  // CANCEL AUDIT
  app.post<{ Params: { auditId: string } }>('/api/audits/:auditId/cancel', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    await db
      .update(audits)
      .set({ status: 'cancelled', currentStage: 'cancelled', updatedAt: new Date() })
      .where(eq(audits.id, ctx.audit.id));

    return { ok: true, status: 'cancelled' };
  });

  // UPDATE FIX STATUS (Does NOT increase measured score until verified by re-crawl!)
  app.post<{ Params: { auditId: string } }>('/api/audits/:auditId/fixes', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const parsed = updateFixStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid fix payload' });
    }

    await db
      .insert(fixStates)
      .values({
        auditId: ctx.audit.id,
        issueFamily: parsed.data.issueFamily,
        status: parsed.data.status,
        notes: parsed.data.notes ?? null,
        updatedByUserId: ctx.auth.userId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [fixStates.auditId, fixStates.issueFamily],
        set: {
          status: parsed.data.status,
          notes: parsed.data.notes ?? null,
          updatedByUserId: ctx.auth.userId,
          updatedAt: new Date(),
        },
      });

    return {
      ok: true,
      issueFamily: parsed.data.issueFamily,
      status: parsed.data.status,
      note: 'Fix status saved. Measured score remains unchanged until verified by a fresh re-crawl.',
    };
  });

  // RE-RUN AUDIT (creates linked child audit to verify fixes and compare history)
  app.post<{ Params: { auditId: string } }>('/api/audits/:auditId/rerun', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const [newAudit] = await db
      .insert(audits)
      .values({
        organizationId: ctx.audit.organizationId,
        projectId: ctx.audit.projectId,
        websiteId: ctx.audit.websiteId,
        createdByUserId: ctx.auth.userId,
        guestSessionId: ctx.auth.isGuest ? ctx.auth.sessionId : null,
        targetUrl: ctx.audit.targetUrl,
        normalizedOrigin: ctx.audit.normalizedOrigin,
        status: 'queued',
        currentStage: 'queued',
        configJson: ctx.audit.configJson,
        parentAuditId: ctx.audit.id,
      })
      .returning();

    const dispatched = await dispatcher.enqueueAudit(newAudit!.id);
    await db.insert(auditJobs).values({
      auditId: newAudit!.id,
      queueName: AUDIT_QUEUE_NAME,
      bullJobId: dispatched.bullJobId,
      stage: 'queued',
      status: 'waiting',
    });

    return reply.status(201).send({ audit: newAudit });
  });

  // DOWNLOAD PDF REPORT
  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/report', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const [artifact] = await db
      .select()
      .from(reportArtifacts)
      .where(and(eq(reportArtifacts.auditId, ctx.audit.id), eq(reportArtifacts.artifactType, 'pdf_report')));

    if (!artifact) {
      return reply.status(404).send({ error: 'PDF report is not yet available for this audit.' });
    }

    const pdfBuffer = await storage.getObject(artifact.storageKey);
    const filename = `seo-audit-${ctx.audit.id.slice(0, 8)}.pdf`;
    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    return reply.send(pdfBuffer);
  });

  // HISTORICAL AUDIT COMPARISON
  app.get<{ Params: { auditId: string } }>('/api/audits/:auditId/history', async (req, reply) => {
    const ctx = await requireAuthorizedAudit(req, reply, req.params.auditId);
    if (!ctx) return;

    const relatedAudits = await db
      .select()
      .from(audits)
      .where(and(eq(audits.websiteId, ctx.audit.websiteId), eq(audits.organizationId, ctx.audit.organizationId)))
      .orderBy(desc(audits.createdAt))
      .limit(20);

    const history = await Promise.all(
      relatedAudits.map(async (a) => {
        const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, a.id));
        const [cs] = await db.select().from(crawlSessions).where(eq(crawlSessions.auditId, a.id));
        const fRows = await db
          .select({ issueFamily: auditFindings.issueFamily })
          .from(auditFindings)
          .where(eq(auditFindings.auditId, a.id));
        return {
          auditId: a.id,
          status: a.status,
          rubricVersion: a.rubricVersion,
          createdAt: a.createdAt,
          completedAt: a.completedAt,
          seoHealthScore: ov?.seoHealthScore ?? null,
          measurementCoverage: ov?.measurementCoverage ?? null,
          aeoReadinessScore: ov?.aeoReadinessScore ?? null,
          coverage: (cs?.coverageJson as CrawlCoverageSummary | null) ?? null,
          issueFamilies: Array.from(new Set(fRows.map((f) => f.issueFamily))),
        };
      }),
    );

    const currentEntry = history.find((h) => h.auditId === ctx.audit.id);
    const previousEntry = history.find((h) => h.auditId !== ctx.audit.id && h.status === 'completed');

    let comparison = null;
    if (currentEntry && previousEntry) {
      const currSet = new Set(currentEntry.issueFamilies);
      const prevSet = new Set(previousEntry.issueFamilies);
      const resolvedFindings = previousEntry.issueFamilies.filter((f) => !currSet.has(f));
      const newFindings = currentEntry.issueFamilies.filter((f) => !prevSet.has(f));
      const compatible =
        currentEntry.rubricVersion === previousEntry.rubricVersion &&
        Math.abs((currentEntry.measurementCoverage ?? 0) - (previousEntry.measurementCoverage ?? 0)) <= 20;

      comparison = {
        previousAuditId: previousEntry.auditId,
        compatible,
        compatibilityNote: compatible
          ? 'Compatible rubric version and measurement coverage.'
          : 'Caution: Rubric version or measurement coverage changed significantly between audits.',
        scoreDelta:
          currentEntry.seoHealthScore !== null && previousEntry.seoHealthScore !== null
            ? Math.round((currentEntry.seoHealthScore - previousEntry.seoHealthScore) * 10) / 10
            : null,
        aeoDelta:
          currentEntry.aeoReadinessScore !== null && previousEntry.aeoReadinessScore !== null
            ? Math.round((currentEntry.aeoReadinessScore - previousEntry.aeoReadinessScore) * 10) / 10
            : null,
        resolvedFindings,
        newFindings,
      };
    }

    return { history, comparison };
  });

  // INTEGRATIONS
  app.get('/api/integrations/status', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    const orgConns = auth
      ? await db
          .select({
            id: integrationConnections.id,
            provider: integrationConnections.provider,
            label: integrationConnections.label,
            status: integrationConnections.status,
            lastVerifiedAt: integrationConnections.lastVerifiedAt,
          })
          .from(integrationConnections)
          .where(eq(integrationConnections.organizationId, auth.organizationId))
      : [];

    return {
      connections: orgConns,
      environmentAvailability: {
        pageSpeedConfigured: Boolean(process.env.PAGESPEED_API_KEY),
        backlinkProviderConfigured: Boolean(process.env.BACKLINK_PROVIDER && process.env.BACKLINK_PROVIDER_API_KEY),
        gscOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
        aiVisibilityConfigured: Boolean(process.env.AI_VISIBILITY_PROVIDER && process.env.AI_VISIBILITY_API_KEY),
      },
    };
  });

  app.post('/api/integrations', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) return reply.status(401).send({ error: 'Authentication required' });
    if (auth.isGuest) {
      return reply.status(403).send({ error: 'Register an account to persist API integrations.' });
    }
    const parsed = upsertIntegrationSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid integration payload', details: parsed.error.flatten() });
    }

    const encSecret = getIntegrationEncryptionSecret();
    const encrypted = encryptCredentials({ apiKey: parsed.data.apiKey }, encSecret);

    const [created] = await db
      .insert(integrationConnections)
      .values({
        organizationId: auth.organizationId,
        provider: parsed.data.provider,
        label: parsed.data.label ?? parsed.data.provider,
        encryptedCredentials: encrypted,
        metadataJson: parsed.data.metadata ?? null,
        status: 'connected',
        lastVerifiedAt: new Date(),
      })
      .returning({
        id: integrationConnections.id,
        provider: integrationConnections.provider,
        label: integrationConnections.label,
        status: integrationConnections.status,
      });

    return reply.status(201).send({ integration: created });
  });

  app.delete<{ Params: { id: string } }>('/api/integrations/:id', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) return reply.status(401).send({ error: 'Authentication required' });
    await db
      .delete(integrationConnections)
      .where(and(eq(integrationConnections.id, req.params.id), eq(integrationConnections.organizationId, auth.organizationId)));
    return { ok: true };
  });

  app.get('/api/integrations/gsc/auth-url', async (req, reply) => {
    const auth = await resolveAuthContext(db, req);
    if (!auth) return reply.status(401).send({ error: 'Authentication required' });
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:4000/api/integrations/gsc/callback';
    if (!clientId) {
      return reply.status(503).send({ error: 'GOOGLE_CLIENT_ID is not configured on the server.' });
    }
    const nonce = randomBytes(24).toString('base64url');
    const payload = `${nonce}.${auth.organizationId}`;
    const sig = createHmac('sha256', getAuthSigningSecret()).update(payload).digest('base64url');
    reply.setCookie(GSC_OAUTH_STATE_COOKIE, `${payload}.${sig}`, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 600,
    });
    const authUrl = buildGscAuthUrl({
      clientId,
      redirectUri,
      state: nonce,
    });
    return { authUrl };
  });

  app.get<{ Querystring: { code?: string; state?: string } }>(
    '/api/integrations/gsc/callback',
    async (req, reply) => {
      const auth = await resolveAuthContext(db, req);
      if (!auth) return reply.status(401).send({ error: 'Authentication required' });
      if (!req.query.code) return reply.status(400).send({ error: 'Missing OAuth code' });

      const stateCookie = req.cookies?.[GSC_OAUTH_STATE_COOKIE];
      reply.clearCookie(GSC_OAUTH_STATE_COOKIE, { path: '/' });
      const parts = stateCookie?.split('.') ?? [];
      if (parts.length !== 3 || !req.query.state) {
        return reply.status(400).send({ error: 'Invalid or missing OAuth state.' });
      }
      const [cookieNonce, cookieOrgId, cookieSig] = parts;
      const expectedSig = createHmac('sha256', getAuthSigningSecret())
        .update(`${cookieNonce}.${cookieOrgId}`)
        .digest('base64url');
      const sigBuf = Buffer.from(cookieSig ?? '');
      const expBuf = Buffer.from(expectedSig);
      if (
        sigBuf.length !== expBuf.length ||
        !timingSafeEqual(sigBuf, expBuf) ||
        cookieNonce !== req.query.state ||
        cookieOrgId !== auth.organizationId
      ) {
        return reply.status(400).send({ error: 'OAuth state verification failed.' });
      }

      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      const redirectUri = process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:4000/api/integrations/gsc/callback';
      if (!clientId || !clientSecret) {
        return reply.status(503).send({ error: 'Google Search Console OAuth is not configured.' });
      }

      const tokens = await exchangeGscCode({
        code: req.query.code,
        clientId,
        clientSecret,
        redirectUri,
      });
      const encSecret = getIntegrationEncryptionSecret();
      const encrypted = encryptCredentials(tokens, encSecret);

      await db.insert(integrationConnections).values({
        organizationId: auth.organizationId,
        provider: 'gsc',
        label: 'Google Search Console',
        encryptedCredentials: encrypted,
        status: 'connected',
        lastVerifiedAt: new Date(),
      });

      const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
      return reply.redirect(`${frontendUrl}/integrations?gsc=connected`);
    },
  );

  // R&D MASTER ADMIN CONTROL ROUTES
  app.get('/api/admin/overview', async (req, reply) => {
    const admin = await requireMasterAdmin(req, reply);
    if (!admin) return;

    const allUsers = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        isGuest: users.isGuest,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    const allOrgs = await db.select().from(organizations).orderBy(desc(organizations.createdAt));
    const allAudits = await db.select().from(audits).orderBy(desc(audits.createdAt)).limit(100);

    const enrichedAudits = await Promise.all(
      allAudits.map(async (a) => {
        const [ov] = await db.select().from(overallScores).where(eq(overallScores.auditId, a.id));
        const [cs] = await db.select().from(crawlSessions).where(eq(crawlSessions.auditId, a.id));
        return {
          ...a,
          seoHealthScore: ov?.seoHealthScore ?? null,
          aeoReadinessScore: ov?.aeoReadinessScore ?? null,
          measurementCoverage: ov?.measurementCoverage ?? null,
          coverage: cs?.coverageJson ?? null,
        };
      }),
    );

    return {
      system: {
        dbDriver: opts.dbDriver,
        storageProvider: storage.provider,
        crawlerUserAgent: process.env.CRAWLER_USER_AGENT ?? 'CERBOVANTBot/1.0 (+https://cerbovant.example.com/crawler)',
        counts: {
          users: allUsers.length,
          organizations: allOrgs.length,
          audits: allAudits.length,
        },
      },
      users: allUsers,
      organizations: allOrgs,
      audits: enrichedAudits,
      rubric: CURRENT_RUBRIC,
      scoringRules: Object.values(SCORING_RULES),
      crawlerRegistry: CRAWLER_REGISTRY,
    };
  });

  app.delete<{ Params: { auditId: string } }>('/api/admin/audits/:auditId', async (req, reply) => {
    const admin = await requireMasterAdmin(req, reply);
    if (!admin) return;
    await db.delete(audits).where(eq(audits.id, req.params.auditId));
    return { ok: true };
  });

  app.post<{ Params: { userId: string } }>('/api/admin/users/:userId/role', async (req, reply) => {
    const admin = await requireMasterAdmin(req, reply);
    if (!admin) return;
    const body = (req.body ?? {}) as { role?: string };
    if (body.role !== 'user' && body.role !== 'admin') {
      return reply.status(400).send({ error: 'Role must be "user" or "admin".' });
    }
    await db
      .update(users)
      .set({ role: body.role, updatedAt: new Date() })
      .where(eq(users.id, req.params.userId));
    return { ok: true, userId: req.params.userId, role: body.role };
  });

  return app;
}
