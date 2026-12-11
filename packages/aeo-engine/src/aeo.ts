import { randomUUID } from 'node:crypto';
import {
  CRAWLER_REGISTRY,
  SCORING_RULES,
  type AeoScoreBreakdown,
  type NormalizedFinding,
} from '@seo-auditor/shared';
import {
  safeHttpFetch,
  type RobotsEvaluationResult,
  type SsrfValidationOptions,
} from '@seo-auditor/crawler';
import { getEffectiveExtracted, type CrawledPageRecord } from '@seo-auditor/seo-engine';

export interface LlmsTxtInspection {
  url: string;
  exists: boolean;
  statusCode: number | null;
  hasMarkdownHeadings: boolean;
  referencedUrlsCount: number;
  brokenReferencedUrls: string[];
  note: string;
}

export interface AeoAnalysisResult {
  scoreBreakdown: AeoScoreBreakdown;
  llmsTxt: LlmsTxtInspection;
  crawlerAccessSummary: {
    searchIndexingAllowed: string[];
    searchIndexingBlocked: string[];
    trainingAllowed: string[];
    trainingBlocked: string[];
    userTriggeredAllowed: string[];
    userTriggeredBlocked: string[];
  };
  findings: NormalizedFinding[];
}

export async function inspectLlmsTxt(
  seedOrigin: string,
  ssrfOptions: SsrfValidationOptions = {},
): Promise<LlmsTxtInspection> {
  const llmsUrl = `${seedOrigin}/llms.txt`;
  try {
    const res = await safeHttpFetch(llmsUrl, { timeoutMs: 8000, maxBytes: 512 * 1024, ssrfOptions });
    if (res.statusCode !== 200 || !res.bodyText.trim()) {
      return {
        url: llmsUrl,
        exists: false,
        statusCode: res.statusCode,
        hasMarkdownHeadings: false,
        referencedUrlsCount: 0,
        brokenReferencedUrls: [],
        note: `No active /llms.txt detected (HTTP ${res.statusCode}). Treating as informational readiness signal only.`,
      };
    }

    const lines = res.bodyText.split(/\r?\n/);
    const hasMarkdownHeadings = lines.some((l) => /^#{1,3}\s+\S/.test(l));
    const urlMatches = Array.from(res.bodyText.matchAll(/https?:\/\/[^\s)>\]"']+/g)).map((m) => m[0]);
    const uniqueRefs = Array.from(new Set(urlMatches)).slice(0, 10);
    const brokenReferencedUrls: string[] = [];

    for (const ref of uniqueRefs) {
      try {
        const check = await safeHttpFetch(ref, { timeoutMs: 5000, maxBytes: 256 * 1024, ssrfOptions });
        if (check.statusCode >= 400) brokenReferencedUrls.push(ref);
      } catch {
        brokenReferencedUrls.push(ref);
      }
    }

    return {
      url: llmsUrl,
      exists: true,
      statusCode: res.statusCode,
      hasMarkdownHeadings,
      referencedUrlsCount: urlMatches.length,
      brokenReferencedUrls,
      note: 'Informational readiness signal verified; does not guarantee AI indexing or citations.',
    };
  } catch (err) {
    return {
      url: llmsUrl,
      exists: false,
      statusCode: null,
      hasMarkdownHeadings: false,
      referencedUrlsCount: 0,
      brokenReferencedUrls: [],
      note: `Unable to fetch /llms.txt: ${(err as Error).message}`,
    };
  }
}

export function analyzeAeoReadiness(params: {
  seedOrigin: string;
  crawlerAccess: Record<
    string,
    RobotsEvaluationResult & { provider: string; classification: string; purposeCategory: string }
  >;
  llmsTxt: LlmsTxtInspection;
  pages: CrawledPageRecord[];
}): AeoAnalysisResult {
  const findings: NormalizedFinding[] = [];

  // 1. Technical AI Accessibility (0-30 points)
  const searchIndexingAllowed: string[] = [];
  const searchIndexingBlocked: string[] = [];
  const trainingAllowed: string[] = [];
  const trainingBlocked: string[] = [];
  const userTriggeredAllowed: string[] = [];
  const userTriggeredBlocked: string[] = [];

  for (const entry of CRAWLER_REGISTRY) {
    const evalRes = params.crawlerAccess[entry.token];
    const allowed = evalRes?.allowed !== false;
    if (entry.purposeCategory === 'search_indexing') {
      (allowed ? searchIndexingAllowed : searchIndexingBlocked).push(entry.token);
    } else if (entry.purposeCategory === 'training') {
      (allowed ? trainingAllowed : trainingBlocked).push(entry.token);
    } else if (entry.purposeCategory === 'user_triggered') {
      (allowed ? userTriggeredAllowed : userTriggeredBlocked).push(entry.token);
    }
  }

  if (searchIndexingBlocked.length > 0) {
    const rule = SCORING_RULES.AEO_AI_SEARCH_BOTS_BLOCKED!;
    findings.push({
      id: randomUUID(),
      ruleId: rule.ruleId,
      ruleVersion: rule.ruleVersion,
      issueFamily: rule.issueFamily,
      category: 'aeo',
      title: rule.title,
      description: rule.description,
      severity: 'High',
      confidence: 'HIGH',
      confidenceExplanation: 'Directly evaluated from site robots.txt rules against documented AI search tokens.',
      detectionMethod: 'Robots.txt token matching',
      source: 'SEOAuditor AEO Engine',
      isHeuristic: false,
      affectedUrl: `${params.seedOrigin}/robots.txt`,
      evidence: {
        url: `${params.seedOrigin}/robots.txt`,
        detectedValue: `Blocked AI search tokens: ${searchIndexingBlocked.join(', ')}`,
        expectedCondition: 'AI search indexing tokens permitted if AI search visibility is desired',
      },
      remediationGuidance: rule.remediationGuidance,
      timestamp: new Date().toISOString(),
    });
  }

  if (!params.llmsTxt.exists) {
    const rule = SCORING_RULES.AEO_MISSING_LLMS_TXT!;
    findings.push({
      id: randomUUID(),
      ruleId: rule.ruleId,
      ruleVersion: rule.ruleVersion,
      issueFamily: rule.issueFamily,
      category: 'aeo',
      title: rule.title,
      description: rule.description,
      severity: 'Informational',
      confidence: 'HIGH',
      confidenceExplanation: 'HTTP request to /llms.txt did not return HTTP 200.',
      detectionMethod: 'HTTP GET /llms.txt',
      source: 'SEOAuditor AEO Engine',
      isHeuristic: true,
      affectedUrl: params.llmsTxt.url,
      evidence: {
        url: params.llmsTxt.url,
        detectedValue: `HTTP ${params.llmsTxt.statusCode ?? 'unavailable'}`,
        expectedCondition: 'Informational readiness file at /llms.txt (optional)',
      },
      remediationGuidance: rule.remediationGuidance,
      timestamp: new Date().toISOString(),
    });
  }

  const indexablePages = params.pages.filter((p) => p.statusCode === 200 && !p.robotsBlocked);
  const rawAccessibleRatio =
    indexablePages.length > 0
      ? indexablePages.filter((p) => (p.rawExtracted?.wordCount ?? 0) >= 50).length / indexablePages.length
      : 0;

  let techScore = 0;
  const searchTotal = searchIndexingAllowed.length + searchIndexingBlocked.length;
  const searchRatio = searchTotal > 0 ? searchIndexingAllowed.length / searchTotal : 1;
  techScore += Math.round(searchRatio * 18);
  techScore += Math.round(rawAccessibleRatio * 9);
  if (params.llmsTxt.exists) techScore += params.llmsTxt.brokenReferencedUrls.length === 0 ? 3 : 1;

  // 2. Structured Data (0-25 points)
  const pagesWithValidJsonLd = indexablePages.filter((p) => {
    const ext = getEffectiveExtracted(p);
    return ext?.structuredData.some((s) => s.format === 'json-ld' && s.validJson);
  });
  const schemaCoverage = indexablePages.length > 0 ? pagesWithValidJsonLd.length / indexablePages.length : 0;
  const sdScore = Math.round(schemaCoverage * 25);

  // 3. Entity Consistency & Source Attribution (0-20 points)
  const hasOrgOrWebsiteSchema = indexablePages.some((p) => {
    const ext = getEffectiveExtracted(p);
    return ext?.structuredData.some((s) =>
      s.types.some((t) => ['Organization', 'WebSite', 'LocalBusiness'].includes(t)),
    );
  });
  const pagesWithAuthorOrDate = indexablePages.filter((p) => {
    const ext = getEffectiveExtracted(p);
    return Boolean(ext?.authorText || ext?.publishedDate || ext?.modifiedDate);
  });
  const attrRatio = indexablePages.length > 0 ? pagesWithAuthorOrDate.length / indexablePages.length : 0;
  let entityScore = 0;
  if (hasOrgOrWebsiteSchema) entityScore += 12;
  entityScore += Math.round(attrRatio * 8);

  // 4. Content Extractability Heuristics (0-25 points) — explicitly marked as heuristic
  let questionHeadingPages = 0;
  let factualNumericPages = 0;
  let selfContainedParaPages = 0;

  for (const p of indexablePages) {
    const ext = getEffectiveExtracted(p);
    if (!ext) continue;
    const hasQuestionHeading = ext.headings.some((h) =>
      /(\?$|^(what|how|why|when|where|who|which|can|does|is)\b)/i.test(h.text),
    );
    if (hasQuestionHeading) questionHeadingPages++;
    if (/\b\d+(\.\d+)?(%|ms|s|kb|mb|gb|\$|€)?\b/.test(ext.mainContentText)) factualNumericPages++;
    if (ext.wordCount >= 120 && ext.headings.length >= 2) selfContainedParaPages++;
  }

  const denom = Math.max(1, indexablePages.length);
  const extractabilityScore = Math.min(
    25,
    Math.round(
      (questionHeadingPages / denom) * 8 +
        (factualNumericPages / denom) * 9 +
        (selfContainedParaPages / denom) * 8,
    ),
  );

  const totalScore = Math.max(0, Math.min(100, techScore + sdScore + entityScore + extractabilityScore));

  return {
    scoreBreakdown: {
      score: totalScore,
      confidence: indexablePages.length > 0 ? 'MEDIUM' : 'UNAVAILABLE',
      subscores: [
        {
          key: 'technical_accessibility',
          label: 'AI Technical Accessibility',
          score: techScore,
          maxScore: 30,
          confidence: 'HIGH',
          isHeuristic: false,
          details: [
            `Search-indexing bots allowed: ${searchIndexingAllowed.join(', ') || 'none'}`,
            `Search-indexing bots blocked: ${searchIndexingBlocked.join(', ') || 'none'}`,
            `Training bots allowed: ${trainingAllowed.length}, blocked: ${trainingBlocked.length}`,
            `Raw-HTML accessible pages: ${Math.round(rawAccessibleRatio * 100)}%`,
            params.llmsTxt.exists ? '/llms.txt present (informational signal)' : '/llms.txt absent (optional)',
          ],
        },
        {
          key: 'structured_data',
          label: 'Structured Data Readiness',
          score: sdScore,
          maxScore: 25,
          confidence: 'HIGH',
          isHeuristic: false,
          details: [
            `${pagesWithValidJsonLd.length} of ${indexablePages.length} indexable pages include valid JSON-LD.`,
          ],
        },
        {
          key: 'entity_consistency',
          label: 'Entity & Attribution Clarity',
          score: entityScore,
          maxScore: 20,
          confidence: 'MEDIUM',
          isHeuristic: true,
          details: [
            `Organization/WebSite schema detected: ${hasOrgOrWebsiteSchema ? 'Yes' : 'No'}`,
            `Pages with author or publish/modified dates: ${pagesWithAuthorOrDate.length}/${indexablePages.length}`,
          ],
        },
        {
          key: 'content_extractability',
          label: 'Content Extractability (Heuristic)',
          score: extractabilityScore,
          maxScore: 25,
          confidence: 'MEDIUM',
          isHeuristic: true,
          details: [
            `Heuristic signal: ${questionHeadingPages}/${indexablePages.length} pages use question-style headings.`,
            `Heuristic signal: ${factualNumericPages}/${indexablePages.length} pages contain concrete numerical/factual context.`,
            'Note: Question-based headings and answer-first formatting are heuristic signals, not proven ranking guarantees.',
          ],
        },
      ],
      methodologyNote:
        'AEO Readiness Score combines measured AI crawler access and JSON-LD presence with clearly labeled content extractability heuristics.',
      disclaimer:
        'Internal SEO Auditor AEO Readiness rubric (0-100). Not an official score from Google, OpenAI, Anthropic, or Perplexity, and does not guarantee AI citations.',
    },
    llmsTxt: params.llmsTxt,
    crawlerAccessSummary: {
      searchIndexingAllowed,
      searchIndexingBlocked,
      trainingAllowed,
      trainingBlocked,
      userTriggeredAllowed,
      userTriggeredBlocked,
    },
    findings,
  };
}
