import type { ExtractedStructuredDataBlock } from '@seo-auditor/crawler';

export interface RichResultEligibilityIssue {
  schemaType: string;
  missingRecommendedOrRequired: string[];
  eligibleForRichResult: boolean;
  note: string;
}

const GOOGLE_REQUIRED_FIELDS: Record<string, string[]> = {
  Organization: ['name', 'url'],
  WebSite: ['name', 'url'],
  WebPage: ['name'],
  Article: ['headline', 'author', 'datePublished'],
  NewsArticle: ['headline', 'author', 'datePublished'],
  BlogPosting: ['headline', 'author', 'datePublished'],
  Product: ['name', 'offers'],
  BreadcrumbList: ['itemListElement'],
  LocalBusiness: ['name', 'address'],
};

function inspectNode(node: unknown, issues: RichResultEligibilityIssue[]): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) inspectNode(item, issues);
    return;
  }
  if (typeof node !== 'object') return;

  const obj = node as Record<string, unknown>;
  if (Array.isArray(obj['@graph'])) {
    inspectNode(obj['@graph'], issues);
  }

  const rawType = obj['@type'];
  const types = typeof rawType === 'string' ? [rawType] : Array.isArray(rawType) ? rawType.map(String) : [];

  for (const t of types) {
    const reqFields = GOOGLE_REQUIRED_FIELDS[t];
    if (!reqFields) continue;
    const missing = reqFields.filter((f) => {
      const val = obj[f];
      if (val === undefined || val === null) return true;
      if (typeof val === 'string' && val.trim() === '') return true;
      if (Array.isArray(val) && val.length === 0) return true;
      return false;
    });
    issues.push({
      schemaType: t,
      missingRecommendedOrRequired: missing,
      eligibleForRichResult: missing.length === 0,
      note:
        missing.length === 0
          ? `${t} meets baseline required Schema.org/Google properties (rich result display is never guaranteed).`
          : `${t} is missing required/expected properties: ${missing.join(', ')}.`,
    });
  }
}

export function validateStructuredDataBlocks(blocks: ExtractedStructuredDataBlock[]): {
  invalidBlocks: Array<{ format: string; error: string; snippet: string }>;
  eligibilityChecks: RichResultEligibilityIssue[];
  detectedTypes: string[];
} {
  const invalidBlocks: Array<{ format: string; error: string; snippet: string }> = [];
  const eligibilityChecks: RichResultEligibilityIssue[] = [];
  const detectedTypes = new Set<string>();

  for (const block of blocks) {
    for (const t of block.types) detectedTypes.add(t);
    if (block.format === 'json-ld' && !block.validJson) {
      invalidBlocks.push({
        format: block.format,
        error: block.parseError ?? 'Invalid JSON syntax',
        snippet: block.raw.slice(0, 240),
      });
      continue;
    }
    if (block.format === 'json-ld' && block.parsed) {
      inspectNode(block.parsed, eligibilityChecks);
    }
  }

  return {
    invalidBlocks,
    eligibilityChecks,
    detectedTypes: Array.from(detectedTypes),
  };
}
