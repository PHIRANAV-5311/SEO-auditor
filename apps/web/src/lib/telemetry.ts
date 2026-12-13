import {
  classifyTelemetryPageType,
  formatTelemetryUrlLabel,
  type AuditProgressEvent,
  type AuditTelemetryResponse,
  type CrawlerTopologyNode,
  type CrawlerTopologyRoute,
} from '@seo-auditor/shared';

export interface GeoCoord {
  latDeg: number;
  lonDeg: number;
}

/**
 * Deterministic topology anchor on the planetary radar sphere derived from URL hash & depth.
 * Keeps route arcs consistent across renders and refreshes without inventing GeoIP claims.
 */
export function urlToSphereCoord(url: string, depth: number, isHomepage: boolean): GeoCoord {
  if (isHomepage || depth === 0) {
    return { latDeg: 22, lonDeg: -12 };
  }
  let hash = 2166136261;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const u = ((hash >>> 0) % 10000) / 10000;
  const v = (((hash >>> 16) ^ hash) >>> 0) % 10000 / 10000;
  // Distribute between -62 deg and +68 deg latitude and full 360 longitude
  const latDeg = -58 + u * 124;
  const lonDeg = -180 + v * 360;
  return { latDeg, lonDeg };
}

export function createEmptyTopology(auditId: string, seedOrigin: string, status: string): AuditTelemetryResponse {
  return {
    auditId,
    seedOrigin,
    status,
    nodes: [],
    routes: [],
    summary: {
      totalDiscovered: 0,
      crawledCount: 0,
      routeCount: 0,
      successfulCount: 0,
      redirectedCount: 0,
      failedCount: 0,
      truncated: false,
    },
  };
}

export function mergeTelemetryEvent(
  prev: AuditTelemetryResponse,
  ev: AuditProgressEvent,
): { next: AuditTelemetryResponse; addedRouteId: string | null } {
  const t = ev.telemetry;
  if (!t) {
    if (!ev.metrics) return { next: prev, addedRouteId: null };
    return {
      next: {
        ...prev,
        status: ev.stage,
        summary: {
          ...prev.summary,
          totalDiscovered: Math.max(prev.summary.totalDiscovered, ev.metrics.discovered ?? 0),
          crawledCount: Math.max(prev.summary.crawledCount, ev.metrics.fetched ?? 0),
        },
      },
      addedRouteId: null,
    };
  }

  const nodeMap = new Map<string, CrawlerTopologyNode>(prev.nodes.map((n) => [n.url, { ...n }]));
  const routes = [...prev.routes];

  const ensureNode = (url: string, depth: number, statusCode: number | null, redirectDest: string | null, errorMsg: string | null, title: string | null): CrawlerTopologyNode => {
    const existing = nodeMap.get(url);
    const isInternal = (() => {
      try {
        return new URL(url).origin === new URL(prev.seedOrigin).origin;
      } catch {
        return true;
      }
    })();
    if (existing) {
      if (statusCode !== null) existing.statusCode = statusCode;
      if (title) existing.title = title;
      if (redirectDest) existing.redirectDestination = redirectDest;
      if (errorMsg) existing.errorMessage = errorMsg;
      existing.pageType = classifyTelemetryPageType({
        url,
        seedOrigin: prev.seedOrigin,
        statusCode: existing.statusCode,
        hasRedirect: Boolean(existing.redirectDestination),
        processed: existing.statusCode !== null,
        depth: existing.crawlDepth,
      });
      return existing;
    }

    const created: CrawlerTopologyNode = {
      id: t.urlId ?? `sse-node-${nodeMap.size + 1}`,
      url,
      label: formatTelemetryUrlLabel(url, prev.seedOrigin),
      pageType: classifyTelemetryPageType({
        url,
        seedOrigin: prev.seedOrigin,
        statusCode,
        hasRedirect: Boolean(redirectDest),
        processed: statusCode !== null,
        depth,
      }),
      statusCode,
      crawlDepth: depth,
      discoveryMethod: t.discoveryMethod ?? 'internal_html_link',
      title,
      responseTimeMs: t.responseDurationMs ?? null,
      inboundCount: 1,
      outboundCount: 0,
      isInternal,
      redirectDestination: redirectDest,
      errorMessage: errorMsg,
    };
    nodeMap.set(url, created);
    return created;
  };

  if (t.eventType === 'crawl_started') {
    ensureNode(t.destinationUrl, 0, null, null, null, null);
    return {
      next: {
        ...prev,
        status: ev.stage,
        nodes: Array.from(nodeMap.values()),
      },
      addedRouteId: null,
    };
  }

  let addedRouteId: string | null = null;
  if (
    t.eventType === 'url_response_received' ||
    t.eventType === 'redirect_detected' ||
    t.eventType === 'crawl_error' ||
    t.eventType === 'internal_link_discovered' ||
    t.eventType === 'external_link_discovered'
  ) {
    const srcNode = ensureNode(t.sourceUrl, Math.max(0, (t.crawlDepth ?? 1) - 1), null, null, null, null);
    const dstNode = ensureNode(
      t.destinationUrl,
      t.crawlDepth ?? 1,
      t.httpStatus ?? null,
      t.redirectDestination ?? null,
      t.errorMessage ?? null,
      t.title ?? null,
    );
    srcNode.outboundCount += 1;

    const existingIdx = routes.findIndex(
      (r) => r.sourceUrl === t.sourceUrl && r.destinationUrl === t.destinationUrl,
    );
    const routeState: CrawlerTopologyRoute['state'] =
      t.eventType === 'crawl_error' || t.httpStatus === 0 || (t.httpStatus !== null && t.httpStatus !== undefined && t.httpStatus >= 400)
        ? 'error'
        : t.eventType === 'redirect_detected' || Boolean(t.redirectDestination)
          ? 'redirect'
          : 'active';

    if (existingIdx >= 0) {
      const updated = {
        ...routes[existingIdx]!,
        httpStatus: t.httpStatus ?? routes[existingIdx]!.httpStatus,
        responseTimeMs: t.responseDurationMs ?? routes[existingIdx]!.responseTimeMs,
        redirectDestination: t.redirectDestination ?? routes[existingIdx]!.redirectDestination,
        errorMessage: t.errorMessage ?? routes[existingIdx]!.errorMessage,
        timestamp: t.timestamp,
        state: routeState,
      };
      routes[existingIdx] = updated;
      addedRouteId = updated.id;
    } else if (routes.length < 750) {
      const id = `sse-route-${ev.id}`;
      addedRouteId = id;
      routes.unshift({
        id,
        routeNumber: routes.length + 1,
        sourceUrl: t.sourceUrl,
        sourceLabel: formatTelemetryUrlLabel(t.sourceUrl, prev.seedOrigin),
        destinationUrl: t.destinationUrl,
        destinationLabel: formatTelemetryUrlLabel(t.destinationUrl, prev.seedOrigin),
        httpStatus: t.httpStatus ?? null,
        responseTimeMs: t.responseDurationMs ?? null,
        discoveryMethod: t.discoveryMethod ?? 'internal_html_link',
        crawlDepth: t.crawlDepth ?? 1,
        redirectDestination: t.redirectDestination ?? null,
        referrerUrl: t.referrerUrl ?? t.sourceUrl,
        anchorText: t.anchorText ?? null,
        isInternal: t.isInternal ?? dstNode.isInternal,
        timestamp: t.timestamp,
        attemptNumber: t.attemptNumber ?? 1,
        errorMessage: t.errorMessage ?? null,
        state: routeState,
      });
    }
  }

  let successfulCount = 0;
  let redirectedCount = 0;
  let failedCount = 0;
  for (const r of routes) {
    if (r.state === 'error') failedCount++;
    else if (r.state === 'redirect') redirectedCount++;
    else if (r.state === 'success' || r.state === 'active') successfulCount++;
  }

  return {
    next: {
      ...prev,
      status: ev.stage,
      nodes: Array.from(nodeMap.values()),
      routes,
      summary: {
        ...prev.summary,
        totalDiscovered: Math.max(prev.summary.totalDiscovered, ev.metrics?.discovered ?? nodeMap.size),
        crawledCount: Math.max(prev.summary.crawledCount, ev.metrics?.fetched ?? prev.summary.crawledCount),
        routeCount: routes.length,
        successfulCount,
        redirectedCount,
        failedCount,
      },
    },
    addedRouteId,
  };
}
