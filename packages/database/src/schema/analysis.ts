import { pgTable, uuid, text, timestamp, integer, boolean, jsonb, doublePrecision, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { audits } from './audit.js';
import { users } from './auth.js';

export const rubricVersions = pgTable('rubric_versions', {
  version: text('version').primaryKey(),
  weightsJson: jsonb('weights_json').$type<Record<string, number>>().notNull(),
  minimumReliabilityCoverage: doublePrecision('minimum_reliability_coverage').notNull(),
  description: text('description').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const scoringRules = pgTable('scoring_rules', {
  ruleId: text('rule_id').primaryKey(),
  ruleVersion: text('rule_version').notNull(),
  issueFamily: text('issue_family').notNull(),
  category: text('category').notNull(),
  severity: text('severity').notNull(),
  baseDeduction: doublePrecision('base_deduction').notNull(),
  deductionCap: doublePrecision('deduction_cap').notNull(),
  definitionJson: jsonb('definition_json').$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditFindings = pgTable(
  'audit_findings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    ruleId: text('rule_id').notNull(),
    ruleVersion: text('rule_version').notNull(),
    issueFamily: text('issue_family').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    severity: text('severity').notNull(),
    confidence: text('confidence').notNull(),
    confidenceExplanation: text('confidence_explanation').notNull(),
    detectionMethod: text('detection_method').notNull(),
    source: text('source').notNull(),
    isHeuristic: boolean('is_heuristic').notNull().default(false),
    affectedUrl: text('affected_url').notNull(),
    remediationGuidance: text('remediation_guidance').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('audit_findings_audit_idx').on(t.auditId),
    index('audit_findings_family_idx').on(t.auditId, t.issueFamily),
  ],
);

export const findingEvidence = pgTable(
  'finding_evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    findingId: uuid('finding_id')
      .notNull()
      .references(() => auditFindings.id, { onDelete: 'cascade' }),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    detectedValue: text('detected_value').notNull(),
    expectedCondition: text('expected_condition').notNull(),
    htmlElement: text('html_element'),
    responseHeadersJson: jsonb('response_headers_json').$type<Record<string, string>>(),
    apiSource: text('api_source'),
    screenshotKey: text('screenshot_key'),
    rawSnapshotKey: text('raw_snapshot_key'),
    renderedSnapshotKey: text('rendered_snapshot_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('finding_evidence_finding_idx').on(t.findingId)],
);

export const pillarScores = pgTable(
  'pillar_scores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    pillar: text('pillar').notNull(),
    label: text('label').notNull(),
    weight: doublePrecision('weight').notNull(),
    available: boolean('available').notNull(),
    unavailableReason: text('unavailable_reason'),
    score: doublePrecision('score'),
    deductionsApplied: doublePrecision('deductions_applied').notNull().default(0),
    findingCount: integer('finding_count').notNull().default(0),
    confidence: text('confidence').notNull(),
    detailsJson: jsonb('details_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('pillar_scores_audit_pillar_idx').on(t.auditId, t.pillar)],
);

export const overallScores = pgTable(
  'overall_scores',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    rubricVersion: text('rubric_version').notNull(),
    seoHealthScore: doublePrecision('seo_health_score'),
    measurementCoverage: doublePrecision('measurement_coverage').notNull(),
    status: text('status').notNull(),
    suppressedReason: text('suppressed_reason'),
    aeoReadinessScore: doublePrecision('aeo_readiness_score').notNull(),
    aeoBreakdownJson: jsonb('aeo_breakdown_json').$type<Record<string, unknown>>().notNull(),
    scoringInputsJson: jsonb('scoring_inputs_json').$type<Record<string, unknown>>().notNull(),
    aiVisibilityJson: jsonb('ai_visibility_json').$type<Record<string, unknown>>().notNull(),
    speedMetricsJson: jsonb('speed_metrics_json').$type<Record<string, unknown>>(),
    offPageSummaryJson: jsonb('off_page_summary_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('overall_scores_audit_idx').on(t.auditId)],
);

export const recommendations = pgTable(
  'recommendations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    issueFamily: text('issue_family').notNull(),
    ruleId: text('rule_id').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    affectedPagesCount: integer('affected_pages_count').notNull(),
    sampleUrlsJson: jsonb('sample_urls_json').$type<string[]>().notNull(),
    evidenceSummary: text('evidence_summary').notNull(),
    whyItMatters: text('why_it_matters').notNull(),
    recommendedFix: text('recommended_fix').notNull(),
    expectedScoreImpact: doublePrecision('expected_score_impact').notNull(),
    confidence: text('confidence').notNull(),
    difficulty: text('difficulty').notNull(),
    verificationMethod: text('verification_method').notNull(),
    dependenciesJson: jsonb('dependencies_json').$type<string[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('recommendations_audit_idx').on(t.auditId, t.rank)],
);

export const fixStates = pgTable(
  'fix_states',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    auditId: uuid('audit_id')
      .notNull()
      .references(() => audits.id, { onDelete: 'cascade' }),
    issueFamily: text('issue_family').notNull(),
    status: text('status').notNull().default('open'), // open | marked_completed_unverified | verified_resolved
    notes: text('notes'),
    updatedByUserId: uuid('updated_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    verifiedByAuditId: uuid('verified_by_audit_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('fix_states_audit_family_idx').on(t.auditId, t.issueFamily)],
);
