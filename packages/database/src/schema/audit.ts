import { pgTable, uuid, text, timestamp, jsonb, integer, index, uniqueIndex } from 'drizzle-orm/pg-core';
import type { AuditConfig } from '@seo-auditor/shared';
import { organizations, users } from './auth.js';

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('projects_org_idx').on(t.organizationId)],
);

export const websites = pgTable(
  'websites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    origin: text('origin').notNull(),
    hostname: text('hostname').notNull(),
    displayName: text('display_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('websites_project_origin_idx').on(t.projectId, t.origin)],
);

export const audits = pgTable(
  'audits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    websiteId: uuid('website_id')
      .notNull()
      .references(() => websites.id, { onDelete: 'cascade' }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: uuid('guest_session_id'),
    targetUrl: text('target_url').notNull(),
    normalizedOrigin: text('normalized_origin').notNull(),
    status: text('status').notNull().default('queued'),
    currentStage: text('current_stage').notNull().default('queued'),
    rubricVersion: text('rubric_version').notNull().default('4.0.0'),
    configJson: jsonb('config_json').$type<AuditConfig>().notNull(),
    errorMessage: text('error_message'),
    parentAuditId: uuid('parent_audit_id'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('audits_org_created_idx').on(t.organizationId, t.createdAt),
    index('audits_website_idx').on(t.websiteId),
    index('audits_guest_session_idx').on(t.guestSessionId),
  ],
);

export const auditJobs = pgTable(
  'audit_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    queueName: text('queue_name').notNull(),
    bullJobId: text('bull_job_id').notNull(),
    stage: text('stage').notNull(),
    status: text('status').notNull().default('waiting'), // waiting | active | completed | failed | cancelled
    attempts: integer('attempts').notNull().default(0),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>(),
    lastError: text('last_error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('audit_jobs_audit_idx').on(t.auditId)],
);

export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    stage: text('stage').notNull(),
    message: text('message').notNull(),
    metricsJson: jsonb('metrics_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('audit_events_audit_created_idx').on(t.auditId, t.createdAt)],
);
