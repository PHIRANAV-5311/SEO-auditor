import { existsSync } from 'node:fs';
import { chromium, type Browser } from 'playwright';
import { getCrawlerIdentity, type DeviceProfile } from '@seo-auditor/shared';
import {
  extractHtmlData,
  validateAndResolveUrl,
  type ExtractedHtmlData,
  type SsrfValidationOptions,
} from '@seo-auditor/crawler';

export interface RenderResult {
  url: string;
  finalUrl: string;
  success: boolean;
  errorMessage?: string;
  renderedHtml: string;
  extracted: ExtractedHtmlData | null;
  consoleErrors: string[];
  failedResources: Array<{ url: string; reason: string }>;
  blockedSubrequests: Array<{ url: string; reason: string }>;
  renderTimeMs: number;
  screenshotBuffer: Buffer | null;
  deviceProfile: DeviceProfile;
}

export interface RenderOptions {
  deviceProfile?: DeviceProfile;
  timeoutMs?: number;
  captureScreenshot?: boolean;
  ssrfOptions?: SsrfValidationOptions;
  userAgentSuffix?: string;
}

function findSystemChromiumExecutable(): string | undefined {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }
  return undefined;
}

export class PlaywrightRenderer {
  private browser: Browser | null = null;

  async launch(): Promise<void> {
    if (this.browser) return;
    const executablePath = findSystemChromiumExecutable();
    this.browser = await chromium.launch({
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-background-networking',
        '--disable-extensions',
      ],
    });
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  async renderPage(targetUrl: string, options: RenderOptions = {}): Promise<RenderResult> {
    const deviceProfile = options.deviceProfile ?? 'mobile';
    const timeoutMs = options.timeoutMs ?? 25000;
    const ssrfOptions = options.ssrfOptions ?? {};
    const started = Date.now();
    const consoleErrors: string[] = [];
    const failedResources: Array<{ url: string; reason: string }> = [];
    const blockedSubrequests: Array<{ url: string; reason: string }> = [];

    try {
      await validateAndResolveUrl(targetUrl, ssrfOptions);
    } catch (err) {
      return {
        url: targetUrl,
        finalUrl: targetUrl,
        success: false,
        errorMessage: (err as Error).message,
        renderedHtml: '',
        extracted: null,
        consoleErrors,
        failedResources,
        blockedSubrequests,
        renderTimeMs: Date.now() - started,
        screenshotBuffer: null,
        deviceProfile,
      };
    }

    await this.launch();
    if (!this.browser) {
      throw new Error('Failed to initialize Chromium browser.');
    }

    const baseUa =
      deviceProfile === 'mobile'
        ? 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
        : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
    const crawlerUa = getCrawlerIdentity().userAgent.split(' ')[0] ?? 'CERBOVANTBot/1.0';
    const userAgent = options.userAgentSuffix ? `${baseUa} ${options.userAgentSuffix}` : `${baseUa} ${crawlerUa}`;

    const context = await this.browser.newContext({
      viewport: deviceProfile === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: deviceProfile === 'mobile',
      hasTouch: deviceProfile === 'mobile',
      userAgent,
      ignoreHTTPSErrors: false,
      javaScriptEnabled: true,
      serviceWorkers: 'block',
    });

    try {
      // Enforce SSRF validation & block heavy non-DOM media/fonts (when no screenshot needed)
      await context.route('**/*', async (route) => {
        const req = route.request();
        const resType = req.resourceType();
        if (resType === 'media' || (!options.captureScreenshot && resType === 'font')) {
          await route.abort('blockedbyclient');
          return;
        }
        const reqUrl = req.url();
        if (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:') || reqUrl === 'about:blank') {
          await route.continue();
          return;
        }
        try {
          await validateAndResolveUrl(reqUrl, ssrfOptions);
          await route.continue();
        } catch (err) {
          const reason = (err as Error).message;
          blockedSubrequests.push({ url: reqUrl, reason });
          await route.abort('accessdenied');
        }
      });

      const page = await context.newPage();
      page.setDefaultTimeout(timeoutMs);

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          consoleErrors.push(msg.text().slice(0, 500));
        }
      });
      page.on('pageerror', (err) => {
        consoleErrors.push(`PageError: ${err.message.slice(0, 500)}`);
      });
      page.on('requestfailed', (req) => {
        failedResources.push({
          url: req.url(),
          reason: req.failure()?.errorText ?? 'requestfailed',
        });
      });

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
          break;
        } catch (navErr) {
          const msg = (navErr as Error).message || '';
          const transient = /ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_TIMED_OUT|ERR_EMPTY_RESPONSE/i.test(msg);
          if (attempt === 0 && transient) {
            consoleErrors.length = 0;
            failedResources.length = 0;
            await new Promise((resolve) => setTimeout(resolve, 1200));
            continue;
          }
          throw navErr;
        }
      }

      // Wait boundedly for network idle so JS bundles & initial API calls settle on SPAs
      await page.waitForLoadState('networkidle', { timeout: Math.min(18000, timeoutMs) }).catch(() => undefined);

      // If an SPA mount container (#root, #app, #__next) is present, wait past short splash/preloader
      // states (e.g. 20-30 char spinners) until real interactive content or headings mount
      await page
        .waitForFunction(
          '(() => { const root = document.querySelector("#root, #app, #__next"); if (!root) return true; const textLen = (document.body && document.body.innerText ? document.body.innerText : "").trim().length; const semanticNodes = document.querySelectorAll("a, h1, h2, main, article").length; return textLen >= 120 && semanticNodes >= 1; })()',
          undefined,
          { timeout: Math.min(10000, Math.max(3000, timeoutMs - 2000)) },
        )
        .catch(() => undefined);

      // Brief settle for async <head> / Helmet / JSON-LD mutations after preloader unmount
      await new Promise((resolve) => setTimeout(resolve, 1000));

      const finalUrl = page.url();
      await validateAndResolveUrl(finalUrl, ssrfOptions);

      const renderedHtml = await page.content();
      const extracted = extractHtmlData(renderedHtml, finalUrl);

      let screenshotBuffer: Buffer | null = null;
      if (options.captureScreenshot) {
        screenshotBuffer = await page.screenshot({ fullPage: false, type: 'png' }).catch(() => null);
      }

      return {
        url: targetUrl,
        finalUrl,
        success: true,
        renderedHtml,
        extracted,
        consoleErrors,
        failedResources,
        blockedSubrequests,
        renderTimeMs: Date.now() - started,
        screenshotBuffer,
        deviceProfile,
      };
    } catch (err) {
      return {
        url: targetUrl,
        finalUrl: targetUrl,
        success: false,
        errorMessage: (err as Error).message,
        renderedHtml: '',
        extracted: null,
        consoleErrors,
        failedResources,
        blockedSubrequests,
        renderTimeMs: Date.now() - started,
        screenshotBuffer: null,
        deviceProfile,
      };
    } finally {
      await context.close();
    }
  }
}
