import { describe, expect, it } from 'vitest';
import {
  classifyTelemetryPageType,
  formatTelemetryUrlLabel,
  type AuditProgressEvent,
} from '@seo-auditor/shared';
import {
  createEmptyTopology,
  mergeTelemetryEvent,
  urlToSphereCoord,
} from '../../apps/web/src/lib/telemetry';

describe('SEONEXA Visual Telemetry & Topology Helpers', () => {
  it('classifies homepage, blog, category, product/service, external, redirect, failed, and unprocessed nodes deterministically', () => {
    const seedOrigin = 'https://example.com';

    expect(classifyTelemetryPageType({ url: 'https://example.com/', seedOrigin, statusCode: 200, depth: 0 })).toBe('homepage');
    expect(classifyTelemetryPageType({ url: 'https://example.com/blog/seo-guide', seedOrigin, statusCode: 200, depth: 1 })).toBe('blog');
    expect(classifyTelemetryPageType({ url: 'https://example.com/programs/engineering', seedOrigin, statusCode: 200, depth: 1 })).toBe('category');
    expect(classifyTelemetryPageType({ url: 'https://example.com/services/audit', seedOrigin, statusCode: 200, depth: 1 })).toBe('product_service');
    expect(classifyTelemetryPageType({ url: 'https://external.org/docs', seedOrigin, statusCode: 200, depth: 2 })).toBe('external');
    expect(classifyTelemetryPageType({ url: 'https://example.com/old', seedOrigin, statusCode: 301, hasRedirect: true, depth: 1 })).toBe('redirect');
    expect(classifyTelemetryPageType({ url: 'https://example.com/missing', seedOrigin, statusCode: 404, depth: 1 })).toBe('failed');
    expect(classifyTelemetryPageType({ url: 'https://example.com/pending', seedOrigin, statusCode: null, processed: false, depth: 2 })).toBe('unprocessed');

    expect(formatTelemetryUrlLabel('https://example.com/', seedOrigin)).toBe('Homepage (/)');
    expect(formatTelemetryUrlLabel('https://example.com/about', seedOrigin)).toBe('/about');
  });

  it('projects URLs onto deterministic planetary radar coordinates without random jitter', () => {
    const a = urlToSphereCoord('https://example.com/blog', 1, false);
    const b = urlToSphereCoord('https://example.com/blog', 1, false);
    expect(a).toEqual(b);
    expect(a.latDeg).toBeGreaterThanOrEqual(-62);
    expect(a.latDeg).toBeLessThanOrEqual(70);
    expect(urlToSphereCoord('https://example.com/', 0, true)).toEqual({ latDeg: 22, lonDeg: -12 });
  });

  it('merges live SSE route events into unified topology for Radar, Network, and Route Telemetry', () => {
    const base = createEmptyTopology('audit-1', 'https://example.com', 'crawling');
    const ev1: AuditProgressEvent = {
      id: 'ev-1',
      auditId: 'audit-1',
      stage: 'crawling',
      message: 'Fetched /blog',
      timestamp: '2026-12-13T03:00:00.000Z',
      metrics: { discovered: 2, fetched: 1 },
      telemetry: {
        eventType: 'url_response_received',
        auditId: 'audit-1',
        sourceUrl: 'https://example.com/',
        destinationUrl: 'https://example.com/blog',
        timestamp: '2026-12-13T03:00:00.000Z',
        httpStatus: 200,
        responseDurationMs: 42,
        crawlDepth: 1,
        discoveryMethod: 'internal_html_link',
        anchorText: 'Read Blog',
        isInternal: true,
        attemptNumber: 1,
      },
    };
    const ev2: AuditProgressEvent = {
      id: 'ev-2',
      auditId: 'audit-1',
      stage: 'crawling',
      message: 'Broken /old-page',
      timestamp: '2026-12-13T03:00:01.000Z',
      metrics: { discovered: 3, fetched: 2 },
      telemetry: {
        eventType: 'crawl_error',
        auditId: 'audit-1',
        sourceUrl: 'https://example.com/blog',
        destinationUrl: 'https://example.com/old-page',
        timestamp: '2026-12-13T03:00:01.000Z',
        httpStatus: 404,
        responseDurationMs: 68,
        crawlDepth: 2,
        discoveryMethod: 'internal_html_link',
        isInternal: true,
        attemptNumber: 1,
      },
    };

    const step1 = mergeTelemetryEvent(base, ev1);
    expect(step1.next.routes.length).toBe(1);
    expect(step1.next.summary.successfulCount).toBe(1);

    const step2 = mergeTelemetryEvent(step1.next, ev2);
    expect(step2.next.routes.length).toBe(2);
    expect(step2.next.nodes.length).toBe(3);
    expect(step2.next.summary.successfulCount).toBe(1);
    expect(step2.next.summary.failedCount).toBe(1);
    expect(step2.next.routes[0]?.httpStatus).toBe(404);
  });
});
