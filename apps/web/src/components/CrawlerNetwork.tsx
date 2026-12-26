'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Focus,
  Network,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AuditTelemetryResponse,
  CrawlerTopologyNode,
  CrawlerTopologyRoute,
  TelemetryNodePageType,
} from '@seo-auditor/shared';
import { useTheme } from '@/components/Providers';

interface CrawlerNetworkProps {
  telemetry: AuditTelemetryResponse;
  selectedNodeUrl: string | null;
  onSelectNodeUrl: (url: string | null) => void;
  onSelectRoute: (route: CrawlerTopologyRoute, focusUrl?: string) => void;
  isRunning?: boolean;
  compactView?: boolean;
}

const MAX_RENDERED_NODES = 110;
const CANVAS_W = 920;
const CANVAS_H = 520;
const CX = CANVAS_W / 2;
const CY = 250;

function hashFraction(str: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export function CrawlerNetwork({
  telemetry,
  selectedNodeUrl,
  onSelectNodeUrl,
  onSelectRoute,
  isRunning = false,
  compactView = false,
}: CrawlerNetworkProps) {
  const { palette, theme, prefersReducedMotion } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [branchFocusOnly, setBranchFocusOnly] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panDrag, setPanDrag] = useState<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  const nodeColor = (n: CrawlerTopologyNode, isSelected: boolean): string => {
    if (isSelected) return palette.violet;
    switch (n.pageType) {
      case 'homepage':
        return palette.orange;
      case 'failed':
        return palette.red;
      case 'redirect':
        return palette.orange;
      case 'external':
        return palette.violet;
      case 'unprocessed':
        return palette.textSecondary;
      default:
        return n.statusCode === 200 ? palette.cyan : palette.blue;
    }
  };

  const pageTypeLabel = (t: TelemetryNodePageType): string => {
    switch (t) {
      case 'homepage':
        return 'CERBOVANT ROOT';
      case 'blog':
        return 'Blog / Article';
      case 'category':
        return 'Category / Hub';
      case 'product_service':
        return 'Product / Service';
      case 'redirect':
        return 'Redirect';
      case 'failed':
        return 'Failed URL';
      case 'external':
        return 'External';
      case 'unprocessed':
        return 'Discovered';
      default:
        return 'Internal Page';
    }
  };

  const selectedNode = useMemo(() => {
    return (
      telemetry.nodes.find((n) => n.url === selectedNodeUrl) ??
      telemetry.nodes.find((n) => n.pageType === 'homepage') ??
      telemetry.nodes[0] ??
      null
    );
  }, [telemetry.nodes, selectedNodeUrl]);

  const incomingRoutes = useMemo(() => {
    if (!selectedNode) return [];
    return telemetry.routes.filter((r) => r.destinationUrl === selectedNode.url);
  }, [telemetry.routes, selectedNode]);

  const outgoingRoutes = useMemo(() => {
    if (!selectedNode) return [];
    return telemetry.routes.filter((r) => r.sourceUrl === selectedNode.url);
  }, [telemetry.routes, selectedNode]);

  const connectedUrlSet = useMemo(() => {
    const set = new Set<string>();
    if (!selectedNode) return set;
    set.add(selectedNode.url);
    incomingRoutes.forEach((r) => set.add(r.sourceUrl));
    outgoingRoutes.forEach((r) => set.add(r.destinationUrl));
    return set;
  }, [selectedNode, incomingRoutes, outgoingRoutes]);

  const layout = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let pool = telemetry.nodes.filter((n) => {
      if (q && !n.url.toLowerCase().includes(q) && !n.label.toLowerCase().includes(q)) return false;
      if (typeFilter === 'failed' && n.pageType !== 'failed') return false;
      if (typeFilter === 'redirect' && n.pageType !== 'redirect') return false;
      if (typeFilter === 'external' && n.pageType !== 'external') return false;
      if (typeFilter === '200' && n.statusCode !== 200) return false;
      if (branchFocusOnly && connectedUrlSet.size > 0 && !connectedUrlSet.has(n.url)) return false;
      return true;
    });

    const clustered = pool.length > MAX_RENDERED_NODES;
    if (clustered) {
      pool = [...pool]
        .sort((a, b) => a.crawlDepth - b.crawlDepth || b.inboundCount - a.inboundCount)
        .slice(0, MAX_RENDERED_NODES);
    }

    const posMap = new Map<string, { x: number; y: number; node: CrawlerTopologyNode }>();
    const nonHome: CrawlerTopologyNode[] = [];
    for (const node of pool) {
      if (node.pageType === 'homepage' || node.crawlDepth === 0) {
        posMap.set(node.url, { x: CX, y: CY + 12, node });
      } else {
        nonHome.push(node);
      }
    }

    // Golden-angle multi-shell starburst distribution outside CERBOVANT ROOT carapace
    const goldenAngle = 2.399963229728653;
    nonHome.forEach((node, idx) => {
      const nCount = Math.max(1, nonHome.length);
      const frac = idx / nCount;
      const depthBoost = Math.min(3, Math.max(0, node.crawlDepth - 1)) * 0.16;
      const shell = Math.max(0.24, Math.min(1, Math.sqrt(frac) * 0.78 + depthBoost + (hashFraction(node.url, 1) - 0.5) * 0.08));
      const angle = idx * goldenAngle + (hashFraction(node.url, 2) - 0.5) * 0.25;
      const rx = 148 + shell * 255;
      const ry = 82 + shell * 140;

      let x = CX + Math.cos(angle) * rx;
      let y = CY + Math.sin(angle) * ry;

      if (Math.abs(x - CX) < 96 && Math.abs(y - (CY - 6)) < 78) {
        const pushAngle = Math.atan2(y - (CY - 6) || 0.2, x - CX || 0.2);
        x = CX + Math.cos(pushAngle) * 118;
        y = CY - 6 + Math.sin(pushAngle) * 92;
      }

      x = Math.max(150, Math.min(CANVAS_W - 150, x));
      y = Math.max(48, Math.min(CANVAS_H - 46, y));
      posMap.set(node.url, { x, y, node });
    });

    const positionedNodes = Array.from(posMap.values());

    // Pick floating holographic callouts cleanly aligned on flanks
    const calloutCandidates = [...positionedNodes]
      .filter((p) => p.node.pageType !== 'homepage')
      .sort((a, b) => {
        const aSel = a.node.url === selectedNode?.url ? 1000 : 0;
        const bSel = b.node.url === selectedNode?.url ? 1000 : 0;
        const aPrio = a.node.pageType === 'failed' ? 50 : a.node.pageType === 'redirect' ? 30 : 10;
        const bPrio = b.node.pageType === 'failed' ? 50 : b.node.pageType === 'redirect' ? 30 : 10;
        return bSel + bPrio + b.node.inboundCount - (aSel + aPrio + a.node.inboundCount);
      });

    const leftSlots = compactView
      ? [{ x: 24, y: 74 }, { x: 18, y: 215 }, { x: 34, y: 365 }]
      : [{ x: 18, y: 54 }, { x: 14, y: 162 }, { x: 18, y: 274 }, { x: 26, y: 392 }];
    const rightSlots = compactView
      ? [{ x: CANVAS_W - 192, y: 74 }, { x: CANVAS_W - 186, y: 215 }, { x: CANVAS_W - 202, y: 365 }]
      : [{ x: CANVAS_W - 186, y: 54 }, { x: CANVAS_W - 182, y: 162 }, { x: CANVAS_W - 186, y: 274 }, { x: CANVAS_W - 194, y: 392 }];

    const callouts: Array<{ nodePos: { x: number; y: number; node: CrawlerTopologyNode }; cardX: number; cardY: number; side: 'left' | 'right' }> = [];
    const usedUrls = new Set<string>();
    const leftPool = calloutCandidates.filter((p) => p.x < CX).sort((a, b) => a.y - b.y);
    const rightPool = calloutCandidates.filter((p) => p.x >= CX).sort((a, b) => a.y - b.y);

    leftSlots.forEach((slot, i) => {
      const pick = leftPool[Math.floor((i * leftPool.length) / leftSlots.length)];
      if (pick && !usedUrls.has(pick.node.url)) {
        usedUrls.add(pick.node.url);
        callouts.push({ nodePos: pick, cardX: slot.x, cardY: slot.y, side: 'left' });
      }
    });
    rightSlots.forEach((slot, i) => {
      const pick = rightPool[Math.floor((i * rightPool.length) / rightSlots.length)];
      if (pick && !usedUrls.has(pick.node.url)) {
        usedUrls.add(pick.node.url);
        callouts.push({ nodePos: pick, cardX: slot.x, cardY: slot.y, side: 'right' });
      }
    });

    const visibleRoutes = telemetry.routes.filter((r) => posMap.has(r.sourceUrl) && posMap.has(r.destinationUrl));

    return { posMap, nodes: positionedNodes, edges: visibleRoutes.slice(0, 320), callouts, clustered };
  }, [telemetry.nodes, telemetry.routes, searchQuery, typeFilter, branchFocusOnly, connectedUrlSet, selectedNode?.url, compactView]);

  const darkMode = theme === 'dark';
  const spiderShellFill = darkMode ? '#122949' : '#334E73';
  const spiderShellStroke = darkMode ? '#168BFF' : '#1E3A63';
  const spiderJointFill = darkMode ? '#071326' : '#1E3352';

  return (
    <section aria-label="CERBOVANT ROOT Crawler Network" className="seonexa-card rounded-2xl p-4 sm:p-5 space-y-3">
      {!compactView && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4" style={{ color: palette.blue }} aria-hidden="true" />
              <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Crawler Network — CERBOVANT ROOT
              </h3>
              {layout.clustered && (
                <span className="rounded-full border px-2 py-0.5 text-[10px] font-mono" style={{ borderColor: palette.orange, color: palette.orange }}>
                  Top {MAX_RENDERED_NODES} nodes
                </span>
              )}
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Eight-legged cybernetic spider anchored on your root domain. Click any URL node or beacon to inspect incoming and outgoing routes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search node URL..."
                aria-label="Search URLs in crawler network"
                className="rounded-lg border pl-8 pr-2.5 py-1.5 text-xs w-full sm:w-44"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
              />
            </div>
            <select
              aria-label="Filter crawler nodes"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-lg border px-2.5 py-1.5 text-xs"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              <option value="all">All Nodes ({telemetry.nodes.length})</option>
              <option value="200">HTTP 200 OK</option>
              <option value="redirect">Redirects</option>
              <option value="failed">Failed URLs</option>
              <option value="external">External Links</option>
            </select>
            <button
              type="button"
              onClick={() => setBranchFocusOnly((b) => !b)}
              aria-pressed={branchFocusOnly}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
              style={{
                borderColor: branchFocusOnly ? palette.violet : 'var(--border-subtle)',
                color: branchFocusOnly ? palette.violet : 'var(--text-secondary)',
                backgroundColor: branchFocusOnly ? 'rgba(134,87,255,0.14)' : 'var(--bg-elevated)',
              }}
            >
              <Focus className="h-3.5 w-3.5" /> Branch Focus
            </button>
          </div>
        </div>
      )}

      <div className={compactView ? 'space-y-2.5' : 'grid grid-cols-1 gap-4 lg:grid-cols-3'}>
        {/* Interactive Cyber-Circuit SVG Viewport */}
        <div
          className={`relative ${compactView ? '' : 'lg:col-span-2'} rounded-xl border overflow-hidden`}
          style={{
            borderColor: 'var(--border-subtle)',
            background: darkMode
              ? 'radial-gradient(ellipse at 50% 42%, #0E2747 0%, #071326 56%, #050A15 100%)'
              : 'radial-gradient(ellipse at 50% 42%, #FFFFFF 0%, #EAF1FA 58%, #DAE7F6 100%)',
          }}
        >
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
            {compactView && (
              <select
                aria-label="Filter crawler nodes"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border px-2.5 py-1 text-xs backdrop-blur-md"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-primary)' }}
              >
                <option value="all">All Nodes ({telemetry.nodes.length})</option>
                <option value="200">HTTP 200 OK</option>
                <option value="redirect">Redirects</option>
                <option value="failed">Failed URLs</option>
                <option value="external">External Links</option>
              </select>
            )}
            <button type="button" onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.2).toFixed(2)))} aria-label="Zoom in graph" className="rounded-lg border p-1.5 backdrop-blur-md" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-primary)' }}>
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.2).toFixed(2)))} aria-label="Zoom out graph" className="rounded-lg border p-1.5 backdrop-blur-md" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-primary)' }}>
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setSearchQuery(''); setTypeFilter('all'); setBranchFocusOnly(false); }} aria-label="Reset topology" className="rounded-lg border p-1.5 backdrop-blur-md" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-secondary)' }}>
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className={`${compactView ? 'h-[410px]' : 'h-[430px]'} w-full cursor-grab active:cursor-grabbing select-none`}
            onPointerDown={(e) => setPanDrag({ active: true, x: e.clientX - pan.x, y: e.clientY - pan.y })}
            onPointerMove={(e) => { if (panDrag.active) setPan({ x: e.clientX - panDrag.x, y: e.clientY - panDrag.y }); }}
            onPointerUp={() => setPanDrag((d) => ({ ...d, active: false }))}
            onPointerLeave={() => setPanDrag((d) => ({ ...d, active: false }))}
            role="img"
            aria-label="CERBOVANT ROOT robotic spider topology graph"
          >
            <defs>
              <radialGradient id="snxSpiderGlow" cx="50%" cy="46%" r="48%">
                <stop offset="0%" stopColor={palette.cyan} stopOpacity={darkMode ? 0.35 : 0.22} />
                <stop offset="50%" stopColor={palette.blue} stopOpacity={darkMode ? 0.14 : 0.08} />
                <stop offset="100%" stopColor={palette.cyan} stopOpacity={0} />
              </radialGradient>
              <linearGradient id="snxSpiderBeam" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={palette.cyan} stopOpacity="0" />
                <stop offset="50%" stopColor={palette.blue} stopOpacity={darkMode ? 0.16 : 0.08} />
                <stop offset="100%" stopColor={palette.cyan} stopOpacity={darkMode ? 0.34 : 0.16} />
              </linearGradient>
              <linearGradient id="snxCardFill" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={darkMode ? '#0D203B' : '#FFFFFF'} stopOpacity={0.96} />
                <stop offset="100%" stopColor={darkMode ? '#071326' : '#EEF5FD'} stopOpacity={0.96} />
              </linearGradient>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) translate(${CX}, ${CY}) scale(${zoom}) translate(${-CX}, ${-CY})`}>
              {/* Volumetric Spotlight Cone & Cyber-Circuit Floor Grid */}
              <polygon points={`${CX - 90},0 ${CX + 90},0 ${CX + 185},${CY + 65} ${CX - 185},${CY + 65}`} fill="url(#snxSpiderBeam)" />
              <circle cx={CX} cy={CY - 12} r={260} fill="url(#snxSpiderGlow)" />

              <g opacity={darkMode ? 0.35 : 0.42} stroke={palette.blue} strokeWidth={0.85}>
                {[-560, -400, -260, -140, -50, 50, 140, 260, 400, 560].map((offset) => (
                  <line key={`sp-${offset}`} x1={CX + offset * 0.18} y1={196} x2={CX + offset * 1.35} y2={CANVAS_H + 10} strokeOpacity={0.5} />
                ))}
                {[205, 224, 248, 278, 315, 360, 414, 476].map((yPos, i) => (
                  <line key={`fl-${yPos}`} x1={20} y1={yPos} x2={CANVAS_W - 20} y2={yPos} strokeOpacity={0.22 + i * 0.05} />
                ))}
                {[120, 200, 290].map((rx, idx) => (
                  <ellipse key={`rg-${rx}`} cx={CX} cy={CY + 14} rx={rx} ry={rx * 0.46} fill="none" stroke={palette.cyan} strokeOpacity={0.24 - idx * 0.05} strokeDasharray="6 6" />
                ))}
              </g>

              {/* Glowing Root Pad under Spider */}
              <ellipse cx={CX} cy={CY + 44} rx={130} ry={34} fill={darkMode ? 'rgba(0,217,255,0.1)' : 'rgba(29,99,216,0.08)'} stroke={palette.cyan} strokeOpacity={0.6} strokeWidth={1.6} />

              {/* Real Link Edges + Animated Packet Dots */}
              {layout.edges.map((edge, edgeIdx) => {
                const a = layout.posMap.get(edge.sourceUrl);
                const b = layout.posMap.get(edge.destinationUrl);
                if (!a || !b) return null;
                const isConnected = selectedNode && (edge.sourceUrl === selectedNode.url || edge.destinationUrl === selectedNode.url);
                const edgeColor =
                  edge.state === 'error'
                    ? palette.red
                    : edge.state === 'redirect'
                      ? palette.orange
                      : !edge.isInternal
                        ? palette.violet
                        : isConnected
                          ? palette.cyan
                          : palette.blue;

                return (
                  <g key={edge.id}>
                    <line
                      x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      stroke={edgeColor}
                      strokeWidth={isConnected ? 2 : 0.95}
                      strokeOpacity={isConnected ? 0.95 : selectedNode ? 0.28 : 0.52}
                      className="cursor-pointer"
                      onClick={(e) => { e.stopPropagation(); onSelectRoute(edge); }}
                    />
                    {!prefersReducedMotion && isRunning && edgeIdx % 5 === 0 && (
                      <circle r={2.4} fill={palette.cyan}>
                        <animateMotion dur="2.2s" repeatCount="indefinite" path={`M ${a.x} ${a.y} L ${b.x} ${b.y}`} />
                      </circle>
                    )}
                  </g>
                );
              })}

              {/* Starburst URL Nodes */}
              {layout.nodes.map(({ x, y, node }) => {
                const isSelected = selectedNode?.url === node.url;
                const isNeighbor = connectedUrlSet.has(node.url);
                const fill = nodeColor(node, isSelected);
                const r = node.pageType === 'homepage' ? 11 : isSelected ? 8 : Math.min(6.5, 3.8 + node.inboundCount * 0.3);
                return (
                  <g
                    key={node.url}
                    transform={`translate(${x}, ${y})`}
                    className="cursor-pointer"
                    opacity={!selectedNode || isNeighbor ? 1 : 0.45}
                    onClick={(e) => { e.stopPropagation(); onSelectNodeUrl(node.url); }}
                  >
                    <line x1={-r * 1.9} y1={0} x2={r * 1.9} y2={0} stroke={fill} strokeWidth={0.9} strokeOpacity={0.75} />
                    <line x1={0} y1={-r * 1.9} x2={0} y2={r * 1.9} stroke={fill} strokeWidth={0.9} strokeOpacity={0.75} />
                    {isSelected && <circle r={r + 5} fill="none" stroke={palette.orange} strokeWidth={1.6} />}
                    <circle r={r} fill={fill} stroke={darkMode ? '#F4F8FF' : '#FFFFFF'} strokeWidth={1.1} />
                  </g>
                );
              })}

              {/* Signature 8-Legged Robotic Spider: CERBOVANT ROOT */}
              <g
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  const home = layout.nodes.find((n) => n.node.pageType === 'homepage')?.node;
                  if (home) onSelectNodeUrl(home.url);
                }}
              >
                {[
                  [CX - 118, CY + 54], [CX - 94, CY + 78], [CX - 122, CY + 12], [CX - 86, CY - 24],
                  [CX + 118, CY + 54], [CX + 94, CY + 78], [CX + 122, CY + 12], [CX + 86, CY - 24],
                ].map(([px, py], i) => (
                  <g key={`pad-${i}`} transform={`translate(${px}, ${py})`}>
                    <polygon points="-11,0 -5,-6 5,-6 11,0 5,6 -5,6" fill="rgba(0,217,255,0.16)" stroke={palette.cyan} strokeWidth={1.1} />
                    <circle r={2.2} fill={palette.cyan} />
                  </g>
                ))}

                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {[
                    `M ${CX - 20} ${CY - 12} L ${CX - 66} ${CY - 58} L ${CX - 86} ${CY - 24}`,
                    `M ${CX - 22} ${CY - 4} L ${CX - 88} ${CY - 42} L ${CX - 122} ${CY + 12}`,
                    `M ${CX - 22} ${CY + 4} L ${CX - 92} ${CY - 6} L ${CX - 118} ${CY + 54}`,
                    `M ${CX - 18} ${CY + 12} L ${CX - 76} ${CY + 18} L ${CX - 94} ${CY + 78}`,
                    `M ${CX + 20} ${CY - 12} L ${CX + 66} ${CY - 58} L ${CX + 86} ${CY - 24}`,
                    `M ${CX + 22} ${CY - 4} L ${CX + 88} ${CY - 42} L ${CX + 122} ${CY + 12}`,
                    `M ${CX + 22} ${CY + 4} L ${CX + 92} ${CY - 6} L ${CX + 118} ${CY + 54}`,
                    `M ${CX + 18} ${CY + 12} L ${CX + 76} ${CY + 18} L ${CX + 94} ${CY + 78}`,
                  ].map((d, idx) => (
                    <g key={`leg-${idx}`}>
                      <path d={d} stroke={spiderShellStroke} strokeWidth={7} strokeOpacity={0.85} />
                      <path d={d} stroke={spiderShellFill} strokeWidth={4.5} />
                      <path d={d} stroke={palette.cyan} strokeWidth={1.1} strokeOpacity={0.75} strokeDasharray="5 4" />
                    </g>
                  ))}
                </g>

                {[
                  [CX - 66, CY - 58], [CX - 88, CY - 42], [CX - 92, CY - 6], [CX - 76, CY + 18],
                  [CX + 66, CY - 58], [CX + 88, CY - 42], [CX + 92, CY - 6], [CX + 76, CY + 18],
                ].map(([jx, jy], idx) => (
                  <g key={`joint-${idx}`} transform={`translate(${jx}, ${jy})`}>
                    <circle r={6} fill={spiderJointFill} stroke={palette.cyan} strokeWidth={1.3} />
                    <circle r={2.1} fill={palette.cyan} />
                  </g>
                ))}

                <ellipse cx={CX} cy={CY - 30} rx={28} ry={24} fill={spiderShellFill} stroke={spiderShellStroke} strokeWidth={1.8} />
                <ellipse cx={CX} cy={CY + 4} rx={26} ry={20} fill={spiderJointFill} stroke={palette.cyan} strokeWidth={1.8} />
                <circle cx={CX - 10} cy={CY + 4} r={7.2} fill="#050A15" stroke={palette.cyan} strokeWidth={1.5} />
                <circle cx={CX - 10} cy={CY + 4} r={4} fill={palette.cyan} />
                <circle cx={CX + 10} cy={CY + 4} r={7.2} fill="#050A15" stroke={palette.cyan} strokeWidth={1.5} />
                <circle cx={CX + 10} cy={CY + 4} r={4} fill={palette.cyan} />

                <g transform={`translate(${CX - 56}, ${CY + 30})`}>
                  <rect width={112} height={22} rx={11} fill="url(#snxCardFill)" stroke={palette.cyan} strokeWidth={1.2} />
                  <text x={56} y={14.5} textAnchor="middle" fontSize={9.5} fontWeight="700" fontFamily="monospace" fill="#F4F8FF">
                    CERBOVANT ROOT
                  </text>
                </g>
              </g>

              {/* Floating URL Callout Beacons */}
              {layout.callouts.map(({ nodePos, cardX, cardY, side }) => {
                const isSel = selectedNode?.url === nodePos.node.url;
                const accent = nodeColor(nodePos.node, isSel);
                const cardW = 166;
                const cardH = 36;
                const wireStartX = side === 'left' ? cardX + cardW : cardX;
                const wireStartY = cardY + cardH / 2;
                const midX = side === 'left' ? wireStartX + 16 : wireStartX - 16;
                const labelText = nodePos.node.label.length > 18 ? `${nodePos.node.label.slice(0, 16)}..` : nodePos.node.label;
                return (
                  <g
                    key={`callout-${nodePos.node.url}`}
                    className="cursor-pointer"
                    onClick={(e) => { e.stopPropagation(); onSelectNodeUrl(nodePos.node.url); }}
                  >
                    <polyline points={`${wireStartX},${wireStartY} ${midX},${wireStartY} ${nodePos.x},${nodePos.y}`} fill="none" stroke={accent} strokeWidth={isSel ? 1.6 : 1} strokeOpacity={0.7} />
                    <circle cx={nodePos.x} cy={nodePos.y} r={3.5} fill={accent} />
                    <rect x={cardX} y={cardY} width={cardW} height={cardH} rx={10} fill="url(#snxCardFill)" stroke={isSel ? palette.orange : accent} strokeWidth={isSel ? 1.6 : 1.1} />
                    <text x={cardX + 12} y={cardY + 15} fontSize={9.5} fontWeight="600" fontFamily="monospace" fill={darkMode ? '#F4F8FF' : '#0F172A'}>
                      {labelText}
                    </text>
                    <text x={cardX + 12} y={cardY + 28} fontSize={8.5} fontFamily="monospace" fill={accent}>
                      HTTP {nodePos.node.statusCode ?? 'DISC'} · D{nodePos.node.crawlDepth}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* Selected Node Inspector */}
        {compactView ? (
          selectedNode && (
            <div className="seonexa-subcard rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase border" style={{ color: nodeColor(selectedNode, false), borderColor: 'var(--border-subtle)' }}>
                  {pageTypeLabel(selectedNode.pageType)}
                </span>
                <span className="font-mono text-[11px] truncate max-w-[300px]" style={{ color: palette.cyan }}>
                  {selectedNode.url}
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <span>HTTP {selectedNode.statusCode ?? 'N/A'}</span>
                <span>Depth {selectedNode.crawlDepth}</span>
                <span>{incomingRoutes.length} in / {outgoingRoutes.length} out</span>
              </div>
            </div>
          )
        ) : (
          <div className="seonexa-subcard rounded-xl p-4 flex flex-col justify-between space-y-3 text-xs">
            {selectedNode ? (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase border" style={{ borderColor: 'var(--border-subtle)', color: nodeColor(selectedNode, false) }}>
                      {pageTypeLabel(selectedNode.pageType)}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Depth {selectedNode.crawlDepth} · HTTP {selectedNode.statusCode ?? 'N/A'}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] break-all" style={{ color: palette.cyan }}>{selectedNode.url}</div>
                  {selectedNode.title && <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{selectedNode.title}</div>}
                  <div className="grid grid-cols-2 gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <div>Discovery: <span style={{ color: 'var(--text-primary)' }}>{selectedNode.discoveryMethod}</span></div>
                    <div>Response: <span style={{ color: 'var(--text-primary)' }}>{selectedNode.responseTimeMs !== null ? `${selectedNode.responseTimeMs} ms` : 'N/A'}</span></div>
                  </div>
                  {selectedNode.errorMessage && (
                    <div className="flex items-start gap-1.5 rounded-lg border p-2 text-[11px]" style={{ borderColor: palette.red, color: palette.red }}>
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span className="break-all">{selectedNode.errorMessage}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <div className="flex items-center gap-1 font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                      <ArrowDownLeft className="h-3.5 w-3.5" style={{ color: palette.green }} /> Incoming ({incomingRoutes.length})
                    </div>
                    <div className="max-h-24 overflow-y-auto space-y-1">
                      {incomingRoutes.slice(0, 8).map((r) => (
                        <button key={r.id} type="button" onClick={() => onSelectRoute(r, r.sourceUrl)} className="block w-full truncate rounded-lg border border-white/10 px-2.5 py-1 text-left font-mono text-[11px] hover:border-[var(--accent-cyan)]" style={{ color: palette.cyan }}>
                          ← {r.sourceLabel}
                        </button>
                      ))}
                      {incomingRoutes.length === 0 && <div style={{ color: 'var(--text-secondary)' }}>No recorded inbound links.</div>}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-1 font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                      <ArrowUpRight className="h-3.5 w-3.5" style={{ color: palette.blue }} /> Outgoing ({outgoingRoutes.length})
                    </div>
                    <div className="max-h-24 overflow-y-auto space-y-1">
                      {outgoingRoutes.slice(0, 8).map((r) => (
                        <button key={r.id} type="button" onClick={() => onSelectRoute(r, r.destinationUrl)} className="block w-full truncate rounded-lg border border-white/10 px-2.5 py-1 text-left font-mono text-[11px] hover:border-[var(--accent-blue)]" style={{ color: palette.blue }}>
                          → {r.destinationLabel}
                        </button>
                      ))}
                      {outgoingRoutes.length === 0 && <div style={{ color: 'var(--text-secondary)' }}>No recorded outbound links.</div>}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-8" style={{ color: 'var(--text-secondary)' }}>Awaiting crawled topology nodes.</div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
