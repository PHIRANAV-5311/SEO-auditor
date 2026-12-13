'use client';

import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Radio,
  Search,
} from 'lucide-react';
import type { AuditTelemetryResponse, CrawlerTopologyRoute } from '@seo-auditor/shared';
import { useTheme } from '@/components/Providers';

interface RouteTelemetryProps {
  telemetry: AuditTelemetryResponse;
  selectedRouteId: string | null;
  onSelectRoute: (route: CrawlerTopologyRoute) => void;
  recentArrivalId?: string | null;
}

export function RouteTelemetry({
  telemetry,
  selectedRouteId,
  onSelectRoute,
  recentArrivalId,
}: RouteTelemetryProps) {
  const { palette } = useTheme();
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'redirect' | 'error'>('all');
  const [search, setSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(40);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return telemetry.routes.filter((r) => {
      if (statusFilter !== 'all' && r.state !== statusFilter) return false;
      if (
        q &&
        !r.sourceUrl.toLowerCase().includes(q) &&
        !r.destinationUrl.toLowerCase().includes(q) &&
        !(r.anchorText ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [telemetry.routes, statusFilter, search]);

  const selectedRoute =
    telemetry.routes.find((r) => r.id === selectedRouteId) ??
    filtered[0] ??
    null;

  const badgeStyle = (route: CrawlerTopologyRoute, selected: boolean) => {
    if (selected) {
      return { color: palette.violet, icon: Radio, text: route.httpStatus ? `${route.httpStatus} SELECTED` : 'SELECTED' };
    }
    if (route.state === 'error') {
      return { color: palette.red, icon: AlertOctagon, text: route.httpStatus ? `${route.httpStatus} ERROR` : 'FAILED' };
    }
    if (route.state === 'redirect') {
      return { color: palette.gold, icon: ArrowRightLeft, text: `${route.httpStatus ?? 301} REDIRECT` };
    }
    if (route.state === 'active') {
      return { color: palette.cyan, icon: Radio, text: `${route.httpStatus ?? 200} LIVE` };
    }
    return {
      color: route.state === 'success' ? palette.green : palette.textSecondary,
      icon: route.state === 'success' ? CheckCircle2 : Clock,
      text: route.httpStatus ? `${route.httpStatus} OK` : 'DISCOVERED',
    };
  };

  return (
    <section aria-label="Detailed Crawler Route Telemetry" className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Detailed Crawler Route Telemetry ({filtered.length} routes)
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Connected to live SSE crawler transmissions and persisted crawl links. Select any route to inspect headers, referrer, anchor text, and depth.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: palette.textSecondary }} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter routes or anchor..."
              aria-label="Filter telemetry routes"
              className="rounded-lg border pl-8 pr-2.5 py-1.5 text-xs w-full sm:w-48"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-secondary)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <select
            aria-label="Filter telemetry by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border px-2.5 py-1.5 text-xs"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-secondary)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">All Routes ({telemetry.routes.length})</option>
            <option value="success">Successful 2xx ({telemetry.summary.successfulCount})</option>
            <option value="redirect">Redirects ({telemetry.summary.redirectedCount})</option>
            <option value="error">Errors ({telemetry.summary.failedCount})</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        {/* Structured Route List */}
        <div className="lg:col-span-3 space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="glass-subcard rounded-xl p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
              No crawler route telemetry recorded for this filter.
            </div>
          ) : (
            filtered.slice(0, visibleLimit).map((route) => {
              const isSelected = selectedRoute?.id === route.id;
              const isFresh = route.id === recentArrivalId;
              const meta = badgeStyle(route, isSelected);
              const StatusIcon = meta.icon;

              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => onSelectRoute(route)}
                  aria-current={isSelected ? 'true' : undefined}
                  className="w-full rounded-xl border p-3 text-left transition"
                  style={{
                    borderColor: isSelected
                      ? palette.violet
                      : isFresh
                        ? palette.cyan
                        : 'var(--border-subtle)',
                    backgroundColor: isSelected
                      ? 'rgba(167, 122, 255, 0.12)'
                      : 'var(--bg-surface-secondary)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px]" style={{ color: palette.textSecondary }}>
                        Route {String(route.routeNumber).padStart(2, '0')}
                      </span>
                      <span className="font-mono text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {route.sourceLabel}
                      </span>
                      <ArrowRight className="h-3 w-3 shrink-0" style={{ color: palette.cyan }} aria-hidden="true" />
                      <span className="font-mono text-xs font-medium truncate" style={{ color: palette.cyan }}>
                        {route.destinationLabel}
                      </span>
                    </div>

                    <span
                      className="inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-semibold shrink-0"
                      style={{
                        borderColor: meta.color,
                        color: meta.color,
                      }}
                    >
                      <StatusIcon className="h-3 w-3" aria-hidden="true" />
                      {meta.text}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>Response: {route.responseTimeMs !== null ? `${route.responseTimeMs} ms` : 'N/A'}</span>
                    <span>Method: {route.discoveryMethod}</span>
                    <span>Depth: {route.crawlDepth}</span>
                    {!route.isInternal && (
                      <span className="inline-flex items-center gap-0.5" style={{ color: palette.violet }}>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" /> External
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}

          {filtered.length > visibleLimit && (
            <button
              type="button"
              onClick={() => setVisibleLimit((v) => v + 50)}
              className="w-full rounded-xl border py-2 text-xs font-medium"
              style={{ borderColor: 'var(--border-subtle)', color: palette.cyan }}
            >
              Load More Routes ({filtered.length - visibleLimit} remaining)
            </button>
          )}
        </div>

        {/* RouteDetailPanel */}
        <RouteDetailPanel route={selectedRoute} />
      </div>
    </section>
  );
}

export function RouteDetailPanel({ route }: { route: CrawlerTopologyRoute | null }) {
  const { palette } = useTheme();

  return (
    <div className="lg:col-span-2 glass-subcard rounded-xl p-4 text-xs flex flex-col justify-between space-y-3">
      <div>
        <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
          <span className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Route Telemetry Detail
          </span>
          {route && (
            <span className="font-mono text-[11px]" style={{ color: palette.violet }}>
              #{String(route.routeNumber).padStart(2, '0')}
            </span>
          )}
        </div>

        {!route ? (
          <div className="py-10 text-center" style={{ color: 'var(--text-secondary)' }}>
            Select a crawler route to inspect full source, destination, HTTP timing, and anchor metadata.
          </div>
        ) : (
          <dl className="mt-3 space-y-2.5">
            <div>
              <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Source URL</dt>
              <dd className="font-mono text-[11px] break-all mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {route.sourceUrl}
              </dd>
            </div>
            <div>
              <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Destination URL</dt>
              <dd className="font-mono text-[11px] break-all mt-0.5" style={{ color: palette.cyan }}>
                {route.destinationUrl}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <dt className="text-[11px]" style={{ color: palette.textSecondary }}>HTTP Status Code</dt>
                <dd className="font-mono font-semibold mt-0.5" style={{ color: route.state === 'error' ? palette.red : route.state === 'redirect' ? palette.gold : palette.green }}>
                  {route.httpStatus ?? 'Not Yet Fetched'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Response Time</dt>
                <dd className="font-mono font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                  {route.responseTimeMs !== null ? `${route.responseTimeMs} ms` : 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Discovery Method</dt>
                <dd className="mt-0.5" style={{ color: 'var(--text-primary)' }}>{route.discoveryMethod}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Crawl Depth</dt>
                <dd className="font-mono mt-0.5" style={{ color: 'var(--text-primary)' }}>{route.crawlDepth}</dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Classification</dt>
                <dd className="mt-0.5" style={{ color: route.isInternal ? palette.cyan : palette.violet }}>
                  {route.isInternal ? 'Internal Destination' : 'External Destination'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Attempt</dt>
                <dd className="font-mono mt-0.5" style={{ color: 'var(--text-primary)' }}>#{route.attemptNumber}</dd>
              </div>
            </div>

            {route.redirectDestination && (
              <div>
                <dt className="text-[11px]" style={{ color: palette.gold }}>Redirect Destination</dt>
                <dd className="font-mono text-[11px] break-all mt-0.5" style={{ color: palette.gold }}>
                  {route.redirectDestination}
                </dd>
              </div>
            )}

            <div>
              <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Referrer URL</dt>
              <dd className="font-mono text-[11px] break-all mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {route.referrerUrl ?? route.sourceUrl}
              </dd>
            </div>

            <div>
              <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Anchor Text</dt>
              <dd className="mt-0.5 italic" style={{ color: 'var(--text-primary)' }}>
                {route.anchorText ? `"${route.anchorText}"` : 'No anchor text (direct/sitemap URL)'}
              </dd>
            </div>

            <div>
              <dt className="text-[11px]" style={{ color: palette.textSecondary }}>Timestamp</dt>
              <dd className="font-mono text-[11px] mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {new Date(route.timestamp).toLocaleString()}
              </dd>
            </div>

            {route.errorMessage && (
              <div className="rounded-lg border p-2.5" style={{ borderColor: palette.red, color: palette.red }}>
                <div className="font-semibold">Error Information</div>
                <div className="mt-0.5 break-all">{route.errorMessage}</div>
              </div>
            )}
          </dl>
        )}
      </div>
    </div>
  );
}
