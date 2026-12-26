import { randomUUID } from 'node:crypto';
import {
  CRAWLER_REGISTRY,
  SCORING_RULES,
  type AeoPageEvidence,
  type AeoScoreBreakdown,
  type NormalizedFinding,
} from '@seo-auditor/shared';
import {
  safeHttpFetch,
  type RobotsEvaluationResult,
  type SsrfValidationOptions,
} from '@seo-auditor/crawler';
import {
  classifyPageType,
  getEffectiveExtracted,
  isEligibleHtmlRecord,
  validateStructuredDataBlocks,
  type CrawledPageRecord,
} from '@seo-auditor/seo-engine';

export interface LlmsTxtInspection {
  url: string;
  exists: boolean;
  statusCode: number | null;
  hasMarkdownHeadings: boolean;
  isQualityContent?: boolean;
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
    const bodyTrimmed = res.bodyText.trim();
    const contentTypeLower = (res.contentType || '').toLowerCase();
    const isHtmlFallback =
      contentTypeLower.includes('text/html') ||
      contentTypeLower.includes('application/xhtml+xml') ||
      /^<!doctype\s+html/i.test(bodyTrimmed) ||
      /^<html[\s>]/i.test(bodyTrimmed) ||
      /^<head[\s>]/i.test(bodyTrimmed);

    if (!res.receivedHttpResponse || res.statusCode !== 200 || !bodyTrimmed || isHtmlFallback) {
      return {
        url: llmsUrl,
        exists: false,
        statusCode: res.receivedHttpResponse ? res.statusCode : null,
        hasMarkdownHeadings: false,
        referencedUrlsCount: 0,
        brokenReferencedUrls: [],
        note: isHtmlFallback
          ? `HTTP ${res.statusCode} returned HTML SPA fallback (${res.contentType || 'html'}) instead of a plain-text /llms.txt file.`
          : `No active /llms.txt detected (HTTP ${res.receivedHttpResponse ? res.statusCode : 'network_error'}). Treating as informational readiness signal only.`,
      };
    }

    const lines = res.bodyText.split(/\r?\n/);
    const nonEmptyLines = lines.map((l) => l.trim()).filter(Boolean);
    const hasMarkdownHeadings = lines.some((l) => /^#{1,3}\s+\S/.test(l));
    const urlMatches = Array.from(res.bodyText.matchAll(/https?:\/\/[^\s)>\]"']+/g)).map((m) => m[0]);
    const looksLikeErrorBoilerplate = /^(not found|404|403|forbidden|access denied|error)\b/i.test(bodyTrimmed);
    const isQualityContent =
      !looksLikeErrorBoilerplate &&
      bodyTrimmed.length >= 40 &&
      nonEmptyLines.length >= 2 &&
      (hasMarkdownHeadings || urlMatches.length > 0 || nonEmptyLines.length >= 4);
    const uniqueRefs = Array.from(new Set(urlMatches)).slice(0, 10);
    const brokenReferencedUrls: string[] = [];

    for (const ref of uniqueRefs) {
      try {
        const check = await safeHttpFetch(ref, {
          method: 'HEAD',
          timeoutMs: 5000,
          skipBodyOnNonText: true,
          ssrfOptions,
        });
        if (check.receivedHttpResponse && (check.statusCode === 404 || check.statusCode === 410)) {
          brokenReferencedUrls.push(ref);
        }
      } catch {
        // ignore unverified network error on reference link
      }
    }

    return {
      url: llmsUrl,
      exists: true,
      statusCode: res.statusCode,
      hasMarkdownHeadings,
      isQualityContent,
      referencedUrlsCount: urlMatches.length,
      brokenReferencedUrls,
      note: isQualityContent
        ? 'Informational readiness signal verified; does not guarantee AI indexing or citations.'
        : 'File exists at /llms.txt but contains minimal, boilerplate, or unstructured content.',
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
      provenance: 'directly_observed',
      confidenceExplanation: 'Directly evaluated from site robots.txt rules against documented AI search tokens.',
      detectionMethod: 'Robots.txt token matching',
      source: 'CERBOVANT AEO Engine',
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
      provenance: 'directly_observed',
      confidenceExplanation: 'HTTP request to /llms.txt did not return HTTP 200.',
      detectionMethod: 'HTTP GET /llms.txt',
      source: 'CERBOVANT AEO Engine',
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

  // Strictly filter to eligible HTML 200 pages (exclude PDFs, images, challenge pages)
  const indexablePages = params.pages.filter((p) => {
    if (!isEligibleHtmlRecord(p) || p.statusCode !== 200 || p.robotsBlocked) return false;
    const ext = getEffectiveExtracted(p);
    return Boolean(ext && !ext.isCloudflareChallengePage);
  });

  // Exclude utility pages (account, checkout, attachment_utility) from editorial AEO content expectations
  const classifiedPages = indexablePages.map((p) => {
    const ext = getEffectiveExtracted(p);
    return { page: p, ext, classification: classifyPageType(p.url, ext) };
  });
  const nonUtilityPages = classifiedPages.filter((c) => !c.classification.isUtilityPage);
  const aeoContentCohort = nonUtilityPages.length > 0 ? nonUtilityPages : classifiedPages;
  const excludedUtilityCount = classifiedPages.length - nonUtilityPages.length;

  const rawAccessibleRatio =
    indexablePages.length > 0
      ? indexablePages.filter((p) => (p.rawExtracted?.wordCount ?? 0) >= 50).length / indexablePages.length
      : 0;

  let techScore = 0;
  const searchTotal = searchIndexingAllowed.length + searchIndexingBlocked.length;
  const searchRatio = searchTotal > 0 ? searchIndexingAllowed.length / searchTotal : 1;
  techScore += Math.round(searchRatio * 18);
  techScore += Math.round(rawAccessibleRatio * 9);
  if (params.llmsTxt.exists) {
    const qualityOk = params.llmsTxt.isQualityContent !== false && params.llmsTxt.hasMarkdownHeadings;
    techScore += qualityOk && params.llmsTxt.brokenReferencedUrls.length === 0 ? 3 : 1;
  }

  // 2. Structured Data (0-25 points): split between valid syntax (10) & page-type relevance/conflict-free quality (15)
  const pagesWithValidJsonLd = aeoContentCohort.filter(({ ext }) =>
    ext?.structuredData.some((s) => s.format === 'json-ld' && s.validJson),
  );
  const pagesWithRelevantSchema = aeoContentCohort.filter(({ ext, classification }) => {
    if (!ext) return false;
    const sd = validateStructuredDataBlocks(ext.structuredData, classification.pageType);
    const hasInvalid = sd.invalidBlocks.length > 0 || sd.entityConflicts.length > 0;
    const allEligible = sd.eligibilityChecks.length === 0 || sd.eligibilityChecks.every((e) => e.eligibleForRichResult);
    return sd.relevanceStatus === 'relevant' && !hasInvalid && allEligible;
  });
  const cohortLen = Math.max(1, aeoContentCohort.length);
  const schemaCoverage = aeoContentCohort.length > 0 ? pagesWithValidJsonLd.length / cohortLen : 0;
  const relevanceCoverage = aeoContentCohort.length > 0 ? pagesWithRelevantSchema.length / cohortLen : 0;
  const sdScore = Math.round(schemaCoverage * 10 + relevanceCoverage * 15);

  // 3. Entity Consistency & Source Attribution (0-20 points)
  const hasOrgOrWebsiteSchema = aeoContentCohort.some(({ ext }) =>
    ext?.structuredData.some((s) =>
      s.types.some((t) => ['Organization', 'WebSite', 'LocalBusiness'].includes(t)),
    ),
  );
  const pagesWithAuthorOrDate = aeoContentCohort.filter(({ ext }) =>
    Boolean(ext?.authorText || ext?.publishedDate || ext?.modifiedDate),
  );
  const attrRatio = aeoContentCohort.length > 0 ? pagesWithAuthorOrDate.length / cohortLen : 0;
  let entityScore = 0;
  if (hasOrgOrWebsiteSchema) entityScore += 12;
  entityScore += Math.round(attrRatio * 8);

  // 4. Content Extractability Heuristics (0-25 points) with repeated template-question exclusion
  const questionPageFreq = new Map<string, number>();
  const isQuestionText = (txt: string) => /(\?$|^(what|how|why|when|where|who|which|can|does|is)\b)/i.test(txt);
  for (const { ext } of aeoContentCohort) {
    if (!ext) continue;
    const visibleH = ext.headings.filter((h) => !h.isHidden);
    const primaryH = visibleH.filter((h) => !h.inChromeRegion);
    const candidateH = primaryH.length > 0 ? primaryH : visibleH;
    const pageQuestions = new Set(
      candidateH
        .map((h) => h.text.replace(/\s+/g, ' ').trim().toLowerCase())
        .filter((t) => t.length > 0 && isQuestionText(t)),
    );
    for (const q of pageQuestions) {
      questionPageFreq.set(q, (questionPageFreq.get(q) ?? 0) + 1);
    }
  }
  const repeatedTemplateQuestions = new Set<string>();
  if (aeoContentCohort.length >= 3) {
    for (const [q, freq] of questionPageFreq.entries()) {
      if (freq >= 3 && freq / aeoContentCohort.length >= 0.5) {
        repeatedTemplateQuestions.add(q);
      }
    }
  }

  let questionHeadingPages = 0;
  let factualNumericPages = 0;
  let selfContainedParaPages = 0;
  const pageEvidence: AeoPageEvidence[] = [];

  const makeAeoFinding = (
    ruleKey: keyof typeof SCORING_RULES,
    affectedUrl: string,
    evidence: NormalizedFinding['evidence'],
  ): NormalizedFinding => {
    const rule = SCORING_RULES[ruleKey]!;
    return {
      id: randomUUID(),
      ruleId: rule.ruleId,
      ruleVersion: rule.ruleVersion,
      issueFamily: rule.issueFamily,
      category: 'aeo',
      title: rule.title,
      description: rule.description,
      severity: rule.severity,
      confidence: 'HIGH',
      provenance: 'directly_observed',
      confidenceExplanation: 'Directly evaluated from page HTML, meta directives, and headers.',
      detectionMethod: 'AEO HTML & header inspection',
      source: 'CERBOVANT AEO Engine',
      isHeuristic: rule.isHeuristic,
      affectedUrl,
      evidence,
      remediationGuidance: rule.remediationGuidance,
      timestamp: new Date().toISOString(),
    };
  };

  for (const { page: p, ext, classification } of aeoContentCohort) {
    if (!ext) continue;
    const xRobots = (p.headers['x-robots-tag'] ?? '').toLowerCase();
    const metaRobots = (ext.metaRobots ?? '').toLowerCase();
    if (/\b(noai|noimageai)\b/.test(`${metaRobots} ${xRobots}`)) {
      findings.push(
        makeAeoFinding('AEO_NOAI_DIRECTIVE', p.url, {
          url: p.url,
          detectedValue: `AI opt-out directive detected (${metaRobots || xRobots})`,
          expectedCondition: 'Remove noai/noimageai if AI answer engine inclusion is desired',
        }),
      );
    }

    const hasSchema = ext.structuredData.some((s) => s.format === 'json-ld' && s.validJson);
    const hasEntity = ext.structuredData.some((s) =>
      s.types.some((t) => ['Organization', 'WebSite', 'LocalBusiness'].includes(t)),
    );
    const hasAttribution = Boolean(ext.authorText || ext.publishedDate || ext.modifiedDate);
    if (classification.pageType === 'blog' && !hasAttribution) {
      findings.push(
        makeAeoFinding('AEO_MISSING_AUTHOR_OR_DATES', p.url, {
          url: p.url,
          detectedValue: 'Blog/article page missing visible or structured author and publication/modified dates',
          expectedCondition: 'Include author attribution and datePublished/dateModified metadata',
        }),
      );
    }
    const visibleH = ext.headings.filter((h) => !h.isHidden);
    const primaryH = visibleH.filter((h) => !h.inChromeRegion);
    const candidateH = primaryH.length > 0 ? primaryH : visibleH;
    const hasQuestionHeading = candidateH.some((h) => {
      const norm = h.text.replace(/\s+/g, ' ').trim().toLowerCase();
      return norm.length > 0 && isQuestionText(norm) && !repeatedTemplateQuestions.has(norm);
    });
    const hasFactualNumbers = /\b\d+(\.\d+)?(%|ms|s|kb|mb|gb|\$|€)?\b/.test(ext.mainContentText);
    const hasStructuredBody = ext.wordCount >= 120 && ext.headings.length >= 2;

    if (hasQuestionHeading) questionHeadingPages++;
    if (hasFactualNumbers) factualNumericPages++;
    if (hasStructuredBody) selfContainedParaPages++;

    const explanations: string[] = [];
    if (ext.wordCount < 50) explanations.push('Main-content extraction yielded minimal text (<50 words).');
    if (!hasQuestionHeading) explanations.push('No question-style headings detected (heuristic signal).');
    if (!hasFactualNumbers) explanations.push('No concrete numerical/contextual figures detected in main text.');
    if (!hasAttribution) explanations.push('Missing explicit author or publish/modified date attribution.');
    if (!hasSchema) explanations.push('No valid JSON-LD structured data detected on this page.');

    const pageExtPts =
      (hasQuestionHeading ? 8 : 0) + (hasFactualNumbers ? 9 : 0) + (hasStructuredBody ? 8 : 0);

    if (pageEvidence.length < 50) {
      pageEvidence.push({
        url: p.url,
        evaluated: true,
        hasSchema,
        hasEntityOrgOrWebsite: hasEntity,
        hasAttribution,
        hasQuestionHeading,
        hasFactualNumbers,
        extractabilityPoints: pageExtPts,
        explanations,
      });
    }
  }

  const denom = Math.max(1, aeoContentCohort.length);
  const extractabilityScore = Math.min(
    25,
    Math.round(
      (questionHeadingPages / denom) * 8 +
        (factualNumericPages / denom) * 9 +
        (selfContainedParaPages / denom) * 8,
    ),
  );

  const totalScore = Math.max(0, Math.min(100, techScore + sdScore + entityScore + extractabilityScore));
  const isProvisionalSample = indexablePages.length > 0 && indexablePages.length < 5;

  return {
    scoreBreakdown: {
      score: totalScore,
      confidence: indexablePages.length === 0 ? 'UNAVAILABLE' : 'MEDIUM',
      evaluatedPagesCount: indexablePages.length,
      isProvisionalSample,
      subscores: [
        {
          key: 'technical_accessibility',
          label: 'AI Technical Accessibility',
          score: techScore,
          maxScore: 30,
          evaluatedPagesCount: indexablePages.length,
          confidence: 'HIGH',
          isHeuristic: false,
          details: [
            `Search-indexing bots allowed: ${searchIndexingAllowed.join(', ') || 'none'}`,
            `Search-indexing bots blocked: ${searchIndexingBlocked.join(', ') || 'none'}`,
            `Training bots allowed: ${trainingAllowed.length}, blocked: ${trainingBlocked.length}`,
            `Raw-HTML accessible pages: ${Math.round(rawAccessibleRatio * 100)}% (${indexablePages.length} HTML pages evaluated)`,
            params.llmsTxt.exists ? '/llms.txt present (informational signal)' : '/llms.txt absent (optional)',
          ],
        },
        {
          key: 'structured_data',
          label: 'Structured Data Readiness',
          score: sdScore,
          maxScore: 25,
          evaluatedPagesCount: indexablePages.length,
          confidence: 'HIGH',
          isHeuristic: false,
          details: [
            `${pagesWithValidJsonLd.length} of ${aeoContentCohort.length} non-utility HTML pages include valid JSON-LD (${pagesWithRelevantSchema.length} have page-type-relevant, conflict-free schema).`,
          ],
        },
        {
          key: 'entity_consistency',
          label: 'Entity & Attribution Clarity',
          score: entityScore,
          maxScore: 20,
          evaluatedPagesCount: indexablePages.length,
          confidence: 'MEDIUM',
          isHeuristic: true,
          details: [
            `Organization/WebSite schema detected: ${hasOrgOrWebsiteSchema ? 'Yes' : 'No'}`,
            `Pages with author or publish/modified dates: ${pagesWithAuthorOrDate.length}/${aeoContentCohort.length}`,
          ],
        },
        {
          key: 'content_extractability',
          label: 'Content Extractability (Heuristic)',
          score: extractabilityScore,
          maxScore: 25,
          evaluatedPagesCount: aeoContentCohort.length,
          confidence: 'MEDIUM',
          isHeuristic: true,
          details: [
            `Heuristic signal: ${questionHeadingPages}/${aeoContentCohort.length} non-utility HTML pages use page-specific question headings (${repeatedTemplateQuestions.size} repeated template question(s) excluded).`,
            `Heuristic signal: ${factualNumericPages}/${aeoContentCohort.length} non-utility HTML pages contain concrete numerical/factual context.`,
            ...(excludedUtilityCount > 0 ? [`Excluded ${excludedUtilityCount} utility page(s) (account/checkout/attachment) from editorial AEO scoring.`] : []),
            'Note: Question-based headings, first-sentence answers, and /llms.txt are heuristic signals, not proven AI ranking factors.',
          ],
        },
      ],
      pageEvidence,
      methodologyNote: `Evaluated across ${indexablePages.length} eligible HTML page(s)${isProvisionalSample ? ' (provisional small sample)' : ''}. Technical accessibility is measured separately from heuristic extractability signals.`,
      disclaimer:
        'Internal CERBOVANT AEO Readiness rubric (0-100). Not an official score from Google, OpenAI, Anthropic, or Perplexity, and does not guarantee AI citations.',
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
