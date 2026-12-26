import { randomUUID } from 'node:crypto';
import { SCORING_RULES, type NormalizedFinding } from '@seo-auditor/shared';
import { getEffectiveExtracted, isEligibleHtmlRecord, type CrawledPageRecord } from './types.js';
import { isNoindexDirective } from './technical.js';
import { classifyPageType, type PageType } from './page-classifier.js';

const GENERIC_ANCHORS = new Set([
  'click here',
  'here',
  'read more',
  'learn more',
  'more',
  'details',
  'link',
  'this',
  'view more',
]);

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const vowelGroups = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]{1,2}/g);
  return Math.max(1, vowelGroups ? vowelGroups.length : 1);
}

export function computeFleschReadingEase(text: string): number | null {
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const words = text.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  if (words.length < 30 || sentences.length === 0) return null;

  let totalSyllables = 0;
  for (const w of words) totalSyllables += countSyllables(w);

  const score =
    206.835 - 1.015 * (words.length / sentences.length) - 84.6 * (totalSyllables / words.length);
  return Math.max(0, Math.min(100, Math.round(score * 10) / 10));
}

function buildShingles(text: string, k = 3): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const shingles = new Set<string>();
  if (tokens.length < k) return shingles;
  for (let i = 0; i <= tokens.length - k; i++) {
    shingles.add(tokens.slice(i, i + k).join(' '));
  }
  return shingles;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of smaller) {
    if (larger.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function makeOnPageFinding(
  ruleKey: keyof typeof SCORING_RULES,
  affectedUrl: string,
  evidence: NormalizedFinding['evidence'],
  overrides?: Partial<NormalizedFinding>,
): NormalizedFinding {
  const rule = SCORING_RULES[ruleKey]!;
  return {
    id: randomUUID(),
    ruleId: rule.ruleId,
    ruleVersion: rule.ruleVersion,
    issueFamily: rule.issueFamily,
    category: rule.category,
    title: rule.title,
    description: rule.description,
    severity: rule.severity,
    confidence: 'HIGH',
    provenance: 'directly_observed',
    confidenceExplanation: 'Directly verified in parsed HTML/rendered DOM elements.',
    detectionMethod: 'DOM element and content extraction',
    source: 'CERBOVANT On-Page Analyzer',
    isHeuristic: rule.isHeuristic,
    affectedUrl,
    evidence,
    remediationGuidance: rule.remediationGuidance,
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

export interface OnPageSummary {
  pagesAnalyzed: number;
  skippedNonHtmlCount: number;
  missingTitles: number;
  duplicateTitleGroups: number;
  missingDescriptions: number;
  missingH1Count: number;
  multipleH1Count: number;
  imagesMissingAltCount: number;
  nearDuplicatePairs: Array<{ urlA: string; urlB: string; similarity: number }>;
  averageReadabilityScore: number | null;
  pageTypeCounts?: Record<PageType, number>;
}

export function analyzeOnPageSeo(pages: CrawledPageRecord[]): {
  findings: NormalizedFinding[];
  summary: OnPageSummary;
} {
  const findings: NormalizedFinding[] = [];
  const titleMap = new Map<string, string[]>();
  const descMap = new Map<string, string[]>();
  const shinglesByPage: Array<{ url: string; shingles: Set<string> }> = [];
  const readabilityScores: number[] = [];

  let pagesAnalyzed = 0;
  let skippedNonHtmlCount = 0;
  let missingTitles = 0;
  let missingDescriptions = 0;
  let missingH1Count = 0;
  let multipleH1Count = 0;
  let imagesMissingAltCount = 0;
  const pageTypeCounts: Record<PageType, number> = {
    homepage: 0,
    product: 0,
    category: 0,
    blog: 0,
    informational: 0,
    contact: 0,
    account: 0,
    checkout: 0,
    attachment_utility: 0,
    other: 0,
  };

  for (const page of pages) {
    if (!isEligibleHtmlRecord(page)) {
      skippedNonHtmlCount++;
      continue;
    }
    if (page.statusCode !== 200 || page.robotsBlocked) continue;
    const ext = getEffectiveExtracted(page);
    if (!ext || ext.isCloudflareChallengePage) continue;
    const xRobots = page.headers['x-robots-tag'] ?? null;
    if (isNoindexDirective(ext.metaRobots, xRobots)) continue;

    pagesAnalyzed++;
    const classification = classifyPageType(page.url, ext);
    pageTypeCounts[classification.pageType] = (pageTypeCounts[classification.pageType] ?? 0) + 1;

    // 1. Title check (missing/empty + multiple title elements)
    if (!ext.title || ext.title.trim().length === 0) {
      missingTitles++;
      findings.push(
        makeOnPageFinding('ONPAGE_MISSING_TITLE', page.url, {
          url: page.url,
          detectedValue: '<title> missing or empty',
          expectedCondition: 'Every indexable HTML page should have a unique descriptive <title>',
          htmlElement: '<head>',
        }),
      );
    } else {
      const normTitle = ext.title.replace(/\s+/g, ' ').trim().toLowerCase();
      const group = titleMap.get(normTitle) ?? [];
      group.push(page.url);
      titleMap.set(normTitle, group);

      if (!classification.isUtilityPage) {
        const titleLen = ext.title.trim().length;
        if (titleLen > 65) {
          findings.push(
            makeOnPageFinding('ONPAGE_TITLE_OR_DESC_LENGTH', page.url, {
              url: page.url,
              detectedValue: `<title> length is ${titleLen} chars ("${ext.title.trim().slice(0, 70)}")`,
              expectedCondition: 'Keep <title> concise (<= 65 characters) to avoid SERP truncation',
              htmlElement: `<title>${ext.title.trim().slice(0, 70)}</title>`,
            }),
          );
        }
      }
    }

    // 2. Meta description check (skip utility pages like checkout/account/attachments)
    if (!classification.isUtilityPage && (!ext.metaDescription || ext.metaDescription.trim().length === 0)) {
      missingDescriptions++;
      findings.push(
        makeOnPageFinding('ONPAGE_MISSING_META_DESCRIPTION', page.url, {
          url: page.url,
          detectedValue: `Missing or empty <meta name="description"> (pageType=${classification.pageType})`,
          expectedCondition: 'Provide an informative meta description for search snippets',
          htmlElement: '<head>',
        }),
      );
    } else if (ext.metaDescription && ext.metaDescription.trim().length > 0) {
      const normDesc = ext.metaDescription.replace(/\s+/g, ' ').trim().toLowerCase();
      const dGroup = descMap.get(normDesc) ?? [];
      dGroup.push(page.url);
      descMap.set(normDesc, dGroup);

      if (!classification.isUtilityPage) {
        const descLen = ext.metaDescription.trim().length;
        if (descLen > 165) {
          findings.push(
            makeOnPageFinding('ONPAGE_TITLE_OR_DESC_LENGTH', page.url, {
              url: page.url,
              detectedValue: `Meta description length is ${descLen} chars`,
              expectedCondition: 'Keep meta description concise (<= 165 characters) to avoid SERP truncation',
            }),
          );
        }
      }
    }

    // 3. Heading structure check (ignore hidden & chrome/nav/footer template headings)
    const visibleHeadings = ext.headings.filter((h) => !h.isHidden);
    const nonChromeHeadings = visibleHeadings.filter((h) => !h.inChromeRegion);
    const contentHeadings = nonChromeHeadings.length > 0 ? nonChromeHeadings : visibleHeadings;
    const emptyHeadings = contentHeadings.filter((h) => h.text.length === 0);
    let hasSkippedLevel = false;
    for (let i = 1; i < contentHeadings.length; i++) {
      const prev = contentHeadings[i - 1]!;
      const curr = contentHeadings[i]!;
      if (curr.level - prev.level > 1) {
        hasSkippedLevel = true;
        break;
      }
    }

    if (!classification.isUtilityPage && ext.h1Texts.length === 0) {
      missingH1Count++;
      findings.push(
        makeOnPageFinding('ONPAGE_MISSING_H1', page.url, {
          url: page.url,
          detectedValue:
            ext.hiddenH1Texts.length > 0
              ? `0 visible H1s (${ext.hiddenH1Texts.length} hidden H1 element(s) found, pageType=${classification.pageType})`
              : `0 H1 headings detected (total headings=${contentHeadings.length}, pageType=${classification.pageType})`,
          expectedCondition: 'Include a visible semantic <h1> summarizing primary page topic',
        }),
      );
    } else if (ext.h1Texts.length > 1) {
      multipleH1Count++;
      findings.push(
        makeOnPageFinding('ONPAGE_MULTIPLE_H1', page.url, {
          url: page.url,
          detectedValue: `${ext.h1Texts.length} visible H1 elements: ${ext.h1Texts.slice(0, 3).join(' | ')}`,
          expectedCondition: 'Optional editorial review for single primary H1 clarity',
        }),
      );
    }

    if (emptyHeadings.length > 0) {
      findings.push(
        makeOnPageFinding('ONPAGE_HEADING_STRUCTURE', page.url, {
          url: page.url,
          detectedValue: `emptyHeadings=${emptyHeadings.length} (primary content headings=${contentHeadings.length})`,
          expectedCondition: 'Non-empty semantic headings in primary content (Google Search Console ignores CSS/card heading-level jumps)',
        }),
      );
    }

    // 4. Images missing alt (do NOT penalize decorative alt=""; group per page to avoid inflated counts)
    const missingAltImgs = ext.images.filter((img) => !img.hasAltAttr && !img.isDecorative);
    if (missingAltImgs.length > 0) {
      imagesMissingAltCount += missingAltImgs.length;
      const firstImg = missingAltImgs[0]!;
      findings.push(
        makeOnPageFinding('ONPAGE_IMAGES_MISSING_ALT', page.url, {
          url: page.url,
          targetUrl: firstImg.resolvedSrc ?? firstImg.src,
          uniqueSourcePagesCount: 1,
          rawOccurrencesCount: missingAltImgs.length,
          detectedValue:
            missingAltImgs.length === 1
              ? `<img src="${firstImg.src.slice(0, 120)}"> missing alt attribute`
              : `${missingAltImgs.length} informative images missing alt attribute (sample: ${firstImg.src.slice(0, 90)})`,
          expectedCondition: 'Provide descriptive alt text or alt="" for purely decorative images',
          htmlElement: `<img src="${firstImg.src.slice(0, 120)}">`,
        }),
      );
    }

    // 4b. Images missing explicit width/height dimensions (CLS prevention)
    const missingDimImgs = ext.images.filter((img) => !img.isDecorative && (!img.width || !img.height));
    if (missingDimImgs.length > 0) {
      const firstDimImg = missingDimImgs[0]!;
      findings.push(
        makeOnPageFinding('ONPAGE_IMAGES_MISSING_DIMENSIONS', page.url, {
          url: page.url,
          targetUrl: firstDimImg.resolvedSrc ?? firstDimImg.src,
          uniqueSourcePagesCount: 1,
          rawOccurrencesCount: missingDimImgs.length,
          detectedValue: `${missingDimImgs.length} image(s) missing width/height attributes (sample: ${firstDimImg.src.slice(0, 90)})`,
          expectedCondition: 'Declare explicit width and height attributes to prevent layout shifts (CLS)',
          htmlElement: `<img src="${firstDimImg.src.slice(0, 100)}">`,
        }),
      );
    }

    // 4c. Context-aware thin content check (only for content-focused pages, never utility/contact/checkout)
    const isContentFocused = ['blog', 'informational', 'product', 'category'].includes(classification.pageType);
    if (isContentFocused && ext.wordCount < 150) {
      findings.push(
        makeOnPageFinding(
          'ONPAGE_THIN_CONTENT',
          page.url,
          {
            url: page.url,
            detectedValue: `${ext.wordCount} main-content words on ${classification.pageType} page (< 150 threshold)`,
            expectedCondition: 'Provide substantive, helpful main content tailored to the page intent',
          },
          {
            confidence: 'MEDIUM',
            provenance: 'inferred',
            confidenceExplanation: 'Evaluated main-content word count on content-classified page.',
          },
        ),
      );
    }

    // 5. Generic internal link anchor text (evaluate accessibleName so aria-label/title/img[alt] aren't falsely flagged; group per page)
    const genericLinks = ext.links.filter((link) => {
      if (link.linkType !== 'internal_http') return false;
      const effectiveName = (link.accessibleName || link.anchorText).replace(/\s+/g, ' ').trim().toLowerCase();
      return effectiveName.length > 0 && GENERIC_ANCHORS.has(effectiveName);
    });
    if (genericLinks.length > 0) {
      const firstLink = genericLinks[0]!;
      findings.push(
        makeOnPageFinding('ONPAGE_GENERIC_ANCHORS', page.url, {
          url: page.url,
          targetUrl: firstLink.resolvedUrl ?? firstLink.rawHref,
          uniqueSourcePagesCount: 1,
          rawOccurrencesCount: genericLinks.length,
          detectedValue:
            genericLinks.length === 1
              ? `Generic anchor "${firstLink.accessibleName || firstLink.anchorText}" -> ${firstLink.resolvedUrl ?? firstLink.rawHref}`
              : `${genericLinks.length} generic internal anchors (sample: "${firstLink.accessibleName || firstLink.anchorText}" -> ${firstLink.resolvedUrl ?? firstLink.rawHref})`,
          expectedCondition: 'Use descriptive anchor text or aria-label explaining the linked destination',
          htmlElement: `<a href="${firstLink.rawHref}">${firstLink.anchorText}</a>`,
        }),
      );
    }

    // 6. Readability + near-duplicate shingles
    const readability = computeFleschReadingEase(ext.mainContentText);
    if (readability !== null) readabilityScores.push(readability);

    if (ext.wordCount >= 80) {
      shinglesByPage.push({
        url: page.url,
        shingles: buildShingles(ext.mainContentText, 3),
      });
    }
  }

  // Duplicate titles
  let duplicateTitleGroups = 0;
  for (const [normTitle, urls] of titleMap.entries()) {
    if (urls.length >= 2) {
      duplicateTitleGroups++;
      for (const u of urls) {
        findings.push(
          makeOnPageFinding('ONPAGE_DUPLICATE_TITLE', u, {
            url: u,
            detectedValue: `Title "${normTitle}" shared across ${urls.length} pages (${urls.slice(0, 3).join(', ')})`,
            expectedCondition: 'Each indexable page should have a distinct <title>',
            htmlElement: `<title>${normTitle}</title>`,
          }),
        );
      }
    }
  }

  // Duplicate meta descriptions (grouped)
  for (const [normDesc, urls] of descMap.entries()) {
    if (urls.length >= 2) {
      findings.push(
        makeOnPageFinding('ONPAGE_DUPLICATE_META_DESCRIPTION', urls[0]!, {
          url: urls[0]!,
          sourcePagesSample: urls.slice(0, 10),
          uniqueSourcePagesCount: urls.length,
          rawOccurrencesCount: urls.length,
          detectedValue: `Meta description "${normDesc.slice(0, 80)}" shared across ${urls.length} pages`,
          expectedCondition: 'Each indexable page should have a unique meta description',
        }),
      );
    }
  }

  // Pairwise near-duplicate detection (bounded to first 150 pages to stay O(n^2) safe)
  const nearDuplicatePairs: Array<{ urlA: string; urlB: string; similarity: number }> = [];
  const cap = Math.min(shinglesByPage.length, 150);
  for (let i = 0; i < cap; i++) {
    for (let j = i + 1; j < cap; j++) {
      const sim = jaccardSimilarity(shinglesByPage[i]!.shingles, shinglesByPage[j]!.shingles);
      if (sim >= 0.85) {
        const rounded = Math.round(sim * 1000) / 1000;
        nearDuplicatePairs.push({
          urlA: shinglesByPage[i]!.url,
          urlB: shinglesByPage[j]!.url,
          similarity: rounded,
        });
        findings.push(
          makeOnPageFinding(
            'ONPAGE_NEAR_DUPLICATE_CONTENT',
            shinglesByPage[i]!.url,
            {
              url: shinglesByPage[i]!.url,
              detectedValue: `${Math.round(rounded * 100)}% 3-gram content similarity with ${shinglesByPage[j]!.url}`,
              expectedCondition: 'Main page content should be substantially distinct across canonical URLs',
            },
            {
              confidence: 'MEDIUM',
              provenance: 'inferred',
              confidenceExplanation: 'Computed via 3-gram Jaccard similarity on extracted main content.',
            },
          ),
        );
      }
    }
  }

  const averageReadabilityScore =
    readabilityScores.length > 0
      ? Math.round((readabilityScores.reduce((a, b) => a + b, 0) / readabilityScores.length) * 10) / 10
      : null;

  return {
    findings,
    summary: {
      pagesAnalyzed,
      skippedNonHtmlCount,
      missingTitles,
      duplicateTitleGroups,
      missingDescriptions,
      missingH1Count,
      multipleH1Count,
      imagesMissingAltCount,
      nearDuplicatePairs,
      averageReadabilityScore,
      pageTypeCounts,
    },
  };
}
