import * as cheerio from 'cheerio';
import {
  isCloudflareEmailProtectionContext,
  normalizeUrlPreserveParams,
  type LinkType,
} from '@seo-auditor/shared';

export interface ExtractedHeading {
  level: number;
  text: string;
  isHidden: boolean;
  inChromeRegion?: boolean;
}

export interface ExtractedCanonicalTag {
  rawHref: string;
  resolvedUrl: string | null;
  isEmpty: boolean;
  isPlaceholder: boolean;
}

export interface ExtractedLink {
  rawHref: string;
  resolvedUrl: string | null;
  anchorText: string;
  accessibleName?: string;
  inChromeRegion?: boolean;
  rel: string;
  linkType: LinkType;
  isInternal: boolean;
  isCloudflareEmailProtection: boolean;
  nofollow: boolean;
  rawHtmlSnippet: string;
}

export interface ExtractedImage {
  src: string;
  resolvedSrc: string | null;
  hasAltAttr: boolean;
  alt: string | null;
  isDecorative: boolean;
  width: string | null;
  height: string | null;
  loading: string | null;
  hasSrcset: boolean;
  hasSizes: boolean;
}

export interface ExtractedStructuredDataBlock {
  format: 'json-ld' | 'microdata' | 'rdfa';
  raw: string;
  validJson: boolean;
  parseError?: string;
  types: string[];
  parsed?: unknown;
}

export interface ExtractedHtmlData {
  title: string | null;
  titleCount: number;
  metaDescription: string | null;
  metaDescriptionCount: number;
  canonicalUrl: string | null;
  canonicals: ExtractedCanonicalTag[];
  hasEmptyCanonical: boolean;
  hasMultipleCanonicals: boolean;
  hasConflictingCanonicals: boolean;
  metaRobots: string | null;
  lang: string | null;
  viewport: string | null;
  mixedContentUrls: string[];
  openGraph: Record<string, string>;
  twitterCard: Record<string, string>;
  hreflangLinks: Array<{ hreflang: string; href: string }>;
  pagination: { next: string | null; prev: string | null };
  headings: ExtractedHeading[];
  h1Texts: string[];
  hiddenH1Texts: string[];
  links: ExtractedLink[];
  images: ExtractedImage[];
  structuredData: ExtractedStructuredDataBlock[];
  mainContentText: string;
  wordCount: number;
  authorText: string | null;
  publishedDate: string | null;
  modifiedDate: string | null;
  isCloudflareChallengePage: boolean;
}

function collectJsonLdTypes(node: unknown, types: Set<string>): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdTypes(item, types);
    return;
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    const t = obj['@type'];
    if (typeof t === 'string') types.add(t);
    else if (Array.isArray(t)) {
      for (const entry of t) {
        if (typeof entry === 'string') types.add(entry);
      }
    }
    if (obj['@graph']) collectJsonLdTypes(obj['@graph'], types);
  }
}

function hasPlaceholderToken(rawHref: string): boolean {
  return /%[a-zA-Z0-9_-]+%|{{\s*[\w.-]+\s*}}|\$\{[\w.-]+\}/.test(rawHref);
}

export function extractHtmlData(html: string, pageUrl: string): ExtractedHtmlData {
  const $ = cheerio.load(html);
  const pageOrigin = new URL(pageUrl).origin;

  const titleElements = $('title');
  const titleCount = titleElements.length;
  const titleEl = $('head > title').first().text().trim() || titleElements.first().text().trim();
  const title = titleEl.length > 0 ? titleEl : null;

  const descEls = $('meta[name="description" i], meta[property="description" i]');
  const metaDescriptionCount = descEls.length;
  const descAttr =
    $('meta[name="description" i]').attr('content') ??
    $('meta[property="description" i]').attr('content');
  const metaDescription = descAttr !== undefined ? descAttr.trim() : null;

  // Extract ALL link[rel="canonical"] elements
  const canonicals: ExtractedCanonicalTag[] = [];
  $('link[rel="canonical" i]').each((_, el) => {
    const rawHref = $(el).attr('href')?.trim() ?? '';
    const isEmpty = rawHref.length === 0;
    const isPlaceholder = !isEmpty && hasPlaceholderToken(rawHref);
    let resolvedUrl: string | null = null;
    if (!isEmpty && !isPlaceholder) {
      try {
        resolvedUrl = normalizeUrlPreserveParams(rawHref, pageUrl).normalizedUrl;
      } catch {
        resolvedUrl = null;
      }
    } else if (isPlaceholder) {
      try {
        resolvedUrl = new URL(rawHref, pageUrl).toString();
      } catch {
        resolvedUrl = rawHref;
      }
    }
    canonicals.push({ rawHref, resolvedUrl, isEmpty, isPlaceholder });
  });

  const nonEmptyResolved = canonicals.filter((c) => !c.isEmpty).map((c) => c.resolvedUrl ?? c.rawHref);
  const canonicalUrl = nonEmptyResolved[0] ?? null;
  const hasEmptyCanonical = canonicals.some((c) => c.isEmpty);
  const hasMultipleCanonicals = canonicals.length > 1;
  const hasConflictingCanonicals = new Set(nonEmptyResolved).size > 1;

  const robotsContent = $('meta[name="robots" i]').attr('content')?.trim() ?? '';
  const googlebotContent = $('meta[name="googlebot" i]').attr('content')?.trim() ?? '';
  const combinedRobots = [robotsContent, googlebotContent].filter(Boolean).join(', ');
  const metaRobots = combinedRobots.length > 0 ? combinedRobots : null;
  const lang = $('html').attr('lang')?.trim() ?? null;
  const viewportRaw = $('meta[name="viewport" i]').attr('content')?.trim() ?? '';
  const viewport = viewportRaw.length > 0 ? viewportRaw : null;

  const mixedContentSet = new Set<string>();
  if (pageOrigin.startsWith('https://')) {
    $('img[src], script[src], iframe[src], link[rel="stylesheet" i][href]').each((_, el) => {
      const ref = ($(el).attr('src') ?? $(el).attr('href') ?? '').trim();
      if (/^http:\/\//i.test(ref)) {
        mixedContentSet.add(ref);
      }
    });
  }
  const mixedContentUrls = Array.from(mixedContentSet);

  const openGraph: Record<string, string> = {};
  $('meta[property^="og:" i]').each((_, el) => {
    const prop = $(el).attr('property')?.trim().toLowerCase();
    const content = $(el).attr('content')?.trim();
    if (prop && content !== undefined) openGraph[prop] = content;
  });

  const twitterCard: Record<string, string> = {};
  $('meta[name^="twitter:" i]').each((_, el) => {
    const name = $(el).attr('name')?.trim().toLowerCase();
    const content = $(el).attr('content')?.trim();
    if (name && content !== undefined) twitterCard[name] = content;
  });

  const hreflangLinks: Array<{ hreflang: string; href: string }> = [];
  $('link[rel="alternate" i][hreflang]').each((_, el) => {
    const hreflang = $(el).attr('hreflang')?.trim();
    const href = $(el).attr('href')?.trim();
    if (hreflang && href) hreflangLinks.push({ hreflang, href });
  });

  const pagination = {
    next: $('link[rel="next" i]').attr('href')?.trim() ?? null,
    prev: $('link[rel="prev" i]').attr('href')?.trim() ?? null,
  };

  // Heading extraction including nested elements, aria-label/img-alt fallback, and hidden detection
  const headings: ExtractedHeading[] = [];
  const h1Texts: string[] = [];
  const hiddenH1Texts: string[] = [];
  $('h1, h2, h3, h4, h5, h6').each((_, el) => {
    const tag = el.tagName.toLowerCase();
    const level = Number(tag.slice(1));
    const $el = $(el);
    let text = $el.text().replace(/\s+/g, ' ').trim();
    if (!text) {
      const aria = $el.attr('aria-label')?.trim() ?? '';
      const imgAlt = $el.find('img[alt]').first().attr('alt')?.trim() ?? '';
      text = aria || imgAlt;
    }
    const style = ($el.attr('style') ?? '').toLowerCase().replace(/\s+/g, '');
    const isHidden =
      $el.attr('aria-hidden') === 'true' ||
      $el.attr('hidden') !== undefined ||
      style.includes('display:none') ||
      style.includes('visibility:hidden');
    const inChromeRegion =
      $el.closest('nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]').length > 0;

    headings.push({ level, text, isHidden, inChromeRegion });
    if (level === 1 && text) {
      if (isHidden) hiddenH1Texts.push(text);
      else h1Texts.push(text);
    }
  });

  const pageHasEmailDecodeScript =
    $('script[src*="email-decode.min.js" i]').length > 0 ||
    $('script[src*="/cdn-cgi/scripts/" i][src*="email-decode" i]').length > 0;

  // Link extraction with explicit LinkType & Cloudflare Email Obfuscation awareness
  const links: ExtractedLink[] = [];
  $('a[href]').each((_, el) => {
    const $el = $(el);
    const rawHref = $el.attr('href')?.trim() ?? '';
    const rel = ($el.attr('rel') ?? '').toLowerCase();
    const anchorText = $el.text().replace(/\s+/g, ' ').trim();
    const ariaLabel = $el.attr('aria-label')?.trim() ?? '';
    const titleAttr = $el.attr('title')?.trim() ?? '';
    const imgAlt = $el.find('img[alt]').first().attr('alt')?.trim() ?? '';
    // Per W3C ARIA AccName, aria-label overrides inner visible text
    const accessibleName = ariaLabel || anchorText || titleAttr || imgAlt;
    const inChromeRegion =
      $el.closest('nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]').length > 0;
    const classAttr = $el.attr('class') ?? '';
    const dataCfEmail = $el.attr('data-cfemail') ?? null;
    const hasCfEmailChild = $el.find('[data-cfemail], .__cf_email__').length > 0;
    const rawHtmlSnippet = $.html(el).slice(0, 220);

    const isCfEmail = isCloudflareEmailProtectionContext({
      href: rawHref,
      classAttr,
      dataCfEmail,
      hasCfEmailChild,
      pageHasEmailDecodeScript,
    });

    if (isCfEmail) {
      links.push({
        rawHref,
        resolvedUrl: null,
        anchorText,
        rel,
        linkType: 'email_obfuscation',
        isInternal: false,
        isCloudflareEmailProtection: true,
        nofollow: rel.split(/\s+/).includes('nofollow'),
        rawHtmlSnippet,
      });
      return;
    }

    if (!rawHref) {
      links.push({
        rawHref,
        resolvedUrl: null,
        anchorText,
        rel,
        linkType: 'empty',
        isInternal: false,
        isCloudflareEmailProtection: false,
        nofollow: rel.split(/\s+/).includes('nofollow'),
        rawHtmlSnippet,
      });
      return;
    }

    if (rawHref.startsWith('#')) {
      links.push({
        rawHref,
        resolvedUrl: null,
        anchorText,
        rel,
        linkType: 'fragment',
        isInternal: false,
        isCloudflareEmailProtection: false,
        nofollow: false,
        rawHtmlSnippet,
      });
      return;
    }
    if (/^mailto:/i.test(rawHref)) {
      links.push({
        rawHref,
        resolvedUrl: null,
        anchorText,
        rel,
        linkType: 'mailto',
        isInternal: false,
        isCloudflareEmailProtection: false,
        nofollow: false,
        rawHtmlSnippet,
      });
      return;
    }
    if (/^tel:/i.test(rawHref)) {
      links.push({
        rawHref,
        resolvedUrl: null,
        anchorText,
        rel,
        linkType: 'tel',
        isInternal: false,
        isCloudflareEmailProtection: false,
        nofollow: false,
        rawHtmlSnippet,
      });
      return;
    }
    if (/^javascript:/i.test(rawHref)) {
      links.push({
        rawHref,
        resolvedUrl: null,
        anchorText,
        rel,
        linkType: 'javascript',
        isInternal: false,
        isCloudflareEmailProtection: false,
        nofollow: false,
        rawHtmlSnippet,
      });
      return;
    }

    let resolvedUrl: string | null = null;
    let isInternal = false;
    let linkType: LinkType = 'special_app';
    try {
      const norm = normalizeUrlPreserveParams(rawHref, pageUrl);
      resolvedUrl = norm.normalizedUrl;
      isInternal = norm.origin === pageOrigin;
      linkType = isInternal ? 'internal_http' : 'external_http';
    } catch {
      resolvedUrl = null;
    }

    links.push({
      rawHref,
      resolvedUrl,
      anchorText,
      accessibleName,
      inChromeRegion,
      rel,
      linkType,
      isInternal,
      isCloudflareEmailProtection: false,
      nofollow: rel.split(/\s+/).includes('nofollow'),
      rawHtmlSnippet,
    });
  });

  const images: ExtractedImage[] = [];
  $('img').each((_, el) => {
    const src = $(el).attr('src')?.trim() ?? $(el).attr('data-src')?.trim() ?? '';
    let resolvedSrc: string | null = null;
    if (src && !src.startsWith('data:')) {
      try {
        resolvedSrc = normalizeUrlPreserveParams(src, pageUrl).normalizedUrl;
      } catch {
        resolvedSrc = null;
      }
    }
    const altRaw = $(el).attr('alt');
    const hasAltAttr = altRaw !== undefined;
    const alt = hasAltAttr ? altRaw.trim() : null;
    const role = $(el).attr('role')?.toLowerCase();
    const ariaHidden = $(el).attr('aria-hidden') === 'true';
    const wAttr = $(el).attr('width')?.trim() ?? null;
    const hAttr = $(el).attr('height')?.trim() ?? null;
    const isTrackingPixel = wAttr === '1' && hAttr === '1';
    const isDecorative = (hasAltAttr && alt === '') || role === 'presentation' || role === 'none' || ariaHidden || isTrackingPixel;
    images.push({
      src,
      resolvedSrc,
      hasAltAttr,
      alt,
      isDecorative,
      width: $(el).attr('width')?.trim() ?? null,
      height: $(el).attr('height')?.trim() ?? null,
      loading: $(el).attr('loading')?.trim() ?? null,
      hasSrcset: Boolean($(el).attr('srcset')),
      hasSizes: Boolean($(el).attr('sizes')),
    });
  });

  const structuredData: ExtractedStructuredDataBlock[] = [];
  $('script[type="application/ld+json" i]').each((_, el) => {
    const raw = $(el).html()?.trim() ?? '';
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const types = new Set<string>();
      collectJsonLdTypes(parsed, types);
      structuredData.push({
        format: 'json-ld',
        raw,
        validJson: true,
        types: Array.from(types),
        parsed,
      });
    } catch (err) {
      structuredData.push({
        format: 'json-ld',
        raw,
        validJson: false,
        parseError: (err as Error).message,
        types: [],
      });
    }
  });

  $('[itemscope]').each((_, el) => {
    const itemType = $(el).attr('itemtype')?.trim() ?? '';
    structuredData.push({
      format: 'microdata',
      raw: $.html(el).slice(0, 500),
      validJson: true,
      types: itemType ? [itemType.split('/').pop() ?? itemType] : ['MicrodataItem'],
    });
  });

  $('[typeof]').each((_, el) => {
    const typeOf = $(el).attr('typeof')?.trim() ?? '';
    if (typeOf) {
      structuredData.push({
        format: 'rdfa',
        raw: $.html(el).slice(0, 500),
        validJson: true,
        types: typeOf.split(/\s+/),
      });
    }
  });

  const authorText =
    $('meta[name="author" i]').attr('content')?.trim() ??
    $('[rel="author" i]').first().text().trim() ??
    null;

  const publishedDate =
    $('meta[property="article:published_time" i]').attr('content')?.trim() ??
    $('time[datetime]').first().attr('datetime')?.trim() ??
    null;

  const modifiedDate =
    $('meta[property="article:modified_time" i]').attr('content')?.trim() ?? null;

  const isCloudflareChallengePage =
    Boolean($('#challenge-running, #challenge-form, .cf-browser-verification').length) ||
    /just a moment\.\.\./i.test(title ?? '') ||
    /attention required! \| cloudflare/i.test(title ?? '');

  // Main content extraction on a cloned DOM stripping boilerplate containers
  const $clone = cheerio.load(html);
  $clone('script, style, noscript, svg, template, nav, header, footer, aside').remove();
  const mainRoot = $clone('main, article, [role="main"]').first();
  const textSource = mainRoot.length > 0 ? mainRoot : $clone('body');
  const mainContentText = textSource.text().replace(/\s+/g, ' ').trim();
  const wordCount = mainContentText ? mainContentText.split(/\s+/).filter(Boolean).length : 0;

  return {
    title,
    titleCount,
    metaDescription,
    metaDescriptionCount,
    canonicalUrl,
    canonicals,
    hasEmptyCanonical,
    hasMultipleCanonicals,
    hasConflictingCanonicals,
    metaRobots,
    lang,
    viewport,
    mixedContentUrls,
    openGraph,
    twitterCard,
    hreflangLinks,
    pagination,
    headings,
    h1Texts,
    hiddenH1Texts,
    links,
    images,
    structuredData,
    mainContentText,
    wordCount,
    authorText: authorText && authorText.length > 0 ? authorText : null,
    publishedDate: publishedDate && publishedDate.length > 0 ? publishedDate : null,
    modifiedDate: modifiedDate && modifiedDate.length > 0 ? modifiedDate : null,
    isCloudflareChallengePage,
  };
}
