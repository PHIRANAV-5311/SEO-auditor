'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, ExternalLink, Route, Search } from 'lucide-react';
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
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | '2xx' | '3xx' | 'error' | 'external'>('all');

  const filteredRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return telemetry.routes.filter((r) => {
      if (statusFilter === '2xx' && (r.httpStatus === null || r.httpStatus < 200 || r.httpStatus >= 300)) return false;
      if (statusFilter === '3xx' && r.state !== 'redirect' && (r.httpStatus === null || r.httpStatus < 300 || r.httpStatus >= 400)) return false;
      if (statusFilter === 'error' && r.state !== 'error') return false;
      if (statusFilter === 'external' && r.isInternal) return false;
      if (q) {
        const hay = `${r.sourceUrl} ${r.destinationUrl} ${r.anchorText ?? ''} ${r.discoveryMethod}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [telemetry.routes, search, statusFilter]);

  const selectedRoute = useMemo(() => {
    return telemetry.routes.find((r) => r.id === selectedRouteId) ?? filteredRoutes[0] ?? null;
  }, [telemetry.routes, selectedRouteId, filteredRoutes]);

  const stateColor = (r: CrawlerTopologyRoute) => {
    if (r.id === selectedRouteId) return palette.violet;
    if (r.state === 'error') return palette.red;
    if (r.state === 'redirect') return palette.orange;
    if (r.state === 'active') return palette.cyan;
    return palette.green;
  };

  return (
    <section aria-label="Route Telemetry Inspector" className="seonexa-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4" style={{ color: palette.cyan }} aria-hidden="true" />
            <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Live Crawler Route Telemetry
            </h3>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Select any route to highlight it simultaneously on the Earth Radar and CERBOVANT ROOT Network.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter routes or anchor..."
              aria-label="Filter crawler routes"
              className="rounded-lg border pl-8 pr-2.5 py-1.5 text-xs w-48"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            />
          </div>

          {(['all', '2xx', '3xx', 'error', 'external'] as const).map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className="rounded-lg border px-2.5 py-1.5 text-[11px] font-mono uppercase transition"
                style={{
                  borderColor: active ? palette.cyan : 'var(--border-subtle)',
                  color: active ? palette.cyan : 'var(--text-secondary)',
                  backgroundColor: active ? 'rgba(0,217,255,0.12)' : 'var(--bg-elevated)',
                }}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 max-h-[320px] overflow-y-auto space-y-1.5 pr-1">
          {filteredRoutes.length === 0 ? (
            <div className="seonexa-subcard rounded-xl p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
              No matching routes recorded for the active filter.
            </div>
          ) : (
            filteredRoutes.slice(0, 120).map((route) => {
              const col = stateColor(route);
              const isSelected = route.id === selectedRoute?.id;
              const isRecent = route.id === recentArrivalId;
              return (
                <button
                  key={route.id}
                  type="button"
                  onClick={() => onSelectRoute(route)}
                  className="w-full text-left rounded-xl border px-3.5 py-2.5 transition flex flex-wrap items-center justify-between gap-2"
                  style={{
                    borderColor: isSelected ? palette.violet : isRecent ? palette.cyan : 'var(--border-subtle)',
                    backgroundColor: isSelected ? 'rgba(134,87,255,0.12)' : 'var(--bg-elevated)',
                  }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 font-mono text-[11px]">
                      <span className="font-semibold shrink-0" style={{ color: col }}>
                        R{String(route.routeNumber).padStart(2, '0')}
                      </span>
                      <span className="truncate" style={{ color: 'var(--text-primary)' }}>{route.sourceLabel}</span>
                      <ArrowRight className="h-3 w-3 shrink-0" style={{ color: col }} />
                      <span className="truncate" style={{ color: palette.cyan }}>{route.destinationLabel}</span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      <span>{route.discoveryMethod}</span>
                      <span>· Depth {route.crawlDepth}</span>
                      <span>· {route.isInternal ? 'Internal' : 'External'}</span>
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] shrink-0">
                    <div className="font-semibold" style={{ color: col }}>
                      {route.httpStatus ?? (route.state === 'error' ? 'ERROR' : 'PENDING')}
                    </div>
                    <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      {route.responseTimeMs !== null ? `${route.responseTimeMs} ms` : '—'}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-5 seonexa-subcard rounded-xl p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <span className="font-display text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Selected Route Details
            </span>
            {selectedRoute && (
              <span className="font-mono text-[11px] font-semibold" style={{ color: stateColor(selectedRoute) }}>
                Route {String(selectedRoute.routeNumber).padStart(2, '0')}
              </span>
            )}
          </div>

          {selectedRoute ? (
            <dl className="space-y-2 text-[11px]">
              <div>
                <dt style={{ color: 'var(--text-secondary)' }}>Source URL</dt>
                <dd className="font-mono break-all mt-0.5" style={{ color: 'var(--text-primary)' }}>{selectedRoute.sourceUrl}</dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-secondary)' }}>Destination URL</dt>
                <dd className="font-mono break-all mt-0.5 inline-flex items-center gap-1" style={{ color: palette.cyan }}>
                  {selectedRoute.destinationUrl}
                  <a href={selectedRoute.destinationUrl} target="_blank" rel="noreferrer noopener" aria-label="Open destination URL">
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div><dt style={{ color: 'var(--text-secondary)' }}>HTTP Status</dt><dd className="font-mono font-semibold" style={{ color: stateColor(selectedRoute) }}>{selectedRoute.httpStatus ?? 'Unverified'}</dd></div>
                <div><dt style={{ color: 'var(--text-secondary)' }}>Response Time</dt><dd className="font-mono" style={{ color: 'var(--text-primary)' }}>{selectedRoute.responseTimeMs !== null ? `${selectedRoute.responseTimeMs} ms` : 'N/A'}</dd></div>
                <div><dt style={{ color: 'var(--text-secondary)' }}>Discovery</dt><dd style={{ color: 'var(--text-primary)' }}>{selectedRoute.discoveryMethod}</dd></div>
                <div><dt style={{ color: 'var(--text-secondary)' }}>Depth / Attempt</dt><dd style={{ color: 'var(--text-primary)' }}>D{selectedRoute.crawlDepth} · #{selectedRoute.attemptNumber}</dd></div>
              </div>
              {selectedRoute.anchorText && (
                <div><dt style={{ color: 'var(--text-secondary)' }}>Anchor Text</dt><dd style={{ color: 'var(--text-primary)' }}>&ldquo;{selectedRoute.anchorText}&rdquo;</dd></div>
              )}
              {selectedRoute.referrerUrl && (
                <div><dt style={{ color: 'var(--text-secondary)' }}>Referrer URL</dt><dd className="font-mono break-all" style={{ color: 'var(--text-secondary)' }}>{selectedRoute.referrerUrl}</dd></div>
              )}
              {selectedRoute.redirectDestination && (
                <div><dt style={{ color: palette.orange }}>Redirect Destination</dt><dd className="font-mono break-all" style={{ color: palette.orange }}>{selectedRoute.redirectDestination}</dd></div>
              )}
              {selectedRoute.errorMessage && (
                <div className="rounded-lg border p-2" style={{ borderColor: palette.red, color: palette.red }}>
                  Error: {selectedRoute.errorMessage}
                </div>
              )}
            </dl>
          ) : (
            <div className="py-10 text-center" style={{ color: 'var(--text-secondary)' }}>
              Awaiting route telemetry events.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
