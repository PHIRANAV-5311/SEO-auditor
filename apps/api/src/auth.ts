import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  and,
  eq,
  gt,
  organizationMembers,
  organizations,
  projects,
  sessions,
  users,
  type AppDatabase,
} from '@seo-auditor/database';

const scryptAsync = promisify(scrypt);
export const SESSION_COOKIE_NAME = 'seo_auditor_session';

export interface AuthContext {
  sessionId: string;
  userId: string | null;
  organizationId: string;
  isGuest: boolean;
  role: 'user' | 'admin';
  email?: string;
  name?: string;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  if (expected.length !== derived.length) return false;
  return timingSafeEqual(expected, derived);
}

export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function extractBearerOrCookieToken(req: FastifyRequest): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  return cookieToken && cookieToken.length > 10 ? cookieToken : null;
}

export function setSessionCookie(reply: FastifyReply, token: string, maxAgeSeconds: number): void {
  const isProd = process.env.NODE_ENV === 'production';
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: maxAgeSeconds,
  });
}

export async function resolveAuthContext(db: AppDatabase, req: FastifyRequest): Promise<AuthContext | null> {
  const rawToken = extractBearerOrCookieToken(req);
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const [session] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)));

  if (!session || !session.organizationId) return null;

  if (session.userId) {
    const [user] = await db.select().from(users).where(eq(users.id, session.userId));
    if (!user) return null;
    return {
      sessionId: session.id,
      userId: user.id,
      organizationId: session.organizationId,
      isGuest: session.isGuest,
      role: user.role === 'admin' ? 'admin' : 'user',
      email: user.email,
      name: user.name,
    };
  }

  return {
    sessionId: session.id,
    userId: null,
    organizationId: session.organizationId,
    isGuest: true,
    role: 'user',
  };
}

export async function createGuestSession(
  db: AppDatabase,
  reply: FastifyReply,
): Promise<{ auth: AuthContext; rawToken: string; defaultProjectId: string }> {
  const [org] = await db
    .insert(organizations)
    .values({
      name: 'Guest Workspace',
      slug: `guest-${randomBytes(6).toString('hex')}`,
      isPersonal: true,
    })
    .returning();

  const [project] = await db
    .insert(projects)
    .values({
      organizationId: org!.id,
      name: 'Default Project',
      description: 'Guest audit workspace (limited retention)',
    })
    .returning();

  const rawToken = generateSessionToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7-day guest retention
  const [sess] = await db
    .insert(sessions)
    .values({
      tokenHash: hashToken(rawToken),
      organizationId: org!.id,
      isGuest: true,
      expiresAt,
    })
    .returning();

  setSessionCookie(reply, rawToken, 7 * 24 * 60 * 60);

  return {
    auth: {
      sessionId: sess!.id,
      userId: null,
      organizationId: org!.id,
      isGuest: true,
      role: 'user',
    },
    rawToken,
    defaultProjectId: project!.id,
  };
}

export async function createUserAccountAndSession(params: {
  db: AppDatabase;
  email: string;
  password: string;
  name: string;
  organizationName?: string;
}): Promise<{ userId: string; organizationId: string; rawToken: string; sessionId: string }> {
  const passwordHash = await hashPassword(params.password);
  const [user] = await params.db
    .insert(users)
    .values({
      email: params.email.toLowerCase(),
      passwordHash,
      name: params.name,
      isGuest: false,
    })
    .returning();

  const orgName = params.organizationName?.trim() || `${params.name}'s Workspace`;
  const [org] = await params.db
    .insert(organizations)
    .values({
      name: orgName,
      slug: `org-${randomBytes(6).toString('hex')}`,
      isPersonal: true,
    })
    .returning();

  await params.db.insert(organizationMembers).values({
    organizationId: org!.id,
    userId: user!.id,
    role: 'owner',
  });

  await params.db.insert(projects).values({
    organizationId: org!.id,
    name: 'Default Project',
    createdByUserId: user!.id,
  });

  const rawToken = generateSessionToken();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const [sess] = await params.db
    .insert(sessions)
    .values({
      tokenHash: hashToken(rawToken),
      userId: user!.id,
      organizationId: org!.id,
      isGuest: false,
      expiresAt,
    })
    .returning();

  return {
    userId: user!.id,
    organizationId: org!.id,
    rawToken,
    sessionId: sess!.id,
  };
}

/**
 * Idempotently creates or updates the master R&D Admin account when configured via environment variables.
 */
export async function ensureAdminAccount(params: {
  db: AppDatabase;
  email: string;
  password: string;
  name?: string;
}): Promise<{ userId: string; organizationId: string; email: string }> {
  const normalizedEmail = params.email.toLowerCase();
  const passwordHash = await hashPassword(params.password);
  const displayName = params.name?.trim() || 'CERBOVANT R&D Master Admin';

  const [existing] = await params.db.select().from(users).where(eq(users.email, normalizedEmail));
  if (existing) {
    await params.db
      .update(users)
      .set({
        passwordHash,
        name: displayName,
        role: 'admin',
        isGuest: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));

    const [proj] = await params.db
      .select()
      .from(projects)
      .where(eq(projects.createdByUserId, existing.id))
      .limit(1);

    let organizationId = proj?.organizationId;
    if (!organizationId) {
      const [org] = await params.db
        .insert(organizations)
        .values({
          name: 'CERBOVANT R&D Master Workspace',
          slug: `rnd-master-${randomBytes(4).toString('hex')}`,
          isPersonal: false,
        })
        .returning();
      organizationId = org!.id;
      await params.db.insert(organizationMembers).values({
        organizationId,
        userId: existing.id,
        role: 'owner',
      });
      await params.db.insert(projects).values({
        organizationId,
        name: 'R&D Master Project',
        createdByUserId: existing.id,
      });
    }

    return { userId: existing.id, organizationId, email: normalizedEmail };
  }

  const [user] = await params.db
    .insert(users)
    .values({
      email: normalizedEmail,
      passwordHash,
      name: displayName,
      role: 'admin',
      isGuest: false,
    })
    .returning();

  const [org] = await params.db
    .insert(organizations)
    .values({
      name: 'CERBOVANT R&D Master Workspace',
      slug: `rnd-master-${randomBytes(4).toString('hex')}`,
      isPersonal: false,
    })
    .returning();

  await params.db.insert(organizationMembers).values({
    organizationId: org!.id,
    userId: user!.id,
    role: 'owner',
  });

  await params.db.insert(projects).values({
    organizationId: org!.id,
    name: 'R&D Master Project',
    description: 'Master Research & Development workspace',
    createdByUserId: user!.id,
  });

  return { userId: user!.id, organizationId: org!.id, email: normalizedEmail };
}
