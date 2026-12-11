import type { ExtractedHtmlData } from '@seo-auditor/crawler';

export interface RawVsRenderedDiff {
  hasMeaningfulDifference: boolean;
  titleChanged: boolean;
  rawTitle: string | null;
  renderedTitle: string | null;
  descriptionChanged: boolean;
  canonicalChanged: boolean;
  rawCanonical: string | null;
  renderedCanonical: string | null;
  robotsChanged: boolean;
  rawRobots: string | null;
  renderedRobots: string | null;
  h1Changed: boolean;
  rawH1s: string[];
  renderedH1s: string[];
  rawWordCount: number;
  renderedWordCount: number;
  wordCountDelta: number;
  jsOnlyInternalLinks: string[];
  jsOnlyStructuredDataTypes: string[];
  criticalSignals: string[];
}

function normalizeStr(v: string | null | undefined): string {
  return (v ?? '').replace(/\s+/g, ' ').trim();
}

export function compareRawVsRendered(
  raw: ExtractedHtmlData,
  rendered: ExtractedHtmlData,
): RawVsRenderedDiff {
  const titleChanged = normalizeStr(raw.title) !== normalizeStr(rendered.title);
  const descriptionChanged = normalizeStr(raw.metaDescription) !== normalizeStr(rendered.metaDescription);
  const canonicalChanged = normalizeStr(raw.canonicalUrl) !== normalizeStr(rendered.canonicalUrl);
  const robotsChanged = normalizeStr(raw.metaRobots) !== normalizeStr(rendered.metaRobots);

  const rawH1Norm = raw.h1Texts.map(normalizeStr).join(' | ');
  const rendH1Norm = rendered.h1Texts.map(normalizeStr).join(' | ');
  const h1Changed = rawH1Norm !== rendH1Norm;

  const wordCountDelta = rendered.wordCount - raw.wordCount;

  const rawLinks = new Set(
    raw.links.filter((l) => l.isInternal && l.resolvedUrl).map((l) => l.resolvedUrl!),
  );
  const jsOnlyInternalLinks = Array.from(
    new Set(
      rendered.links
        .filter((l) => l.isInternal && l.resolvedUrl && !rawLinks.has(l.resolvedUrl))
        .map((l) => l.resolvedUrl!),
    ),
  );

  const rawSchemaTypes = new Set(raw.structuredData.flatMap((s) => s.types));
  const jsOnlyStructuredDataTypes = Array.from(
    new Set(rendered.structuredData.flatMap((s) => s.types).filter((t) => !rawSchemaTypes.has(t))),
  );

  const criticalSignals: string[] = [];
  if (titleChanged && !raw.title && rendered.title) {
    criticalSignals.push('Title is injected exclusively by client-side JavaScript.');
  }
  if (canonicalChanged) {
    criticalSignals.push(
      `Canonical changed after rendering (${raw.canonicalUrl ?? 'none'} -> ${rendered.canonicalUrl ?? 'none'}).`,
    );
  }
  if (robotsChanged) {
    criticalSignals.push(
      `Meta robots changed after rendering (${raw.metaRobots ?? 'none'} -> ${rendered.metaRobots ?? 'none'}).`,
    );
  }
  if (h1Changed && raw.h1Texts.length === 0 && rendered.h1Texts.length > 0) {
    criticalSignals.push('Primary H1 heading appears only after JavaScript rendering.');
  }
  if (raw.wordCount < 50 && rendered.wordCount >= 150) {
    criticalSignals.push(
      `Main content relies heavily on JS hydration (raw ${raw.wordCount} words -> rendered ${rendered.wordCount} words).`,
    );
  } else if (wordCountDelta >= 150 && rendered.wordCount > raw.wordCount * 2) {
    criticalSignals.push(
      `Substantial main text injected after JS rendering (+${wordCountDelta} words).`,
    );
  }
  if (jsOnlyInternalLinks.length >= 5) {
    criticalSignals.push(`${jsOnlyInternalLinks.length} internal links appear only after JS rendering.`);
  }
  if (jsOnlyStructuredDataTypes.length > 0) {
    criticalSignals.push(
      `Structured data types injected via JS: ${jsOnlyStructuredDataTypes.join(', ')}.`,
    );
  }

  return {
    hasMeaningfulDifference: criticalSignals.length > 0,
    titleChanged,
    rawTitle: raw.title,
    renderedTitle: rendered.title,
    descriptionChanged,
    canonicalChanged,
    rawCanonical: raw.canonicalUrl,
    renderedCanonical: rendered.canonicalUrl,
    robotsChanged,
    rawRobots: raw.metaRobots,
    renderedRobots: rendered.metaRobots,
    h1Changed,
    rawH1s: raw.h1Texts,
    renderedH1s: rendered.h1Texts,
    rawWordCount: raw.wordCount,
    renderedWordCount: rendered.wordCount,
    wordCountDelta,
    jsOnlyInternalLinks,
    jsOnlyStructuredDataTypes,
    criticalSignals,
  };
}
