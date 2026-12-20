import type { ExtractedStructuredDataBlock } from '@seo-auditor/crawler';
import type { PageType } from './page-classifier.js';

export interface RichResultEligibilityIssue {
  schemaType: string;
  missingRecommendedOrRequired: string[];
  eligibleForRichResult: boolean;
  note: string;
}

export type SchemaRelevanceStatus = 'relevant' | 'generic_only' | 'none';

export interface EntityConflict {
  schemaType: string;
  names: string[];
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
      if (typeof val === 'object' && !Array.isArray(val)) {
        const nested = val as Record<string, unknown>;
        if ('name' in nested && (typeof nested.name !== 'string' || nested.name.trim() === '')) return true;
        if ('url' in nested && typeof nested.url === 'string' && nested.url.trim() === '' && Object.keys(nested).length <= 2) return true;
      }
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

export function validateStructuredDataBlocks(
  blocks: ExtractedStructuredDataBlock[],
  pageType: PageType = 'other',
): {
  invalidBlocks: Array<{ format: string; error: string; snippet: string }>;
  eligibilityChecks: RichResultEligibilityIssue[];
  detectedTypes: string[];
  relevanceStatus: SchemaRelevanceStatus;
  entityConflicts: EntityConflict[];
} {
  const invalidBlocks: Array<{ format: string; error: string; snippet: string }> = [];
  const eligibilityChecks: RichResultEligibilityIssue[] = [];
  const detectedTypes = new Set<string>();
  const namesByType = new Map<string, Set<string>>();

  const collectNames = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      for (const item of node) collectNames(item);
      return;
    }
    if (typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj['@graph'])) collectNames(obj['@graph']);
    const t = typeof obj['@type'] === 'string' ? obj['@type'] : null;
    const n = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (t && n && ['Organization', 'LocalBusiness', 'Product', 'WebSite'].includes(t)) {
      const set = namesByType.get(t) ?? new Set<string>();
      set.add(n);
      namesByType.set(t, set);
    }
  };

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
      collectNames(block.parsed);
    }
  }

  const entityConflicts: EntityConflict[] = [];
  for (const [schemaType, names] of namesByType.entries()) {
    if (names.size > 1) {
      const arr = Array.from(names);
      entityConflicts.push({
        schemaType,
        names: arr,
        note: `Conflicting ${schemaType} entities on page: ${arr.join(' vs ')}`,
      });
    }
  }

  let relevanceStatus: SchemaRelevanceStatus = 'none';
  if (detectedTypes.size > 0) {
    const pageSpecificExpected: Partial<Record<PageType, string[]>> = {
      blog: ['Article', 'BlogPosting', 'NewsArticle'],
      product: ['Product'],
      category: ['CollectionPage', 'ItemList', 'BreadcrumbList'],
      contact: ['ContactPage', 'LocalBusiness', 'Organization'],
      homepage: ['WebSite', 'Organization', 'LocalBusiness'],
      informational: ['AboutPage', 'FAQPage', 'WebPage', 'Organization', 'LocalBusiness'],
    };
    const expected = pageSpecificExpected[pageType];
    if (!expected || expected.some((t) => detectedTypes.has(t))) {
      relevanceStatus = 'relevant';
    } else {
      relevanceStatus = 'generic_only';
    }
  }

  return {
    invalidBlocks,
    eligibilityChecks,
    detectedTypes: Array.from(detectedTypes),
    relevanceStatus,
    entityConflicts,
  };
}
