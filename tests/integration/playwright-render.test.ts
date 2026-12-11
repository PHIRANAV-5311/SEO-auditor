import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractHtmlData } from '@seo-auditor/crawler';
import { compareRawVsRendered, PlaywrightRenderer } from '@seo-auditor/renderer';

describe('Integration: Playwright Chromium Rendering & Subrequest SSRF Blocking', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/spa') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><html><head><title>Initial</title></head><body>
          <div id="root">Loading...</div>
          <script>
            document.title = 'Hydrated SPA Title';
            document.getElementById('root').innerHTML =
              '<main><h1>Hydrated Heading</h1><p>${'Rendered content word '.repeat(40)}</p><a href="/hydrated-link">Next</a></main>';
            // Attempt an SSRF subrequest to cloud metadata that Playwright route interception MUST block:
            fetch('http://169.254.169.254/latest/meta-data/').catch(() => {});
          </script>
        </body></html>`);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body>OK</body></html>');
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('renders JS-hydrated DOM, detects raw-vs-rendered diff, and blocks SSRF subrequests in Chromium', async () => {
    const renderer = new PlaywrightRenderer();
    try {
      const target = `${baseUrl}/spa`;
      const rawHtml = `<!doctype html><html><head><title>Initial</title></head><body><div id="root">Loading...</div></body></html>`;
      const rawExtracted = extractHtmlData(rawHtml, target);

      const rendered = await renderer.renderPage(target, {
        deviceProfile: 'desktop',
        captureScreenshot: true,
        ssrfOptions: { allowLoopbackForTesting: true, allowedPorts: undefined },
      });

      expect(rendered.success).toBe(true);
      expect(rendered.extracted?.title).toBe('Hydrated SPA Title');
      expect(rendered.extracted?.h1Texts).toEqual(['Hydrated Heading']);
      expect(rendered.screenshotBuffer?.byteLength).toBeGreaterThan(100);

      // SSRF subrequest to 169.254.169.254 must be blocked by context.route()
      expect(
        rendered.blockedSubrequests.some((b) => b.url.includes('169.254.169.254')),
      ).toBe(true);

      const diff = compareRawVsRendered(rawExtracted, rendered.extracted!);
      expect(diff.hasMeaningfulDifference).toBe(true);
      expect(diff.titleChanged).toBe(true);
      expect(diff.h1Changed).toBe(true);
    } finally {
      await renderer.close();
    }
  }, 45000);
});
