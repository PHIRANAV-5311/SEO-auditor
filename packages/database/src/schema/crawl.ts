import { pgTable, uuid, text, timestamp, integer, boolean, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { audits } from './audit.js';

export const crawlSessions = pgTable(
  'crawl_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('running'),
    totalDiscovered: integer('total_discovered').notNull().default(0),
    fetchedCount: integer('fetched_count').notNull().default(0),
    renderedCount: integer('rendered_count').notNull().default(0),
    robotsBlockedCount: integer('robots_blocked_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    redirectedCount: integer('redirected_count').notNull().default(0),
    coverageJson: jsonb('coverage_json').$type<Record<string, unknown>>(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (t) => [uniqueIndex('crawl_sessions_audit_idx').on(t.auditId)],
);

export const discoveredUrls = pgTable(
  'discovered_urls',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    originalUrl: text('original_url').notNull(),
    normalizedUrl: text('normalized_url').notNull(),
    discoverySource: text('discovery_source').notNull(),
    depth: integer('depth').notNull().default(0),
    outcome: text('outcome').notNull().default('discovered'),
    skipReason: text('skip_reason'),
    inSitemap: boolean('in_sitemap').notNull().default(false),
    inboundInternalLinksCount: integer('inbound_internal_links_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('discovered_urls_audit_norm_idx').on(t.auditId, t.normalizedUrl),
    index('discovered_urls_outcome_idx').on(t.auditId, t.outcome),
  ],
);

export const crawledPages = pgTable(
  'crawled_pages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    discoveredUrlId: uuid('discovered_url_id').references(() => discoveredUrls.id, { onDelete: 'set null' }),
    url: text('url').notNull(),
    finalUrl: text('final_url').notNull(),
    statusCode: integer('status_code'),
    contentType: text('content_type'),
    responseTimeMs: integer('response_time_ms'),
    responseBytes: integer('response_bytes'),
    title: text('title'),
    metaDescription: text('meta_description'),
    canonicalUrl: text('canonical_url'),
    metaRobots: text('meta_robots'),
    xRobotsTag: text('x_robots_tag'),
    h1Text: text('h1_text'),
    wordCount: integer('word_count').notNull().default(0),
    isIndexable: boolean('is_indexable').notNull().default(true),
    indexabilityReason: text('indexability_reason'),
    renderedSuccessfully: boolean('rendered_successfully').notNull().default(false),
    renderTimeMs: integer('render_time_ms'),
    jsDiffSummaryJson: jsonb('js_diff_summary_json').$type<Record<string, unknown>>(),
    extractedDataJson: jsonb('extracted_data_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('crawled_pages_audit_idx').on(t.auditId),
    uniqueIndex('crawled_pages_audit_url_idx').on(t.auditId, t.url),
  ],
);

export const httpResponses = pgTable(
  'http_responses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    crawledPageId: uuid('crawled_page_id').references(() => crawledPages.id, { onDelete: 'cascade' }),
    requestUrl: text('request_url').notNull(),
    finalUrl: text('final_url').notNull(),
    statusCode: integer('status_code').notNull(),
    headersJson: jsonb('headers_json').$type<Record<string, string>>().notNull(),
    responseTimeMs: integer('response_time_ms').notNull(),
    contentLengthBytes: integer('content_length_bytes').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('http_responses_page_idx').on(t.crawledPageId)],
);

export const redirectChains = pgTable(
  'redirect_chains',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    startUrl: text('start_url').notNull(),
    finalUrl: text('final_url').notNull(),
    hopCount: integer('hop_count').notNull(),
    hasLoop: boolean('has_loop').notNull().default(false),
    hopsJson: jsonb('hops_json').$type<Array<{ url: string; statusCode: number; location?: string }>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('redirect_chains_audit_idx').on(t.auditId)],
);

export const pageSnapshots = pgTable(
  'page_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    crawledPageId: uuid('crawled_page_id')
      .notNull()
      .references(() => crawledPages.id, { onDelete: 'cascade' }),
    storageKey: text('storage_key').notNull(),
    sha256: text('sha256').notNull(),
    byteSize: integer('byte_size').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('page_snapshots_page_idx').on(t.crawledPageId)],
);

export const renderSnapshots = pgTable(
  'render_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    crawledPageId: uuid('crawled_page_id')
      .notNull()
      .references(() => crawledPages.id, { onDelete: 'cascade' }),
    domStorageKey: text('dom_storage_key').notNull(),
    screenshotStorageKey: text('screenshot_storage_key'),
    deviceProfile: text('device_profile').notNull(),
    consoleErrorsJson: jsonb('console_errors_json').$type<string[]>().notNull(),
    failedResourcesJson: jsonb('failed_resources_json').$type<Array<{ url: string; reason: string }>>().notNull(),
    renderTimeMs: integer('render_time_ms').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('render_snapshots_page_idx').on(t.crawledPageId)],
);

export const robotsSnapshots = pgTable(
  'robots_snapshots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    robotsUrl: text('robots_url').notNull(),
    statusCode: integer('status_code'),
    fetchOutcome: text('fetch_outcome').notNull(), // allowed_all | parsed | temporarily_unavailable | error
    rawContent: text('raw_content'),
    sitemapsJson: jsonb('sitemaps_json').$type<string[]>().notNull(),
    crawlerAccessJson: jsonb('crawler_access_json').$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('robots_snapshots_audit_idx').on(t.auditId)],
);

export const sitemapRecords = pgTable(
  'sitemap_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    sitemapUrl: text('sitemap_url').notNull(),
    isIndex: boolean('is_index').notNull().default(false),
    statusCode: integer('status_code'),
    urlCount: integer('url_count').notNull().default(0),
    errorCount: integer('error_count').notNull().default(0),
    errorsJson: jsonb('errors_json').$type<string[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('sitemap_records_audit_idx').on(t.auditId)],
);
