'use client';

import { useState } from 'react';
import { Columns2, Network, Radio, Route } from 'lucide-react';
import type { AuditTelemetryResponse, CrawlerTopologyRoute } from '@seo-auditor/shared';
import { useTheme } from '@/components/Providers';
import { EarthRadar } from '@/components/EarthRadar';
import { CrawlerNetwork } from '@/components/CrawlerNetwork';
import { RouteTelemetry } from '@/components/RouteTelemetry';

interface TelemetryCommandCenterProps {
  telemetry: AuditTelemetryResponse;
  isRunning: boolean;
  selectedRouteId: string | null;
  selectedNodeUrl: string | null;
  recentArrivalId: string | null;
  highlightedRouteIds?: Set<string>;
  onSelectRoute: (route: CrawlerTopologyRoute, focusUrl?: string) => void;
  onSelectNodeUrl: (url: string | null) => void;
}

type TelemetryViewMode = 'split' | 'radar' | 'network' | 'routes';

export function TelemetryCommandCenter({
  telemetry,
  isRunning,
  selectedRouteId,
  selectedNodeUrl,
  recentArrivalId,
  highlightedRouteIds,
  onSelectRoute,
  onSelectNodeUrl,
}: TelemetryCommandCenterProps) {
  const { palette } = useTheme();
  const [mode, setMode] = useState<TelemetryViewMode>('split');

  return (
    <section aria-label="Live Crawler Command Center" className="space-y-4">
      {/* Command Header Tabs (Panel 4 Reference) */}
      <div className="seonexa-card rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Telemetry viewports">
          {[
            { id: 'split', label: 'Split Command View', icon: Columns2 },
            { id: 'radar', label: 'Earth Radar', icon: Radio },
            { id: 'network', label: 'Crawler Network', icon: Network },
            { id: 'routes', label: `Route Telemetry (${telemetry.routes.length})`, icon: Route },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(tab.id as TelemetryViewMode)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition border"
                style={{
                  borderColor: active ? palette.cyan : 'transparent',
                  backgroundColor: active ? 'rgba(0, 217, 255, 0.14)' : 'transparent',
                  color: active ? palette.cyan : 'var(--text-secondary)',
                }}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="px-2 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          Global Routes: <strong style={{ color: palette.cyan }}>{telemetry.summary.routeCount}</strong> · Nodes:{' '}
          <strong style={{ color: 'var(--text-primary)' }}>{telemetry.nodes.length}</strong>
        </span>
      </div>

      {mode === 'split' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <EarthRadar
              telemetry={telemetry}
              isRunning={isRunning}
              selectedRouteId={selectedRouteId}
              onSelectRoute={(r) => onSelectRoute(r)}
              highlightedRouteIds={highlightedRouteIds}
              compactView
            />
            <CrawlerNetwork
              telemetry={telemetry}
              selectedNodeUrl={selectedNodeUrl}
              onSelectNodeUrl={onSelectNodeUrl}
              onSelectRoute={onSelectRoute}
              isRunning={isRunning}
              compactView
            />
          </div>
          <RouteTelemetry
            telemetry={telemetry}
            selectedRouteId={selectedRouteId}
            onSelectRoute={(r) => onSelectRoute(r)}
            recentArrivalId={recentArrivalId}
          />
        </div>
      )}

      {mode === 'radar' && (
        <EarthRadar
          telemetry={telemetry}
          isRunning={isRunning}
          selectedRouteId={selectedRouteId}
          onSelectRoute={(r) => onSelectRoute(r)}
          highlightedRouteIds={highlightedRouteIds}
        />
      )}

      {mode === 'network' && (
        <CrawlerNetwork
          telemetry={telemetry}
          selectedNodeUrl={selectedNodeUrl}
          onSelectNodeUrl={onSelectNodeUrl}
          onSelectRoute={onSelectRoute}
          isRunning={isRunning}
        />
      )}

      {mode === 'routes' && (
        <RouteTelemetry
          telemetry={telemetry}
          selectedRouteId={selectedRouteId}
          onSelectRoute={(r) => onSelectRoute(r)}
          recentArrivalId={recentArrivalId}
        />
      )}
    </section>
  );
}
