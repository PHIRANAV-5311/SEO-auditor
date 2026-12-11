import { pgTable, uuid, text, timestamp, integer, doublePrecision, jsonb, index } from 'drizzle-orm/pg-core';
import { organizations } from './auth.js';
import { audits } from './audit.js';

export const integrationConnections = pgTable(
  'integration_connections',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // gsc | moz | ahrefs | semrush | ai_visibility | pagespeed
    label: text('label'),
    encryptedCredentials: text('encrypted_credentials').notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, string>>(),
    status: text('status').notNull().default('connected'),
    lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('integrations_org_provider_idx').on(t.organizationId, t.provider)],
);

export const providerResponses = pgTable(
  'provider_responses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    endpoint: text('endpoint').notNull(),
    httpStatus: integer('http_status'),
    rawPayloadJson: jsonb('raw_payload_json').$type<Record<string, unknown>>().notNull(),
    retrievedAt: timestamp('retrieved_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('provider_responses_audit_idx').on(t.auditId, t.provider)],
);

export const searchConsoleRecords = pgTable(
  'search_console_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    siteUrl: text('site_url').notNull(),
    query: text('query'),
    page: text('page'),
    country: text('country'),
    device: text('device'),
    clicks: integer('clicks').notNull(),
    impressions: integer('impressions').notNull(),
    ctr: doublePrecision('ctr').notNull(),
    averagePosition: doublePrecision('average_position').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('gsc_records_audit_idx').on(t.auditId)],
);

export const benchmarkRecords = pgTable(
  'benchmark_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    split: text('split').notNull(), // dev | validation | holdout
    category: text('category').notNull(),
    sampleSize: integer('sample_size').notNull(),
    precision: doublePrecision('precision').notNull(),
    recall: doublePrecision('recall').notNull(),
    f1: doublePrecision('f1').notNull(),
    falsePositiveRate: doublePrecision('false_positive_rate').notNull(),
    falseNegativeRate: doublePrecision('false_negative_rate').notNull(),
    confidenceIntervalJson: jsonb('confidence_interval_json').$type<{ lower: number; upper: number }>().notNull(),
    executedAt: timestamp('executed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('benchmark_records_split_idx').on(t.split, t.category)],
);

export const reportArtifacts = pgTable(
  'report_artifacts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    artifactType: text('artifact_type').notNull(), // pdf_report | crawl_bundle
    storageProvider: text('storage_provider').notNull(), // s3 | local
    storageKey: text('storage_key').notNull(),
    mimeType: text('mime_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    sha256: text('sha256').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('report_artifacts_audit_idx').on(t.auditId)],
);
