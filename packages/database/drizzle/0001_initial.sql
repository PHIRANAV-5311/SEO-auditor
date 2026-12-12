CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_idx ON users(email);

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  is_personal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organization_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS org_member_unique_idx ON organization_members(organization_id, user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  is_guest BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS prt_token_hash_idx ON password_reset_tokens(token_hash);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS projects_org_idx ON projects(organization_id);

CREATE TABLE IF NOT EXISTS websites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  origin TEXT NOT NULL,
  hostname TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS websites_project_origin_idx ON websites(project_id, origin);

CREATE TABLE IF NOT EXISTS audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  website_id UUID NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  guest_session_id UUID,
  target_url TEXT NOT NULL,
  normalized_origin TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  current_stage TEXT NOT NULL DEFAULT 'queued',
  rubric_version TEXT NOT NULL DEFAULT '4.0.0',
  config_json JSONB NOT NULL,
  error_message TEXT,
  parent_audit_id UUID,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audits_org_created_idx ON audits(organization_id, created_at);
CREATE INDEX IF NOT EXISTS audits_website_idx ON audits(website_id);
CREATE INDEX IF NOT EXISTS audits_guest_session_idx ON audits(guest_session_id);

CREATE TABLE IF NOT EXISTS audit_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  queue_name TEXT NOT NULL,
  bull_job_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  attempts INTEGER NOT NULL DEFAULT 0,
  payload_json JSONB,
  last_error TEXT,
  started_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_jobs_audit_idx ON audit_jobs(audit_id);

CREATE TABLE IF NOT EXISTS audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  message TEXT NOT NULL,
  metrics_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_events_audit_created_idx ON audit_events(audit_id, created_at);

CREATE TABLE IF NOT EXISTS crawl_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'running',
  total_discovered INTEGER NOT NULL DEFAULT 0,
  fetched_count INTEGER NOT NULL DEFAULT 0,
  rendered_count INTEGER NOT NULL DEFAULT 0,
  robots_blocked_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  redirected_count INTEGER NOT NULL DEFAULT 0,
  coverage_json JSONB,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS crawl_sessions_audit_idx ON crawl_sessions(audit_id);

CREATE TABLE IF NOT EXISTS discovered_urls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  original_url TEXT NOT NULL,
  normalized_url TEXT NOT NULL,
  discovery_source TEXT NOT NULL,
  depth INTEGER NOT NULL DEFAULT 0,
  outcome TEXT NOT NULL DEFAULT 'discovered',
  skip_reason TEXT,
  in_sitemap BOOLEAN NOT NULL DEFAULT FALSE,
  inbound_internal_links_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS discovered_urls_audit_norm_idx ON discovered_urls(audit_id, normalized_url);
CREATE INDEX IF NOT EXISTS discovered_urls_outcome_idx ON discovered_urls(audit_id, outcome);

CREATE TABLE IF NOT EXISTS crawled_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  discovered_url_id UUID REFERENCES discovered_urls(id) ON DELETE SET NULL,
  url TEXT NOT NULL,
  final_url TEXT NOT NULL,
  status_code INTEGER,
  content_type TEXT,
  response_time_ms INTEGER,
  response_bytes INTEGER,
  title TEXT,
  meta_description TEXT,
  canonical_url TEXT,
  meta_robots TEXT,
  x_robots_tag TEXT,
  h1_text TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,
  is_indexable BOOLEAN NOT NULL DEFAULT TRUE,
  indexability_reason TEXT,
  rendered_successfully BOOLEAN NOT NULL DEFAULT FALSE,
  render_time_ms INTEGER,
  js_diff_summary_json JSONB,
  extracted_data_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS crawled_pages_audit_idx ON crawled_pages(audit_id);
CREATE UNIQUE INDEX IF NOT EXISTS crawled_pages_audit_url_idx ON crawled_pages(audit_id, url);

CREATE TABLE IF NOT EXISTS http_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  crawled_page_id UUID REFERENCES crawled_pages(id) ON DELETE CASCADE,
  request_url TEXT NOT NULL,
  final_url TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  headers_json JSONB NOT NULL,
  response_time_ms INTEGER NOT NULL,
  content_length_bytes INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS http_responses_page_idx ON http_responses(crawled_page_id);

CREATE TABLE IF NOT EXISTS redirect_chains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  start_url TEXT NOT NULL,
  final_url TEXT NOT NULL,
  hop_count INTEGER NOT NULL,
  has_loop BOOLEAN NOT NULL DEFAULT FALSE,
  hops_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS redirect_chains_audit_idx ON redirect_chains(audit_id);

CREATE TABLE IF NOT EXISTS page_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  crawled_page_id UUID NOT NULL REFERENCES crawled_pages(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS page_snapshots_page_idx ON page_snapshots(crawled_page_id);

CREATE TABLE IF NOT EXISTS render_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  crawled_page_id UUID NOT NULL REFERENCES crawled_pages(id) ON DELETE CASCADE,
  dom_storage_key TEXT NOT NULL,
  screenshot_storage_key TEXT,
  device_profile TEXT NOT NULL,
  console_errors_json JSONB NOT NULL,
  failed_resources_json JSONB NOT NULL,
  render_time_ms INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS render_snapshots_page_idx ON render_snapshots(crawled_page_id);

CREATE TABLE IF NOT EXISTS robots_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  robots_url TEXT NOT NULL,
  status_code INTEGER,
  fetch_outcome TEXT NOT NULL,
  raw_content TEXT,
  sitemaps_json JSONB NOT NULL,
  crawler_access_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS robots_snapshots_audit_idx ON robots_snapshots(audit_id);

CREATE TABLE IF NOT EXISTS sitemap_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  sitemap_url TEXT NOT NULL,
  is_index BOOLEAN NOT NULL DEFAULT FALSE,
  status_code INTEGER,
  url_count INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  errors_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sitemap_records_audit_idx ON sitemap_records(audit_id);

CREATE TABLE IF NOT EXISTS rubric_versions (
  version TEXT PRIMARY KEY,
  weights_json JSONB NOT NULL,
  minimum_reliability_coverage DOUBLE PRECISION NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scoring_rules (
  rule_id TEXT PRIMARY KEY,
  rule_version TEXT NOT NULL,
  issue_family TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL,
  base_deduction DOUBLE PRECISION NOT NULL,
  deduction_cap DOUBLE PRECISION NOT NULL,
  definition_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL,
  rule_version TEXT NOT NULL,
  issue_family TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL,
  confidence TEXT NOT NULL,
  confidence_explanation TEXT NOT NULL,
  detection_method TEXT NOT NULL,
  source TEXT NOT NULL,
  is_heuristic BOOLEAN NOT NULL DEFAULT FALSE,
  affected_url TEXT NOT NULL,
  remediation_guidance TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_findings_audit_idx ON audit_findings(audit_id);
CREATE INDEX IF NOT EXISTS audit_findings_family_idx ON audit_findings(audit_id, issue_family);

CREATE TABLE IF NOT EXISTS finding_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  finding_id UUID NOT NULL REFERENCES audit_findings(id) ON DELETE CASCADE,
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  detected_value TEXT NOT NULL,
  expected_condition TEXT NOT NULL,
  html_element TEXT,
  response_headers_json JSONB,
  api_source TEXT,
  screenshot_key TEXT,
  raw_snapshot_key TEXT,
  rendered_snapshot_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS finding_evidence_finding_idx ON finding_evidence(finding_id);

CREATE TABLE IF NOT EXISTS pillar_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  pillar TEXT NOT NULL,
  label TEXT NOT NULL,
  weight DOUBLE PRECISION NOT NULL,
  available BOOLEAN NOT NULL,
  unavailable_reason TEXT,
  score DOUBLE PRECISION,
  deductions_applied DOUBLE PRECISION NOT NULL DEFAULT 0,
  finding_count INTEGER NOT NULL DEFAULT 0,
  confidence TEXT NOT NULL,
  details_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS pillar_scores_audit_pillar_idx ON pillar_scores(audit_id, pillar);

CREATE TABLE IF NOT EXISTS overall_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  rubric_version TEXT NOT NULL,
  seo_health_score DOUBLE PRECISION,
  measurement_coverage DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL,
  suppressed_reason TEXT,
  aeo_readiness_score DOUBLE PRECISION NOT NULL,
  aeo_breakdown_json JSONB NOT NULL,
  scoring_inputs_json JSONB NOT NULL,
  ai_visibility_json JSONB NOT NULL,
  speed_metrics_json JSONB,
  off_page_summary_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS overall_scores_audit_idx ON overall_scores(audit_id);

CREATE TABLE IF NOT EXISTS recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL,
  issue_family TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  affected_pages_count INTEGER NOT NULL,
  sample_urls_json JSONB NOT NULL,
  evidence_summary TEXT NOT NULL,
  why_it_matters TEXT NOT NULL,
  recommended_fix TEXT NOT NULL,
  expected_score_impact DOUBLE PRECISION NOT NULL,
  confidence TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  verification_method TEXT NOT NULL,
  dependencies_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS recommendations_audit_idx ON recommendations(audit_id, rank);

CREATE TABLE IF NOT EXISTS fix_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  issue_family TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  notes TEXT,
  updated_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  verified_by_audit_id UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS fix_states_audit_family_idx ON fix_states(audit_id, issue_family);

CREATE TABLE IF NOT EXISTS integration_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  label TEXT,
  encrypted_credentials TEXT NOT NULL,
  metadata_json JSONB,
  status TEXT NOT NULL DEFAULT 'connected',
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS integrations_org_provider_idx ON integration_connections(organization_id, provider);

CREATE TABLE IF NOT EXISTS provider_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  http_status INTEGER,
  raw_payload_json JSONB NOT NULL,
  retrieved_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS provider_responses_audit_idx ON provider_responses(audit_id, provider);

CREATE TABLE IF NOT EXISTS search_console_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  site_url TEXT NOT NULL,
  query TEXT,
  page TEXT,
  country TEXT,
  device TEXT,
  clicks INTEGER NOT NULL,
  impressions INTEGER NOT NULL,
  ctr DOUBLE PRECISION NOT NULL,
  average_position DOUBLE PRECISION NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS gsc_records_audit_idx ON search_console_records(audit_id);

CREATE TABLE IF NOT EXISTS benchmark_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  split TEXT NOT NULL,
  category TEXT NOT NULL,
  sample_size INTEGER NOT NULL,
  precision DOUBLE PRECISION NOT NULL,
  recall DOUBLE PRECISION NOT NULL,
  f1 DOUBLE PRECISION NOT NULL,
  false_positive_rate DOUBLE PRECISION NOT NULL,
  false_negative_rate DOUBLE PRECISION NOT NULL,
  confidence_interval_json JSONB NOT NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS benchmark_records_split_idx ON benchmark_records(split, category);

CREATE TABLE IF NOT EXISTS report_artifacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id UUID NOT NULL REFERENCES audits(id) ON DELETE CASCADE,
  artifact_type TEXT NOT NULL,
  storage_provider TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS report_artifacts_audit_idx ON report_artifacts(audit_id);
