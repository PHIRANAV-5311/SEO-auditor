import { createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  CRAWLER_REGISTRY,
  isUrlInScope,
  normalizeUrlPreserveParams,
} from '@seo-auditor/shared';
import {
  assertSafeXml,
  evaluateCrawlerRegistryAccess,
  evaluateRobotsUrl,
  extractHtmlData,
  parseRobotsTxt,
  parseSitemapXml,
} from '@seo-auditor/crawler';
import { inspectLlmsTxt } from '@seo-auditor/aeo-engine';

describe('URL Normalization & Scope Management', () => {
  it('normalizes scheme/host/ports/fragments while preserving and sorting query parameters', () => {
    const res = normalizeUrlPreserveParams('HTTPS://Example.COM:443/products?b=2&a=1#section');
    expect(res.normalizedUrl).toBe('https://example.com/products?a=1&b=2');
    expect(res.origin).toBe('https://example.com');
  });

  it('never drops unknown query parameters', () => {
    const res = normalizeUrlPreserveParams('https://example.com/search?q=seo&page=3&sort=asc');
    expect(res.search).toBe('?page=3&q=seo&sort=asc');
  });

  it('enforces same_origin, same_registrable_domain, and approved_subdomains policies', () => {
    expect(isUrlInScope('https://blog.example.com/post', 'https://example.com', 'same_origin').allowed).toBe(false);
    expect(
      isUrlInScope('https://blog.example.com/post', 'https://example.com', 'same_registrable_domain').allowed,
    ).toBe(true);
    expect(
      isUrlInScope('https://docs.example.com/api', 'https://example.com', 'approved_subdomains', [
        'docs.example.com',
      ]).allowed,
    ).toBe(true);
    expect(isUrlInScope('https://evil.com/phish', 'https://example.com', 'same_registrable_domain').allowed).toBe(
      false,
    );
  });
});

describe('Robots.txt & Google Compatibility Suite', () => {
  const sampleRobots = `
\uFEFFUser-agent: *
Disallow: /admin
Allow: /admin/public
Disallow: /*.pdf$

User-agent: Googlebot
Disallow: /private/

User-agent: Googlebot
Disallow: /temp/

User-agent: GPTBot
Disallow: /

Sitemap: https://example.com/sitemap.xml
`;

  it('parses BOM, combines split user-agent groups, and extracts sitemaps', () => {
    const parsed = parseRobotsTxt(sampleRobots);
    expect(parsed.sitemaps).toEqual(['https://example.com/sitemap.xml']);
    const googleGroup = parsed.groups.find((g) => g.userAgents.includes('googlebot'));
    expect(googleGroup?.rules.length).toBe(2);
  });

  it('enforces longest-match precedence and $ end-of-pattern anchors', () => {
    const parsed = parseRobotsTxt(sampleRobots);

    const adminBlocked = evaluateRobotsUrl({
      parsed,
      fetchOutcome: 'parsed',
      url: 'https://example.com/admin/settings',
      userAgent: 'SEOAuditorBot/1.0',
    });
    expect(adminBlocked.status).toBe('crawl_disallowed');
    expect(adminBlocked.matchedRule).toBe('Disallow: /admin');

    const adminPublicAllowed = evaluateRobotsUrl({
      parsed,
      fetchOutcome: 'parsed',
      url: 'https://example.com/admin/public/guide',
      userAgent: 'SEOAuditorBot/1.0',
    });
    expect(adminPublicAllowed.status).toBe('crawl_allowed');
    expect(adminPublicAllowed.matchedRule).toBe('Allow: /admin/public');

    const pdfBlocked = evaluateRobotsUrl({
      parsed,
      fetchOutcome: 'parsed',
      url: 'https://example.com/docs/report.pdf',
      userAgent: 'SEOAuditorBot/1.0',
    });
    expect(pdfBlocked.status).toBe('crawl_disallowed');

    const pdfQueryAllowed = evaluateRobotsUrl({
      parsed,
      fetchOutcome: 'parsed',
      url: 'https://example.com/docs/report.pdf?download=1',
      userAgent: 'SEOAuditorBot/1.0',
    });
    expect(pdfQueryAllowed.status).toBe('crawl_allowed');
  });

  it('distinguishes 4xx missing vs 5xx temporarily unavailable robots.txt', () => {
    const missing = evaluateRobotsUrl({
      parsed: null,
      fetchOutcome: 'allowed_missing_4xx',
      url: 'https://example.com/page',
      userAgent: 'Googlebot',
      mode: 'google',
    });
    expect(missing.status).toBe('crawl_allowed');
    expect(missing.allowed).toBe(true);

    const serverErr = evaluateRobotsUrl({
      parsed: null,
      fetchOutcome: 'temporarily_unavailable_5xx',
      url: 'https://example.com/page',
      userAgent: 'Googlebot',
      mode: 'google',
    });
    expect(serverErr.status).toBe('temporarily_unavailable');
  });

  it('classifies Google-Extended as robots_product_token separate from HTTP crawlers', () => {
    const ge = CRAWLER_REGISTRY.find((c) => c.token === 'Google-Extended');
    expect(ge?.classification).toBe('robots_product_token');

    const parsed = parseRobotsTxt(sampleRobots);
    const matrix = evaluateCrawlerRegistryAccess(parsed, 'parsed', 'https://example.com/');
    expect(matrix.GPTBot?.allowed).toBe(false);
    expect(matrix['OAI-SearchBot']?.allowed).toBe(true);
  });
});

describe('Sitemap XML & XXE Security', () => {
  it('rejects XML with DOCTYPE/ENTITY declarations (XXE prevention)', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><urlset><url><loc>https://example.com/&xxe;</loc></url></urlset>`;
    expect(() => assertSafeXml(xxe, 'https://example.com/sitemap.xml')).toThrow(/XXE/);
    const parsed = parseSitemapXml(xxe, 'https://example.com/sitemap.xml', 'https://example.com');
    expect(parsed.errors.length).toBeGreaterThan(0);
    expect(parsed.urls.length).toBe(0);
  });

  it('parses valid urlset and detects duplicates and cross-host URLs', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/</loc><lastmod>2026-01-01</lastmod></url>
      <url><loc>https://example.com/</loc></url>
      <url><loc>https://otherdomain.com/page</loc></url>
    </urlset>`;
    const parsed = parseSitemapXml(xml, 'https://example.com/sitemap.xml', 'https://example.com');
    expect(parsed.urls.length).toBe(2);
    expect(parsed.duplicateCount).toBe(1);
    expect(parsed.urls.some((u) => u.crossHost)).toBe(true);
  });

  it('extracts HTML metadata, headings, decorative alt="", and JSON-LD accurately', () => {
    const html = `<!doctype html><html lang="en"><head>
      <title>SEO Guide</title>
      <meta name="description" content="Complete technical guide">
      <link rel="canonical" href="/guide">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"SEO Guide","author":"Team","datePublished":"2026-01-01"}</script>
    </head><body>
      <main>
        <h1>Main Heading</h1>
        <h2>Subheading</h2>
        <p>First real paragraph of main content.</p>
        <img src="/hero.png" alt="Diagram">
        <img src="/spacer.png" alt="">
        <img src="/broken.png">
        <a href="/about">About Us</a>
      </main>
    </body></html>`;
    const ext = extractHtmlData(html, 'https://example.com/guide');
    expect(ext.title).toBe('SEO Guide');
    expect(ext.canonicalUrl).toBe('https://example.com/guide');
    expect(ext.h1Texts).toEqual(['Main Heading']);
    expect(ext.images[1]?.isDecorative).toBe(true);
    expect(ext.images[2]?.hasAltAttr).toBe(false);
    expect(ext.structuredData[0]?.validJson).toBe(true);
    expect(ext.structuredData[0]?.types).toEqual(['Article']);
  });
});

describe('llms.txt SPA HTML Fallback Rejection', () => {
  it('marks HTTP 200 HTML SPA fallback on /llms.txt as non-existent', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/llms.txt') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html><head><title>SPA</title></head><body><div id="root"></div></body></html>');
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const res = await inspectLlmsTxt(`http://127.0.0.1:${port}`, { allowLoopbackForTesting: true, allowedPorts: undefined });
      expect(res.exists).toBe(false);
      expect(res.statusCode).toBe(200);
      expect(res.note).toMatch(/HTML SPA fallback/i);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('recognizes genuine plain-text /llms.txt', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/llms.txt') {
        res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' });
        res.end('# Site Summary\n\n- [Guide](https://example.com/guide)\n');
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const res = await inspectLlmsTxt(`http://127.0.0.1:${port}`, { allowLoopbackForTesting: true, allowedPorts: undefined });
      expect(res.exists).toBe(true);
      expect(res.hasMarkdownHeadings).toBe(true);
      expect(res.referencedUrlsCount).toBe(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
