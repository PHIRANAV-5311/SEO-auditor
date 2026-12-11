import { randomUUID } from 'node:crypto';
import { SCORING_RULES, type NormalizedFinding } from '@seo-auditor/shared';

export type BacklinkProviderName = 'moz' | 'ahrefs' | 'semrush';

export interface BacklinkLinkRecord {
  sourceUrl: string;
  sourceDomain: string;
  destinationUrl: string;
  anchorText: string;
  nofollow: boolean;
  destinationHttpStatus?: number;
  firstSeen?: string;
  lastSeen?: string;
}

export interface NormalizedBacklinkProfile {
  provider: BacklinkProviderName;
  providerDisplayName: string;
  targetDomain: string;
  retrievedAt: string;
  proprietaryAuthorityLabel: string;
  proprietaryAuthorityScore: number | null;
  totalBacklinks: number;
  referringDomains: number;
  followCount: number;
  nofollowCount: number;
  newBacklinks30d: number | null;
  lostBacklinks30d: number | null;
  topAnchors: Array<{ anchor: string; count: number }>;
  brokenDestinationLinks: BacklinkLinkRecord[];
  suspiciousReviewCandidates: Array<{
    sourceDomain: string;
    sourceUrl: string;
    anchorText: string;
    reason: string;
  }>;
  sampleBacklinks: BacklinkLinkRecord[];
  disclaimer: string;
}

export interface CompetitorComparisonItem {
  domain: string;
  referringDomains: number;
  totalBacklinks: number;
  proprietaryAuthorityScore: number | null;
  uniqueReferringDomainsDelta: number;
}

export interface BacklinkAnalysisReport {
  available: boolean;
  unavailableMessage?: string;
  profile: NormalizedBacklinkProfile | null;
  competitors: CompetitorComparisonItem[];
  findings: NormalizedFinding[];
}

export interface BacklinkProviderAdapter {
  readonly provider: BacklinkProviderName;
  fetchProfile(targetOrigin: string, apiKey: string, fetchImpl?: typeof fetch): Promise<NormalizedBacklinkProfile>;
}

const PROPRIETARY_DISCLAIMER =
  'Third-party backlink counts and authority scores are proprietary provider estimates, not official Google ranking metrics. Suspicious-link candidates require manual human review; automatic disavowal is not recommended.';

export class MozBacklinkAdapter implements BacklinkProviderAdapter {
  readonly provider = 'moz' as const;

  async fetchProfile(
    targetOrigin: string,
    apiKey: string,
    fetchImpl: typeof fetch = fetch,
  ): Promise<NormalizedBacklinkProfile> {
    const domain = new URL(targetOrigin).hostname;
    const res = await fetchImpl('https://lsapi.seomoz.com/v2/url_metrics', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-moz-token': apiKey,
      },
      body: JSON.stringify({ targets: [domain] }),
    });
    if (!res.ok) {
      throw new Error(`Moz API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      results?: Array<{
        domain_authority?: number;
        root_domains_to_root_domain?: number;
        external_pages_to_root_domain?: number;
        nofollow_pages_to_root_domain?: number;
      }>;
    };
    const row = json.results?.[0] ?? {};
    const total = row.external_pages_to_root_domain ?? 0;
    const nofollow = row.nofollow_pages_to_root_domain ?? 0;

    return {
      provider: 'moz',
      providerDisplayName: 'Moz Links API v2',
      targetDomain: domain,
      retrievedAt: new Date().toISOString(),
      proprietaryAuthorityLabel: 'Moz Domain Authority (Proprietary)',
      proprietaryAuthorityScore: row.domain_authority ?? null,
      totalBacklinks: total,
      referringDomains: row.root_domains_to_root_domain ?? 0,
      followCount: Math.max(0, total - nofollow),
      nofollowCount: nofollow,
      newBacklinks30d: null,
      lostBacklinks30d: null,
      topAnchors: [],
      brokenDestinationLinks: [],
      suspiciousReviewCandidates: [],
      sampleBacklinks: [],
      disclaimer: PROPRIETARY_DISCLAIMER,
    };
  }
}

export class AhrefsBacklinkAdapter implements BacklinkProviderAdapter {
  readonly provider = 'ahrefs' as const;

  async fetchProfile(
    targetOrigin: string,
    apiKey: string,
    fetchImpl: typeof fetch = fetch,
  ): Promise<NormalizedBacklinkProfile> {
    const domain = new URL(targetOrigin).hostname;
    const url = new URL('https://api.ahrefs.com/v3/site-explorer/metrics');
    url.searchParams.set('target', domain);
    url.searchParams.set('date', new Date().toISOString().slice(0, 10));

    const res = await fetchImpl(url.toString(), {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      throw new Error(`Ahrefs API returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      metrics?: {
        domain_rating?: number;
        org_refdomains?: number;
        backlinks?: number;
        backlinks_nofollow?: number;
      };
    };
    const m = json.metrics ?? {};
    const total = m.backlinks ?? 0;
    const nofollow = m.backlinks_nofollow ?? 0;

    return {
      provider: 'ahrefs',
      providerDisplayName: 'Ahrefs Site Explorer API v3',
      targetDomain: domain,
      retrievedAt: new Date().toISOString(),
      proprietaryAuthorityLabel: 'Ahrefs Domain Rating (Proprietary)',
      proprietaryAuthorityScore: m.domain_rating ?? null,
      totalBacklinks: total,
      referringDomains: m.org_refdomains ?? 0,
      followCount: Math.max(0, total - nofollow),
      nofollowCount: nofollow,
      newBacklinks30d: null,
      lostBacklinks30d: null,
      topAnchors: [],
      brokenDestinationLinks: [],
      suspiciousReviewCandidates: [],
      sampleBacklinks: [],
      disclaimer: PROPRIETARY_DISCLAIMER,
    };
  }
}

export class SemrushBacklinkAdapter implements BacklinkProviderAdapter {
  readonly provider = 'semrush' as const;

  async fetchProfile(
    targetOrigin: string,
    apiKey: string,
    fetchImpl: typeof fetch = fetch,
  ): Promise<NormalizedBacklinkProfile> {
    const domain = new URL(targetOrigin).hostname;
    const url = new URL('https://api.semrush.com/analytics/v1/');
    url.searchParams.set('key', apiKey);
    url.searchParams.set('type', 'backlinks_overview');
    url.searchParams.set('target', domain);
    url.searchParams.set('target_type', 'root_domain');
    url.searchParams.set('export_columns', 'ascore,total,domains_num,follows_num,nofollows_num');

    const res = await fetchImpl(url.toString());
    if (!res.ok) {
      throw new Error(`Semrush API returned HTTP ${res.status}`);
    }
    const text = await res.text();
    const lines = text.trim().split(/\r?\n/);
    const cols = (lines[1] ?? '').split(';').map((v: string) => Number(v));

    return {
      provider: 'semrush',
      providerDisplayName: 'Semrush Backlinks API',
      targetDomain: domain,
      retrievedAt: new Date().toISOString(),
      proprietaryAuthorityLabel: 'Semrush Authority Score (Proprietary)',
      proprietaryAuthorityScore: Number.isFinite(cols[0]) ? cols[0]! : null,
      totalBacklinks: Number.isFinite(cols[1]) ? cols[1]! : 0,
      referringDomains: Number.isFinite(cols[2]) ? cols[2]! : 0,
      followCount: Number.isFinite(cols[3]) ? cols[3]! : 0,
      nofollowCount: Number.isFinite(cols[4]) ? cols[4]! : 0,
      newBacklinks30d: null,
      lostBacklinks30d: null,
      topAnchors: [],
      brokenDestinationLinks: [],
      suspiciousReviewCandidates: [],
      sampleBacklinks: [],
      disclaimer: PROPRIETARY_DISCLAIMER,
    };
  }
}

const ADAPTERS: Record<BacklinkProviderName, BacklinkProviderAdapter> = {
  moz: new MozBacklinkAdapter(),
  ahrefs: new AhrefsBacklinkAdapter(),
  semrush: new SemrushBacklinkAdapter(),
};

export async function runBacklinkAnalysis(params: {
  targetOrigin: string;
  provider?: BacklinkProviderName | string;
  apiKey?: string;
  competitorUrls?: string[];
  adapterOverride?: BacklinkProviderAdapter;
  fetchImpl?: typeof fetch;
}): Promise<BacklinkAnalysisReport> {
  if (!params.adapterOverride && (!params.provider || !params.apiKey)) {
    return {
      available: false,
      unavailableMessage: 'Backlink analysis unavailable — connect a supported provider.',
      profile: null,
      competitors: [],
      findings: [],
    };
  }

  const adapter =
    params.adapterOverride ??
    ADAPTERS[params.provider as BacklinkProviderName];

  if (!adapter) {
    return {
      available: false,
      unavailableMessage: `Unsupported backlink provider "${params.provider}". Connect Moz, Ahrefs, or Semrush.`,
      profile: null,
      competitors: [],
      findings: [],
    };
  }

  try {
    const profile = await adapter.fetchProfile(params.targetOrigin, params.apiKey ?? '', params.fetchImpl);
    const competitors: CompetitorComparisonItem[] = [];
    for (const compUrl of (params.competitorUrls ?? []).slice(0, 3)) {
      try {
        const compProfile = await adapter.fetchProfile(compUrl, params.apiKey ?? '', params.fetchImpl);
        competitors.push({
          domain: compProfile.targetDomain,
          referringDomains: compProfile.referringDomains,
          totalBacklinks: compProfile.totalBacklinks,
          proprietaryAuthorityScore: compProfile.proprietaryAuthorityScore,
          uniqueReferringDomainsDelta: compProfile.referringDomains - profile.referringDomains,
        });
      } catch {
        // Skip failed competitor lookup without crashing primary audit
      }
    }

    const findings: NormalizedFinding[] = [];
    for (const broken of profile.brokenDestinationLinks) {
      const rule = SCORING_RULES.OFFPAGE_BROKEN_BACKLINK_TARGETS!;
      findings.push({
        id: randomUUID(),
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: 'offpage',
        title: rule.title,
        description: rule.description,
        severity: 'High',
        confidence: 'MEDIUM',
        confidenceExplanation: `Reported by ${profile.providerDisplayName} with destination HTTP verification.`,
        detectionMethod: 'Backlink destination status check',
        source: profile.providerDisplayName,
        isHeuristic: false,
        affectedUrl: broken.destinationUrl,
        evidence: {
          url: broken.destinationUrl,
          detectedValue: `Backlink from ${broken.sourceUrl} points to HTTP ${broken.destinationHttpStatus ?? '4xx/5xx'}`,
          expectedCondition: 'External backlink destinations should return HTTP 200 or 301 to live canonical content',
          apiSource: profile.provider,
        },
        remediationGuidance: rule.remediationGuidance,
        timestamp: profile.retrievedAt,
      });
    }

    if (profile.totalBacklinks >= 50 && profile.referringDomains < 5) {
      const rule = SCORING_RULES.OFFPAGE_LOW_DOMAIN_DIVERSITY!;
      findings.push({
        id: randomUUID(),
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: 'offpage',
        title: rule.title,
        description: rule.description,
        severity: 'Medium',
        confidence: 'MEDIUM',
        confidenceExplanation: `Derived from ${profile.providerDisplayName} referring-domain count.`,
        detectionMethod: 'Backlink diversity ratio',
        source: profile.providerDisplayName,
        isHeuristic: false,
        affectedUrl: params.targetOrigin,
        evidence: {
          url: params.targetOrigin,
          detectedValue: `${profile.referringDomains} referring domains across ${profile.totalBacklinks} backlinks`,
          expectedCondition: 'Healthy backlink growth across diverse independent referring domains',
          apiSource: profile.provider,
        },
        remediationGuidance: rule.remediationGuidance,
        timestamp: profile.retrievedAt,
      });
    }

    return {
      available: true,
      profile,
      competitors,
      findings,
    };
  } catch (err) {
    return {
      available: false,
      unavailableMessage: `Backlink analysis unavailable — provider request failed: ${(err as Error).message}`,
      profile: null,
      competitors: [],
      findings: [],
    };
  }
}
