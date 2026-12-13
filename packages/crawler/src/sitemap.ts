import { gunzipSync } from 'node:zlib';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { normalizeUrlPreserveParams } from '@seo-auditor/shared';

export const MAX_SITEMAP_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_SITEMAP_URLS = 50_000;
export const MAX_SITEMAP_INDEX_DEPTH = 3;

export interface SitemapUrlEntry {
  loc: string;
  normalizedUrl: string;
  lastmod?: string;
  sitemapUrl: string;
  crossHost: boolean;
}

export interface SitemapParseError {
  sitemapUrl: string;
  reason: string;
}

export interface ParsedSitemapResult {
  sitemapUrl: string;
  isIndex: boolean;
  childSitemaps: string[];
  urls: SitemapUrlEntry[];
  errors: SitemapParseError[];
  missingLastmodCount: number;
  duplicateCount: number;
}

/**
 * Rejects XML documents containing DOCTYPE or ENTITY declarations to prevent XXE / billion-laughs attacks.
 */
export function assertSafeXml(xmlText: string, sourceUrl: string): void {
  const head = xmlText.slice(0, 8192);
  if (/<!DOCTYPE\b/i.test(head) || /<!ENTITY\b/i.test(head)) {
    throw new Error(`Rejected unsafe XML in ${sourceUrl}: DOCTYPE/ENTITY declarations are forbidden (XXE protection).`);
  }
}

export function decodeSitemapBuffer(buffer: Buffer, contentType?: string, url?: string): string {
  const looksGzip =
    (url && url.toLowerCase().endsWith('.gz')) ||
    (contentType && /gzip/i.test(contentType)) ||
    (buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b);

  const raw = looksGzip ? gunzipSync(buffer, { maxOutputLength: MAX_SITEMAP_UNCOMPRESSED_BYTES }) : buffer;
  if (raw.byteLength > MAX_SITEMAP_UNCOMPRESSED_BYTES) {
    throw new Error(`Sitemap uncompressed size (${raw.byteLength} bytes) exceeds 50MB limit.`);
  }
  return raw.toString('utf8');
}

export function parseSitemapXml(
  xmlText: string,
  sitemapUrl: string,
  seedOrigin: string,
): ParsedSitemapResult {
  const errors: SitemapParseError[] = [];
  const urls: SitemapUrlEntry[] = [];
  const childSitemaps: string[] = [];
  let missingLastmodCount = 0;
  let duplicateCount = 0;

  try {
    assertSafeXml(xmlText, sitemapUrl);
  } catch (err) {
    errors.push({ sitemapUrl, reason: (err as Error).message });
    return { sitemapUrl, isIndex: false, childSitemaps, urls, errors, missingLastmodCount, duplicateCount };
  }

  const validation = XMLValidator.validate(xmlText);
  if (validation !== true) {
    errors.push({
      sitemapUrl,
      reason: `Invalid XML: ${validation.err.msg} (line ${validation.err.line}, col ${validation.err.col})`,
    });
    return { sitemapUrl, isIndex: false, childSitemaps, urls, errors, missingLastmodCount, duplicateCount };
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    trimValues: true,
    processEntities: false, // disable XML entity expansion
  });

  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xmlText) as Record<string, unknown>;
  } catch (err) {
    errors.push({ sitemapUrl, reason: `Invalid XML: ${(err as Error).message}` });
    return { sitemapUrl, isIndex: false, childSitemaps, urls, errors, missingLastmodCount, duplicateCount };
  }

  const seedHost = new URL(seedOrigin).hostname.toLowerCase();

  if (doc.sitemapindex && typeof doc.sitemapindex === 'object') {
    const idxObj = doc.sitemapindex as { sitemap?: unknown };
    const entries = Array.isArray(idxObj.sitemap)
      ? idxObj.sitemap
      : idxObj.sitemap
        ? [idxObj.sitemap]
        : [];

    for (const item of entries) {
      if (!item || typeof item !== 'object') continue;
      const loc = String((item as Record<string, unknown>).loc ?? '').trim();
      if (!loc) {
        errors.push({ sitemapUrl, reason: 'Sitemap index entry missing <loc>.' });
        continue;
      }
      try {
        const normalized = normalizeUrlPreserveParams(loc);
        childSitemaps.push(normalized.normalizedUrl);
      } catch {
        errors.push({ sitemapUrl, reason: `Invalid child sitemap <loc>: ${loc}` });
      }
    }

    return {
      sitemapUrl,
      isIndex: true,
      childSitemaps: Array.from(new Set(childSitemaps)),
      urls,
      errors,
      missingLastmodCount,
      duplicateCount,
    };
  }

  if (doc.urlset && typeof doc.urlset === 'object') {
    const urlset = doc.urlset as { url?: unknown };
    const entries = Array.isArray(urlset.url) ? urlset.url : urlset.url ? [urlset.url] : [];
    const seen = new Set<string>();

    for (const item of entries) {
      if (urls.length >= MAX_SITEMAP_URLS) {
        errors.push({ sitemapUrl, reason: `Sitemap exceeded maximum ${MAX_SITEMAP_URLS} URLs.` });
        break;
      }
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const loc = String(rec.loc ?? '').trim();
      if (!loc) {
        errors.push({ sitemapUrl, reason: 'URL entry missing <loc>.' });
        continue;
      }

      let normalizedUrl: string;
      let targetHost: string;
      try {
        const norm = normalizeUrlPreserveParams(loc);
        normalizedUrl = norm.normalizedUrl;
        targetHost = norm.hostname;
      } catch {
        errors.push({ sitemapUrl, reason: `Invalid <loc> URL: ${loc}` });
        continue;
      }

      if (seen.has(normalizedUrl)) {
        duplicateCount++;
        continue;
      }
      seen.add(normalizedUrl);

      const lastmod = rec.lastmod ? String(rec.lastmod).trim() : undefined;
      if (!lastmod) {
        missingLastmodCount++;
      }

      const crossHost = targetHost !== seedHost;
      if (crossHost) {
        errors.push({
          sitemapUrl,
          reason: `Cross-host sitemap reference (${targetHost} != ${seedHost}): ${normalizedUrl}`,
        });
      }

      urls.push({
        loc,
        normalizedUrl,
        lastmod,
        sitemapUrl,
        crossHost,
      });
    }

    return {
      sitemapUrl,
      isIndex: false,
      childSitemaps,
      urls,
      errors,
      missingLastmodCount,
      duplicateCount,
    };
  }

  errors.push({ sitemapUrl, reason: 'XML root element is neither <urlset> nor <sitemapindex>.' });
  return { sitemapUrl, isIndex: false, childSitemaps, urls, errors, missingLastmodCount, duplicateCount };
}
