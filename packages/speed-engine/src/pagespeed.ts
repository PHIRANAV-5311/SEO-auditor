import { randomUUID } from 'node:crypto';
import { SCORING_RULES, type DeviceProfile, type NormalizedFinding } from '@seo-auditor/shared';
import { isEligibleHtmlRecord, type CrawledPageRecord } from '@seo-auditor/seo-engine';

export const CWV_THRESHOLDS_VERSION = 'cwv-2026.1';

export const CWV_THRESHOLDS = {
  version: CWV_THRESHOLDS_VERSION,
  lcpGoodMs: 2500,
  lcpPoorMs: 4000,
  inpGoodMs: 200,
  inpPoorMs: 500,
  clsGood: 0.1,
  clsPoor: 0.25,
  ttfbGoodMs: 800,
  ttfbPoorMs: 1800,
};

export interface LabPerformanceMetrics {
  lighthouseScore: number | null;
  lcpMs: number | null;
  cls: number | null;
  fcpMs: number | null;
  ttfbMs: number | null;
  speedIndexMs: number | null;
  tbtMs: number | null;
}

export interface CruxFieldMetrics {
  available: boolean;
  level: 'url' | 'origin' | 'none';
  percentile: 75;
  measurementPeriod: string;
  lcpP75Ms: number | null;
  inpP75Ms: number | null;
  clsP75: number | null;
  fcpP75Ms: number | null;
  ttfbP75Ms: number | null;
  note: string;
}

export interface PerformanceBottleneck {
  id: string;
  title: string;
  description: string;
  savingsMs?: number;
  savingsBytes?: number;
}

export interface PageSpeedSampleResult {
  url: string;
  strategy: DeviceProfile;
  measuredAt: string;
  lab: LabPerformanceMetrics | null;
  field: CruxFieldMetrics;
  bottlenecks: PerformanceBottleneck[];
  error?: string;
  quotaExhausted?: boolean;
}

export interface SpeedEngineReport {
  available: boolean;
  unavailableReason?: string;
  quotaExhausted?: boolean;
  requestsAttempted?: number;
  thresholdsVersion: string;
  samples: PageSpeedSampleResult[];
  summary: {
    mobileLabScoreAvg: number | null;
    desktopLabScoreAvg: number | null;
    cruxAvailable: boolean;
    cruxScope: 'url' | 'origin' | 'none';
    worstLcpMs: number | null;
    worstInpMs: number | null;
    worstCls: number | null;
  };
  findings: NormalizedFinding[];
}

// Short-lived cache & daily quota circuit breaker
const CACHE_TTL_MS = 15 * 60 * 1000;
const psiCache = new Map<string, { expiresAt: number; result: PageSpeedSampleResult }>();
let dailyQuotaBreakerUntil = 0;

export function resetPageSpeedCircuitBreakerForTesting(): void {
  dailyQuotaBreakerUntil = 0;
  psiCache.clear();
}

export function selectSpeedSampleUrls(
  seedUrl: string,
  pages: CrawledPageRecord[],
  maxSamples = 5,
): string[] {
  const selected: string[] = [seedUrl];
  const seen = new Set<string>([seedUrl]);

  const candidates = pages.filter(
    (p) => isEligibleHtmlRecord(p) && p.statusCode === 200 && !p.robotsBlocked && !seen.has(p.url),
  );

  const bySlowest = [...candidates].sort((a, b) => b.responseTimeMs - a.responseTimeMs);
  for (const p of bySlowest.slice(0, 2)) {
    if (selected.length >= maxSamples) break;
    selected.push(p.url);
    seen.add(p.url);
  }

  const seenPrefixes = new Set<string>();
  for (const p of candidates) {
    if (selected.length >= maxSamples) break;
    if (seen.has(p.url)) continue;
    const prefix = new URL(p.url).pathname.split('/').filter(Boolean)[0] ?? '/';
    if (!seenPrefixes.has(prefix)) {
      seenPrefixes.add(prefix);
      selected.push(p.url);
      seen.add(p.url);
    }
  }

  for (const p of candidates) {
    if (selected.length >= maxSamples) break;
    if (!seen.has(p.url)) {
      selected.push(p.url);
      seen.add(p.url);
    }
  }

  return selected;
}

function extractBottlenecks(audits: Record<string, Record<string, unknown>>): PerformanceBottleneck[] {
  const interestingIds = [
    'render-blocking-resources',
    'unused-javascript',
    'unused-css-rules',
    'uses-optimized-images',
    'modern-image-formats',
    'uses-responsive-images',
    'bootup-time',
    'mainthread-work-breakdown',
    'third-party-summary',
    'dom-size',
    'font-display',
    'layout-shifts',
    'server-response-time',
  ];

  const out: PerformanceBottleneck[] = [];
  for (const id of interestingIds) {
    const audit = audits[id];
    if (!audit) continue;
    const score = typeof audit.score === 'number' ? audit.score : 1;
    if (score >= 0.9) continue;

    const details = (audit.details ?? {}) as Record<string, unknown>;
    const savingsMs =
      typeof details.overallSavingsMs === 'number' ? Math.round(details.overallSavingsMs) : undefined;
    const savingsBytes =
      typeof details.overallSavingsBytes === 'number' ? Math.round(details.overallSavingsBytes) : undefined;

    out.push({
      id,
      title: String(audit.title ?? id),
      description: String(audit.displayValue ?? audit.description ?? ''),
      savingsMs,
      savingsBytes,
    });
  }
  return out;
}

function parseFieldMetrics(
  loadingExp: Record<string, unknown> | undefined,
  originLoadingExp: Record<string, unknown> | undefined,
): CruxFieldMetrics {
  const urlMetrics = (loadingExp?.metrics ?? undefined) as Record<string, { percentile?: number }> | undefined;
  const originMetrics = (originLoadingExp?.metrics ?? undefined) as
    | Record<string, { percentile?: number }>
    | undefined;

  const chosen = urlMetrics ?? originMetrics;
  const level: 'url' | 'origin' | 'none' = urlMetrics ? 'url' : originMetrics ? 'origin' : 'none';

  if (!chosen) {
    return {
      available: false,
      level: 'none',
      percentile: 75,
      measurementPeriod: '28-day rolling window',
      lcpP75Ms: null,
      inpP75Ms: null,
      clsP75: null,
      fcpP75Ms: null,
      ttfbP75Ms: null,
      note: 'CrUX real-user field data unavailable for this URL and origin (insufficient real-user traffic sample).',
    };
  }

  const clsRaw = chosen.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile;
  return {
    available: true,
    level,
    percentile: 75,
    measurementPeriod: '28-day rolling window',
    lcpP75Ms: chosen.LARGEST_CONTENTFUL_PAINT_MS?.percentile ?? null,
    inpP75Ms: chosen.INTERACTION_TO_NEXT_PAINT?.percentile ?? null,
    clsP75: typeof clsRaw === 'number' ? clsRaw / 100 : null,
    fcpP75Ms: chosen.FIRST_CONTENTFUL_PAINT_MS?.percentile ?? null,
    ttfbP75Ms: chosen.EXPERIMENTAL_TIME_TO_FIRST_BYTE?.percentile ?? null,
    note:
      level === 'origin'
        ? 'Origin-level CrUX 75th percentile real-user data (URL-level sample unavailable).'
        : 'URL-level CrUX 75th percentile real-user data.',
  };
}

function isDailyQuotaExceededBody(bodyText: string): boolean {
  return /Queries per day|dailyLimitExceeded|rateLimitExceeded|quota exceeded/i.test(bodyText);
}

export async function fetchPageSpeedSample(
  targetUrl: string,
  strategy: DeviceProfile,
  apiKey?: string,
  fetchImpl: typeof fetch = fetch,
  bypassCache = false,
): Promise<PageSpeedSampleResult> {
  const cacheKey = `${strategy}:${targetUrl}`;
  if (!bypassCache) {
    const cached = psiCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  if (Date.now() < dailyQuotaBreakerUntil) {
    return {
      url: targetUrl,
      strategy,
      measuredAt: new Date().toISOString(),
      lab: null,
      field: parseFieldMetrics(undefined, undefined),
      bottlenecks: [],
      quotaExhausted: true,
      error: 'PageSpeed Insights daily quota circuit breaker active — skipping further requests.',
    };
  }

  const endpoint = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  endpoint.searchParams.set('url', targetUrl);
  endpoint.searchParams.set('strategy', strategy.toUpperCase());
  endpoint.searchParams.set('category', 'performance');
  if (apiKey) {
    endpoint.searchParams.set('key', apiKey);
  }

  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const res = await fetchImpl(endpoint.toString(), { signal: controller.signal });
      clearTimeout(timer);

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const dailyQuota = res.status === 429 && isDailyQuotaExceededBody(body);
        if (dailyQuota) {
          // Trip circuit breaker for 10 minutes so we stop all futile retries immediately
          dailyQuotaBreakerUntil = Date.now() + 10 * 60 * 1000;
          return {
            url: targetUrl,
            strategy,
            measuredAt: new Date().toISOString(),
            lab: null,
            field: parseFieldMetrics(undefined, undefined),
            bottlenecks: [],
            quotaExhausted: true,
            error: `PageSpeed API HTTP 429 (Daily Quota Exhausted): ${body.slice(0, 180)}`,
          };
        }

        if ((res.status === 429 || res.status === 503) && attempt < maxAttempts - 1) {
          const retryAfterSec = Number(res.headers.get('retry-after') ?? 0);
          const delayMs = retryAfterSec > 0 ? Math.min(5000, retryAfterSec * 1000) : 500 + Math.random() * 250;
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }

        return {
          url: targetUrl,
          strategy,
          measuredAt: new Date().toISOString(),
          lab: null,
          field: parseFieldMetrics(undefined, undefined),
          bottlenecks: [],
          quotaExhausted: res.status === 429,
          error: `PageSpeed API HTTP ${res.status}: ${body.slice(0, 200)}`,
        };
      }

      const data = (await res.json()) as Record<string, unknown>;
      const lr = (data.lighthouseResult ?? {}) as Record<string, unknown>;
      const categories = (lr.categories ?? {}) as Record<string, { score?: number }>;
      const audits = (lr.audits ?? {}) as Record<string, Record<string, unknown>>;

      const numVal = (auditId: string): number | null => {
        const val = audits[auditId]?.numericValue;
        return typeof val === 'number' ? Math.round(val * 1000) / 1000 : null;
      };

      const perfScoreRaw = categories.performance?.score;
      const lab: LabPerformanceMetrics = {
        lighthouseScore: typeof perfScoreRaw === 'number' ? Math.round(perfScoreRaw * 100) : null,
        lcpMs: numVal('largest-contentful-paint'),
        cls: numVal('cumulative-layout-shift'),
        fcpMs: numVal('first-contentful-paint'),
        ttfbMs: numVal('server-response-time'),
        speedIndexMs: numVal('speed-index'),
        tbtMs: numVal('total-blocking-time'),
      };

      const field = parseFieldMetrics(
        data.loadingExperience as Record<string, unknown> | undefined,
        data.originLoadingExperience as Record<string, unknown> | undefined,
      );

      const bottlenecks = extractBottlenecks(audits);
      const result: PageSpeedSampleResult = {
        url: targetUrl,
        strategy,
        measuredAt: new Date().toISOString(),
        lab,
        field,
        bottlenecks,
      };
      psiCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });
      return result;
    } catch (err) {
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      return {
        url: targetUrl,
        strategy,
        measuredAt: new Date().toISOString(),
        lab: null,
        field: parseFieldMetrics(undefined, undefined),
        bottlenecks: [],
        error: (err as Error).message,
      };
    }
  }

  return {
    url: targetUrl,
    strategy,
    measuredAt: new Date().toISOString(),
    lab: null,
    field: parseFieldMetrics(undefined, undefined),
    bottlenecks: [],
    error: 'PageSpeed sample exhausted retry budget.',
  };
}

export async function runSpeedAnalysis(params: {
  seedUrl: string;
  pages: CrawledPageRecord[];
  sampleSize?: number;
  apiKey?: string;
  enabled?: boolean;
  fetchImpl?: typeof fetch;
  bypassCache?: boolean;
}): Promise<SpeedEngineReport> {
  if (params.enabled === false) {
    return {
      available: false,
      unavailableReason: 'Website speed measurement was disabled in audit configuration.',
      requestsAttempted: 0,
      thresholdsVersion: CWV_THRESHOLDS_VERSION,
      samples: [],
      summary: {
        mobileLabScoreAvg: null,
        desktopLabScoreAvg: null,
        cruxAvailable: false,
        cruxScope: 'none',
        worstLcpMs: null,
        worstInpMs: null,
        worstCls: null,
      },
      findings: [],
    };
  }

  const budget = Math.min(params.sampleSize ?? 3, 10);
  const sampleUrls = selectSpeedSampleUrls(params.seedUrl, params.pages, budget);
  const samples: PageSpeedSampleResult[] = [];
  let requestsAttempted = 0;
  let quotaExhausted = false;

  for (let i = 0; i < sampleUrls.length; i++) {
    const url = sampleUrls[i]!;
    const strategies: DeviceProfile[] = i === 0 ? ['mobile', 'desktop'] : ['mobile'];

    for (const strategy of strategies) {
      requestsAttempted++;
      const res = await fetchPageSpeedSample(url, strategy, params.apiKey, params.fetchImpl, params.bypassCache);
      samples.push(res);
      if (res.quotaExhausted) {
        quotaExhausted = true;
        break;
      }
    }
    if (quotaExhausted) break;
  }

  const validSamples = samples.filter((s) => s.lab !== null || s.field.available);
  if (validSamples.length === 0) {
    const errors = samples.map((s) => s.error).filter(Boolean);
    return {
      available: false,
      unavailableReason: errors[0] ?? 'PageSpeed Insights measurements unavailable.',
      quotaExhausted,
      requestsAttempted,
      thresholdsVersion: CWV_THRESHOLDS_VERSION,
      samples,
      summary: {
        mobileLabScoreAvg: null,
        desktopLabScoreAvg: null,
        cruxAvailable: false,
        cruxScope: 'none',
        worstLcpMs: null,
        worstInpMs: null,
        worstCls: null,
      },
      findings: [],
    };
  }

  const mobileScores = validSamples
    .filter((s) => s.strategy === 'mobile' && s.lab?.lighthouseScore !== null && s.lab?.lighthouseScore !== undefined)
    .map((s) => s.lab!.lighthouseScore!);
  const desktopScores = validSamples
    .filter((s) => s.strategy === 'desktop' && s.lab?.lighthouseScore !== null && s.lab?.lighthouseScore !== undefined)
    .map((s) => s.lab!.lighthouseScore!);

  const findings: NormalizedFinding[] = [];
  let worstLcpMs: number | null = null;
  let worstInpMs: number | null = null;
  let worstCls: number | null = null;
  let cruxAvailable = false;
  let cruxScope: 'url' | 'origin' | 'none' = 'none';

  for (const sample of validSamples) {
    if (sample.field.available) {
      cruxAvailable = true;
      if (sample.field.level === 'url') cruxScope = 'url';
      else if (cruxScope === 'none') cruxScope = 'origin';
    }

    const effectiveLcp = sample.field.lcpP75Ms ?? sample.lab?.lcpMs ?? null;
    const effectiveInp = sample.field.inpP75Ms ?? null;
    const effectiveCls = sample.field.clsP75 ?? sample.lab?.cls ?? null;
    const effectiveTtfb = sample.field.ttfbP75Ms ?? sample.lab?.ttfbMs ?? null;

    if (effectiveLcp !== null && (worstLcpMs === null || effectiveLcp > worstLcpMs)) worstLcpMs = effectiveLcp;
    if (effectiveInp !== null && (worstInpMs === null || effectiveInp > worstInpMs)) worstInpMs = effectiveInp;
    if (effectiveCls !== null && (worstCls === null || effectiveCls > worstCls)) worstCls = effectiveCls;

    if (effectiveLcp !== null && effectiveLcp > CWV_THRESHOLDS.lcpGoodMs) {
      const isField = sample.field.lcpP75Ms !== null;
      const rule = SCORING_RULES.SPEED_POOR_LCP!;
      findings.push({
        id: randomUUID(),
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: 'speed',
        title: rule.title,
        description: rule.description,
        severity: effectiveLcp > CWV_THRESHOLDS.lcpPoorMs ? 'Critical' : 'High',
        confidence: 'HIGH',
        provenance: 'provider_reported',
        confidenceExplanation: isField
          ? `Measured from CrUX 75th percentile (${sample.field.level}-level, ${sample.strategy}).`
          : `Measured from Lighthouse lab run (${sample.strategy}; CrUX field data unavailable).`,
        detectionMethod: isField ? 'CrUX Field p75' : 'Lighthouse Lab Audit',
        source: 'Google PageSpeed Insights v5',
        isHeuristic: false,
        affectedUrl: sample.url,
        evidence: {
          url: sample.url,
          detectedValue: `${Math.round(effectiveLcp)}ms (${isField ? 'Field p75' : 'Lab'}, ${sample.strategy})`,
          expectedCondition: `<= ${CWV_THRESHOLDS.lcpGoodMs}ms (${CWV_THRESHOLDS_VERSION})`,
          apiSource: 'pagespeed_v5',
        },
        remediationGuidance: rule.remediationGuidance,
        timestamp: sample.measuredAt,
      });
    }

    if ((effectiveInp !== null && effectiveInp > CWV_THRESHOLDS.inpGoodMs) || (sample.lab?.tbtMs !== null && (sample.lab?.tbtMs ?? 0) > 300)) {
      const rule = SCORING_RULES.SPEED_POOR_INP_OR_TBT!;
      const isInp = effectiveInp !== null && effectiveInp > CWV_THRESHOLDS.inpGoodMs;
      findings.push({
        id: randomUUID(),
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: 'speed',
        title: rule.title,
        description: rule.description,
        severity: 'High',
        confidence: isInp ? 'HIGH' : 'MEDIUM',
        provenance: 'provider_reported',
        confidenceExplanation: isInp
          ? `Measured from CrUX p75 INP (${sample.strategy}).`
          : `Measured via Lighthouse Total Blocking Time (${sample.strategy} lab proxy for responsiveness).`,
        detectionMethod: isInp ? 'CrUX INP p75' : 'Lighthouse Lab TBT',
        source: 'Google PageSpeed Insights v5',
        isHeuristic: false,
        affectedUrl: sample.url,
        evidence: {
          url: sample.url,
          detectedValue: isInp
            ? `INP ${effectiveInp}ms (Field p75, ${sample.strategy})`
            : `TBT ${Math.round(sample.lab?.tbtMs ?? 0)}ms (Lab, ${sample.strategy})`,
          expectedCondition: isInp ? `INP <= ${CWV_THRESHOLDS.inpGoodMs}ms` : 'TBT <= 200ms',
          apiSource: 'pagespeed_v5',
        },
        remediationGuidance: rule.remediationGuidance,
        timestamp: sample.measuredAt,
      });
    }

    if (effectiveCls !== null && effectiveCls > CWV_THRESHOLDS.clsGood) {
      const isField = sample.field.clsP75 !== null;
      const rule = SCORING_RULES.SPEED_POOR_CLS!;
      findings.push({
        id: randomUUID(),
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: 'speed',
        title: rule.title,
        description: rule.description,
        severity: effectiveCls > CWV_THRESHOLDS.clsPoor ? 'High' : 'Medium',
        confidence: 'HIGH',
        provenance: 'provider_reported',
        confidenceExplanation: isField ? 'CrUX p75 CLS measurement.' : 'Lighthouse lab CLS measurement.',
        detectionMethod: isField ? 'CrUX Field p75' : 'Lighthouse Lab Audit',
        source: 'Google PageSpeed Insights v5',
        isHeuristic: false,
        affectedUrl: sample.url,
        evidence: {
          url: sample.url,
          detectedValue: `CLS ${effectiveCls} (${isField ? 'Field p75' : 'Lab'}, ${sample.strategy})`,
          expectedCondition: `<= ${CWV_THRESHOLDS.clsGood}`,
          apiSource: 'pagespeed_v5',
        },
        remediationGuidance: rule.remediationGuidance,
        timestamp: sample.measuredAt,
      });
    }

    if (effectiveTtfb !== null && effectiveTtfb > CWV_THRESHOLDS.ttfbGoodMs) {
      const rule = SCORING_RULES.SPEED_SLOW_TTFB!;
      findings.push({
        id: randomUUID(),
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        issueFamily: rule.issueFamily,
        category: 'speed',
        title: rule.title,
        description: rule.description,
        severity: 'Medium',
        confidence: 'HIGH',
        provenance: 'provider_reported',
        confidenceExplanation: 'Measured server response time from PageSpeed Insights.',
        detectionMethod: 'PageSpeed TTFB',
        source: 'Google PageSpeed Insights v5',
        isHeuristic: false,
        affectedUrl: sample.url,
        evidence: {
          url: sample.url,
          detectedValue: `TTFB ${Math.round(effectiveTtfb)}ms (${sample.strategy})`,
          expectedCondition: `<= ${CWV_THRESHOLDS.ttfbGoodMs}ms`,
          apiSource: 'pagespeed_v5',
        },
        remediationGuidance: rule.remediationGuidance,
        timestamp: sample.measuredAt,
      });
    }
  }

  return {
    available: true,
    quotaExhausted,
    requestsAttempted,
    thresholdsVersion: CWV_THRESHOLDS_VERSION,
    samples,
    summary: {
      mobileLabScoreAvg:
        mobileScores.length > 0
          ? Math.round(mobileScores.reduce((a, b) => a + b, 0) / mobileScores.length)
          : null,
      desktopLabScoreAvg:
        desktopScores.length > 0
          ? Math.round(desktopScores.reduce((a, b) => a + b, 0) / desktopScores.length)
          : null,
      cruxAvailable,
      cruxScope,
      worstLcpMs,
      worstInpMs,
      worstCls,
    },
    findings,
  };
}
