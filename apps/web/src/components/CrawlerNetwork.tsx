'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Cpu,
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
}

const MAX_RENDERED_NODES = 120;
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
        return palette.gold;
      case 'redirect':
        return palette.gold;
      case 'failed':
        return palette.red;
      case 'external':
        return palette.violet;
      case 'unprocessed':
        return palette.textSecondary;
      default:
        return n.statusCode === 200 ? palette.green : palette.cyan;
    }
  };

  const pageTypeLabel = (t: TelemetryNodePageType): string => {
    switch (t) {
      case 'homepage':
        return 'Homepage';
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
        return 'External Target';
      case 'unprocessed':
        return 'Discovered (Queued/Skipped)';
      default:
        return 'Internal Page';
    }
  };

  const pageTypeCode = (t: TelemetryNodePageType): string => {
    switch (t) {
      case 'homepage':
        return 'ROOT';
      case 'blog':
        return 'BLOG';
      case 'category':
        return 'HUB';
      case 'product_service':
        return 'PROD';
      case 'redirect':
        return '3XX';
      case 'failed':
        return 'ERR';
      case 'external':
        return 'EXT';
      default:
        return 'URL';
    }
  };

  const selectedNode = useMemo(
    () =>
      telemetry.nodes.find((n) => n.url === selectedNodeUrl) ??
      telemetry.nodes[0] ??
      null,
    [telemetry.nodes, selectedNodeUrl],
  );

  const incomingRoutes = useMemo(
    () => (selectedNode ? telemetry.routes.filter((r) => r.destinationUrl === selectedNode.url) : []),
    [telemetry.routes, selectedNode],
  );
  const outgoingRoutes = useMemo(
    () => (selectedNode ? telemetry.routes.filter((r) => r.sourceUrl === selectedNode.url) : []),
    [telemetry.routes, selectedNode],
  );

  const connectedUrlSet = useMemo(() => {
    const s = new Set<string>();
    if (!selectedNode) return s;
    s.add(selectedNode.url);
    incomingRoutes.forEach((r) => s.add(r.sourceUrl));
    outgoingRoutes.forEach((r) => s.add(r.destinationUrl));
    return s;
  }, [selectedNode, incomingRoutes, outgoingRoutes]);

  // Distributed Cyber-Web Layout: spreads nodes across multi-tier wings avoiding the central Spider core
  const layout = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let pool = telemetry.nodes.filter((n) => {
      if (q && !n.url.toLowerCase().includes(q) && !(n.title ?? '').toLowerCase().includes(q)) return false;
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

    // Golden-angle cyberweb distribution across concentric elliptical shells outside the spider body
    const goldenAngle = 2.399963229728653;
    nonHome.forEach((node, idx) => {
      const nCount = Math.max(1, nonHome.length);
      const frac = idx / nCount;
      const depthBoost = Math.min(3, Math.max(0, node.crawlDepth - 1)) * 0.16;
      const shell = Math.sqrt(frac) * 0.78 + depthBoost + (hashFraction(node.url, 1) - 0.5) * 0.08;
      const clampedShell = Math.max(0.24, Math.min(1, shell));

      const angle = idx * goldenAngle + (hashFraction(node.url, 2) - 0.5) * 0.25;
      // Wide cyber-horizon aspect ratio
      const rx = 148 + clampedShell * 255;
      const ry = 82 + clampedShell * 140;

      let x = CX + Math.cos(angle) * rx;
      let y = CY + Math.sin(angle) * ry;

      // Push any point falling inside the central cyber-spider carapace silhouette cleanly outward
      const dx = x - CX;
      const dy = y - (CY - 6);
      if (Math.abs(dx) < 94 && Math.abs(dy) < 76) {
        const pushAngle = Math.atan2(dy || 0.2, dx || 0.2);
        x = CX + Math.cos(pushAngle) * 116;
        y = CY - 6 + Math.sin(pushAngle) * 90;
      }

      x = Math.max(150, Math.min(CANVAS_W - 150, x));
      y = Math.max(46, Math.min(CANVAS_H - 42, y));
      posMap.set(node.url, { x, y, node });
    });

    const positionedNodes = Array.from(posMap.values());

    // Pick up to 8 key nodes for floating holographic callout pills (left & right flanks)
    const calloutCandidates = [...positionedNodes]
      .filter((p) => p.node.pageType !== 'homepage')
      .sort((a, b) => {
        const aSel = a.node.url === selectedNode?.url ? 1000 : 0;
        const bSel = b.node.url === selectedNode?.url ? 1000 : 0;
        const aPrio = a.node.pageType === 'failed' ? 50 : a.node.pageType === 'redirect' ? 30 : 10;
        const bPrio = b.node.pageType === 'failed' ? 50 : b.node.pageType === 'redirect' ? 30 : 10;
        return bSel + bPrio + b.node.inboundCount - (aSel + aPrio + a.node.inboundCount);
      });

    const leftSlots = [
      { x: 18, y: 54 },
      { x: 14, y: 162 },
      { x: 18, y: 274 },
      { x: 26, y: 392 },
    ];
    const rightSlots = [
      { x: CANVAS_W - 186, y: 54 },
      { x: CANVAS_W - 182, y: 162 },
      { x: CANVAS_W - 186, y: 274 },
      { x: CANVAS_W - 194, y: 392 },
    ];

    const callouts: Array<{
      nodePos: { x: number; y: number; node: CrawlerTopologyNode };
      cardX: number;
      cardY: number;
      side: 'left' | 'right';
    }> = [];

    const usedUrls = new Set<string>();
    const leftPool = calloutCandidates
      .filter((p) => p.x < CX)
      .sort((a, b) => a.y - b.y);
    const rightPool = calloutCandidates
      .filter((p) => p.x >= CX)
      .sort((a, b) => a.y - b.y);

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

    // Build faint web-mesh triangulation filaments between nearby nodes for authentic cyber-web look
    const meshSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const meshLimit = Math.min(positionedNodes.length, 64);
    for (let i = 0; i < meshLimit; i++) {
      const a = positionedNodes[i]!;
      let connected = 0;
      for (let j = i + 1; j < meshLimit && connected < 2; j++) {
        const b = positionedNodes[j]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        if (dist > 34 && dist < 135) {
          meshSegments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
          connected++;
        }
      }
    }

    const visibleRoutes = telemetry.routes.filter(
      (r) => posMap.has(r.sourceUrl) && posMap.has(r.destinationUrl),
    );

    return {
      posMap,
      nodes: positionedNodes,
      edges: visibleRoutes.slice(0, 320),
      meshSegments,
      callouts,
      clustered,
    };
  }, [telemetry.nodes, telemetry.routes, searchQuery, typeFilter, branchFocusOnly, connectedUrlSet, selectedNode?.url]);

  const darkMode = theme === 'dark';

  // Spider metallic palette responsive to dark and light themes
  const spiderShellFill = darkMode ? '#142744' : '#334E73';
  const spiderShellStroke = darkMode ? '#52A8FF' : '#1E3A63';
  const spiderJointFill = darkMode ? '#091528' : '#1E3352';
  const spiderEyeColor = palette.cyan;

  return (
    <section aria-label="Website Crawler Topology Network" className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Network className="h-4 w-4 text-[var(--accent-blue)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Website Crawler Topology Network
            </h3>
            {layout.clustered && (
              <span
                className="rounded-full border px-2 py-0.5 text-[10px] font-mono"
                style={{ borderColor: palette.gold, color: palette.gold }}
              >
                Top {MAX_RENDERED_NODES} nodes by depth
              </span>
            )}
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Cybernetic crawler web centered on your Homepage hub with floating real-URL beacons. Click any starburst node or floating card to inspect routes.
          </p>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5" style={{ color: palette.textSecondary }} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search node URL..."
              aria-label="Search URLs in crawler network"
              className="rounded-lg border pl-8 pr-2.5 py-1.5 text-xs w-full sm:w-44"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-secondary)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <select
            aria-label="Filter crawler nodes by status or type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border px-2.5 py-1.5 text-xs"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-secondary)',
              color: 'var(--text-primary)',
            }}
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
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
            style={{
              borderColor: branchFocusOnly ? palette.violet : 'var(--border-subtle)',
              color: branchFocusOnly ? palette.violet : 'var(--text-secondary)',
              backgroundColor: branchFocusOnly ? 'rgba(167,122,255,0.12)' : 'var(--bg-surface-secondary)',
            }}
          >
            <Focus className="h-3.5 w-3.5" aria-hidden="true" />
            Branch Focus
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Cyber-Spider Web SVG Viewport */}
        <div
          className="relative lg:col-span-2 rounded-xl border overflow-hidden"
          style={{
            borderColor: 'var(--border-subtle)',
            background: darkMode
              ? 'radial-gradient(ellipse at 50% 42%, #0E2747 0%, #071224 56%, #040812 100%)'
              : 'radial-gradient(ellipse at 50% 42%, #FFFFFF 0%, #EAF2FB 58%, #DAE7F6 100%)',
          }}
        >
          {/* Graph Pan/Zoom Controls */}
          <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.2).toFixed(2)))}
              aria-label="Zoom in topology graph"
              className="rounded-lg border p-1.5 backdrop-blur-md"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-glass)',
                color: 'var(--text-primary)',
              }}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.2).toFixed(2)))}
              aria-label="Zoom out topology graph"
              className="rounded-lg border p-1.5 backdrop-blur-md"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-glass)',
                color: 'var(--text-primary)',
              }}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setSearchQuery('');
                setTypeFilter('all');
                setBranchFocusOnly(false);
              }}
              aria-label="Reset topology graph"
              className="rounded-lg border p-1.5 backdrop-blur-md"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-glass)',
                color: 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="h-[400px] sm:h-[450px] w-full cursor-grab active:cursor-grabbing select-none"
            onPointerDown={(e) => setPanDrag({ active: true, x: e.clientX - pan.x, y: e.clientY - pan.y })}
            onPointerMove={(e) => {
              if (!panDrag.active) return;
              setPan({ x: e.clientX - panDrag.x, y: e.clientY - panDrag.y });
            }}
            onPointerUp={() => setPanDrag((d) => ({ ...d, active: false }))}
            onPointerLeave={() => setPanDrag((d) => ({ ...d, active: false }))}
            role="img"
            aria-label="Cybernetic website crawler topology web"
          >
            <defs>
              <radialGradient id="spiderHorizonGlow" cx="50%" cy="46%" r="48%">
                <stop offset="0%" stopColor={palette.cyan} stopOpacity={darkMode ? 0.34 : 0.22} />
                <stop offset="45%" stopColor={palette.blue} stopOpacity={darkMode ? 0.14 : 0.08} />
                <stop offset="100%" stopColor={palette.cyan} stopOpacity={0} />
              </radialGradient>
              <radialGradient id="nodeFlare" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity={darkMode ? 0.95 : 0.85} />
                <stop offset="35%" stopColor={palette.cyan} stopOpacity={0.55} />
                <stop offset="100%" stopColor={palette.cyan} stopOpacity={0} />
              </radialGradient>
              <linearGradient id="cardBg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={darkMode ? '#112542' : '#FFFFFF'} stopOpacity={0.94} />
                <stop offset="100%" stopColor={darkMode ? '#091529' : '#EEF5FD'} stopOpacity={0.96} />
              </linearGradient>
            </defs>

            <g transform={`translate(${pan.x}, ${pan.y}) translate(${CX}, ${CY}) scale(${zoom}) translate(${-CX}, ${-CY})`}>
              {/* 1. Radiant Central Backlight Aura */}
              <circle cx={CX} cy={CY - 12} r={260} fill="url(#spiderHorizonGlow)" />

              {/* 2. Perspective Cyber-Circuit Floor Grid */}
              <g opacity={darkMode ? 0.35 : 0.42} stroke={palette.blue} strokeWidth={0.85}>
                {/* Radiating perspective spokes from horizon vanishing center */}
                {[-560, -400, -260, -140, -50, 50, 140, 260, 400, 560].map((offset) => (
                  <line
                    key={`spoke-${offset}`}
                    x1={CX + offset * 0.18}
                    y1={196}
                    x2={CX + offset * 1.35}
                    y2={CANVAS_H + 10}
                    strokeOpacity={0.5}
                  />
                ))}
                {/* Perspective floor latitude lines */}
                {[205, 224, 248, 278, 315, 360, 414, 476].map((yPos, i) => (
                  <line
                    key={`floor-${yPos}`}
                    x1={20}
                    y1={yPos}
                    x2={CANVAS_W - 20}
                    y2={yPos}
                    strokeOpacity={0.22 + i * 0.05}
                  />
                ))}
                {/* Concentric hexagonal radar rings around center hub */}
                {[120, 200, 290].map((rx, idx) => (
                  <ellipse
                    key={`ring-${rx}`}
                    cx={CX}
                    cy={CY + 14}
                    rx={rx}
                    ry={rx * 0.46}
                    fill="none"
                    stroke={palette.cyan}
                    strokeOpacity={0.24 - idx * 0.05}
                    strokeDasharray="6 6"
                  />
                ))}
              </g>

              {/* 3. Subtle Background Web Lattice Filaments */}
              <g stroke={darkMode ? '#2965A8' : '#7AA3D6'} strokeOpacity={darkMode ? 0.32 : 0.28} strokeWidth={0.7}>
                {layout.meshSegments.map((seg, idx) => (
                  <line key={`mesh-${idx}`} x1={seg.x1} y1={seg.y1} x2={seg.x2} y2={seg.y2} />
                ))}
              </g>

              {/* 4. Real Crawled Link Routes (Parent -> Child Edges) */}
              {layout.edges.map((edge) => {
                const a = layout.posMap.get(edge.sourceUrl);
                const b = layout.posMap.get(edge.destinationUrl);
                if (!a || !b) return null;
                const isConnected =
                  selectedNode && (edge.sourceUrl === selectedNode.url || edge.destinationUrl === selectedNode.url);
                const edgeColor =
                  edge.state === 'error'
                    ? palette.red
                    : edge.state === 'redirect'
                      ? palette.gold
                      : !edge.isInternal
                        ? palette.violet
                        : isConnected
                          ? palette.cyan
                          : palette.blue;

                return (
                  <line
                    key={edge.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={edgeColor}
                    strokeWidth={isConnected ? 2 : 0.9}
                    strokeOpacity={isConnected ? 0.95 : selectedNode ? 0.25 : 0.48}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRoute(edge);
                    }}
                  />
                );
              })}

              {/* 5. Starburst Crawler Nodes */}
              {layout.nodes.map(({ x, y, node }) => {
                const isSelected = selectedNode?.url === node.url;
                const isNeighbor = connectedUrlSet.has(node.url);
                const fill = nodeColor(node, isSelected);
                const r = node.pageType === 'homepage' ? 11 : isSelected ? 8 : Math.min(6.5, 3.6 + node.inboundCount * 0.35);
                const opacity = !selectedNode || isNeighbor ? 1 : 0.45;

                return (
                  <g
                    key={node.url}
                    transform={`translate(${x}, ${y})`}
                    className="cursor-pointer"
                    opacity={opacity}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectNodeUrl(node.url);
                    }}
                  >
                    {/* Starburst glow flare */}
                    <circle r={r * 2.4} fill="url(#nodeFlare)" opacity={isSelected ? 0.95 : 0.45} />
                    {/* 4-point cyber star cross */}
                    <line x1={-r * 1.9} y1={0} x2={r * 1.9} y2={0} stroke={fill} strokeWidth={0.9} strokeOpacity={0.7} />
                    <line x1={0} y1={-r * 1.9} x2={0} y2={r * 1.9} stroke={fill} strokeWidth={0.9} strokeOpacity={0.7} />
                    {isSelected && (
                      <circle r={r + 5} fill="none" stroke={palette.gold} strokeWidth={1.6} />
                    )}
                    <circle
                      r={r}
                      fill={fill}
                      stroke={darkMode ? '#EAF4FF' : '#FFFFFF'}
                      strokeWidth={1.1}
                    />
                  </g>
                );
              })}

              {/* 6. Articulated Cyber-Spider Crawler Core anchored above Root Hub */}
              <g
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  const home = layout.nodes.find((n) => n.node.pageType === 'homepage')?.node;
                  if (home) onSelectNodeUrl(home.url);
                }}
              >
                {/* Floor hexagonal leg pads */}
                {[
                  [CX - 118, CY + 54],
                  [CX - 94, CY + 78],
                  [CX - 122, CY + 12],
                  [CX - 86, CY - 24],
                  [CX + 118, CY + 54],
                  [CX + 94, CY + 78],
                  [CX + 122, CY + 12],
                  [CX + 86, CY - 24],
                ].map(([px, py], i) => (
                  <g key={`pad-${i}`} transform={`translate(${px}, ${py})`}>
                    <polygon
                      points="-11,0 -5,-6 5,-6 11,0 5,6 -5,6"
                      fill={darkMode ? 'rgba(0,230,255,0.16)' : 'rgba(0,127,158,0.14)'}
                      stroke={palette.cyan}
                      strokeWidth={1.1}
                    />
                    <circle r={2.2} fill={palette.cyan} />
                  </g>
                ))}

                {/* 8 Articulated Mechanical Spider Legs */}
                <g fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {[
                    // Left 4 legs: body shoulder -> high knee -> ankle foot pad
                    `M ${CX - 20} ${CY - 12} L ${CX - 66} ${CY - 58} L ${CX - 86} ${CY - 24}`,
                    `M ${CX - 22} ${CY - 4} L ${CX - 88} ${CY - 42} L ${CX - 122} ${CY + 12}`,
                    `M ${CX - 22} ${CY + 4} L ${CX - 92} ${CY - 6} L ${CX - 118} ${CY + 54}`,
                    `M ${CX - 18} ${CY + 12} L ${CX - 76} ${CY + 18} L ${CX - 94} ${CY + 78}`,
                    // Right 4 legs
                    `M ${CX + 20} ${CY - 12} L ${CX + 66} ${CY - 58} L ${CX + 86} ${CY - 24}`,
                    `M ${CX + 22} ${CY - 4} L ${CX + 88} ${CY - 42} L ${CX + 122} ${CY + 12}`,
                    `M ${CX + 22} ${CY + 4} L ${CX + 92} ${CY - 6} L ${CX + 118} ${CY + 54}`,
                    `M ${CX + 18} ${CY + 12} L ${CX + 76} ${CY + 18} L ${CX + 94} ${CY + 78}`,
                  ].map((d, idx) => (
                    <g key={`leg-${idx}`}>
                      <path d={d} stroke={spiderShellStroke} strokeWidth={7} strokeOpacity={0.85} />
                      <path d={d} stroke={spiderShellFill} strokeWidth={4.5} />
                      <path d={d} stroke={palette.cyan} strokeWidth={1.1} strokeOpacity={0.7} strokeDasharray="5 4" />
                    </g>
                  ))}
                </g>

                {/* Mechanical knee servo joints */}
                {[
                  [CX - 66, CY - 58], [CX - 88, CY - 42], [CX - 92, CY - 6], [CX - 76, CY + 18],
                  [CX + 66, CY - 58], [CX + 88, CY - 42], [CX + 92, CY - 6], [CX + 76, CY + 18],
                ].map(([jx, jy], idx) => (
                  <g key={`joint-${idx}`} transform={`translate(${jx}, ${jy})`}>
                    <circle r={6.2} fill={spiderJointFill} stroke={palette.cyan} strokeWidth={1.3} />
                    <circle r={2.2} fill={palette.cyan} />
                  </g>
                ))}

                {/* Spider Thorax & Armored Carapace */}
                <ellipse
                  cx={CX}
                  cy={CY - 30}
                  rx={28}
                  ry={24}
                  fill={spiderShellFill}
                  stroke={spiderShellStroke}
                  strokeWidth={1.8}
                />
                {/* Thorax circuit ribs */}
                <ellipse
                  cx={CX}
                  cy={CY - 32}
                  rx={18}
                  ry={13}
                  fill="none"
                  stroke={palette.cyan}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                />

                {/* Robotic Spider Head + Dual Optical Scanner Eyes */}
                <g className={!prefersReducedMotion && isRunning ? 'animate-pulse' : ''}>
                  <ellipse
                    cx={CX}
                    cy={CY + 4}
                    rx={26}
                    ry={20}
                    fill={spiderJointFill}
                    stroke={palette.cyan}
                    strokeWidth={1.8}
                  />
                  {/* Left optical lens */}
                  <circle cx={CX - 10} cy={CY + 4} r={7.5} fill={darkMode ? '#050A15' : '#0F223D'} stroke={spiderEyeColor} strokeWidth={1.6} />
                  <circle cx={CX - 10} cy={CY + 4} r={4.2} fill={spiderEyeColor} />
                  <circle cx={CX - 11.5} cy={CY + 2.5} r={1.5} fill="#FFFFFF" />
                  {/* Right optical lens */}
                  <circle cx={CX + 10} cy={CY + 4} r={7.5} fill={darkMode ? '#050A15' : '#0F223D'} stroke={spiderEyeColor} strokeWidth={1.6} />
                  <circle cx={CX + 10} cy={CY + 4} r={4.2} fill={spiderEyeColor} />
                  <circle cx={CX + 8.5} cy={CY + 2.5} r={1.5} fill="#FFFFFF" />
                </g>

                {/* Core Hub Label pill beneath Spider */}
                <g transform={`translate(${CX - 54}, ${CY + 30})`}>
                  <rect width={108} height={20} rx={10} fill="url(#cardBg)" stroke={palette.gold} strokeWidth={1.1} />
                  <text
                    x={54}
                    y={13.5}
                    textAnchor="middle"
                    fontSize={9.5}
                    fontWeight="700"
                    fontFamily="monospace"
                    fill={palette.gold}
                  >
                    SEONEXA ROOT
                  </text>
                </g>
              </g>

              {/* 7. Floating Holographic Callout Cards (Anchored cleanly to real discovered nodes) */}
              {layout.callouts.map(({ nodePos, cardX, cardY, side }) => {
                const isSel = selectedNode?.url === nodePos.node.url;
                const accent = nodeColor(nodePos.node, isSel);
                const cardW = 166;
                const cardH = 38;
                const wireStartX = side === 'left' ? cardX + cardW : cardX;
                const wireStartY = cardY + cardH / 2;
                const midX = side === 'left' ? wireStartX + 18 : wireStartX - 18;
                const labelText = nodePos.node.label.length > 20 ? `${nodePos.node.label.slice(0, 18)}..` : nodePos.node.label;
                const statusBadge = nodePos.node.statusCode ? `${nodePos.node.statusCode}` : 'DISC';

                return (
                  <g
                    key={`callout-${nodePos.node.url}`}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectNodeUrl(nodePos.node.url);
                    }}
                  >
                    {/* Glowing leader elbow wire to exact web node */}
                    <polyline
                      points={`${wireStartX},${wireStartY} ${midX},${wireStartY} ${nodePos.x},${nodePos.y}`}
                      fill="none"
                      stroke={accent}
                      strokeWidth={isSel ? 1.6 : 1}
                      strokeOpacity={isSel ? 0.95 : 0.65}
                    />
                    <circle cx={nodePos.x} cy={nodePos.y} r={3.5} fill={accent} />

                    {/* Metallic Holographic Badge Pill */}
                    <rect
                      x={cardX}
                      y={cardY}
                      width={cardW}
                      height={cardH}
                      rx={10}
                      fill="url(#cardBg)"
                      stroke={isSel ? palette.gold : accent}
                      strokeWidth={isSel ? 1.7 : 1.1}
                    />
                    {/* Left Circular Page-Type Token */}
                    <circle
                      cx={cardX + 19}
                      cy={cardY + 19}
                      r={12}
                      fill={darkMode ? '#09162B' : '#E2ECF8'}
                      stroke={accent}
                      strokeWidth={1.1}
                    />
                    <text
                      x={cardX + 19}
                      y={cardY + 22}
                      textAnchor="middle"
                      fontSize={7.2}
                      fontWeight="700"
                      fontFamily="monospace"
                      fill={accent}
                    >
                      {pageTypeCode(nodePos.node.pageType)}
                    </text>

                    {/* URL Path + HTTP Status Subline */}
                    <text
                      x={cardX + 37}
                      y={cardY + 16}
                      fontSize={9.5}
                      fontWeight="600"
                      fontFamily="monospace"
                      fill={palette.textPrimary}
                    >
                      {labelText}
                    </text>
                    <text
                      x={cardX + 37}
                      y={cardY + 29}
                      fontSize={8.2}
                      fontFamily="monospace"
                      fill={accent}
                    >
                      HTTP {statusBadge} · Depth {nodePos.node.crawlDepth}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>

          {layout.nodes.length === 0 && (
            <div className="p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
              No nodes match the current topology filter.
            </div>
          )}

          {/* Legend Strip */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-[11px]"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-secondary)' }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.gold }} /> Homepage / Redirect</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.green }} /> 200 OK</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.violet }} /> External / Selected</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.red }} /> Failed</span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[10px]" style={{ color: palette.cyan }}>
              <Cpu className="h-3 w-3" aria-hidden="true" />
              {layout.nodes.length} rendered nodes
            </span>
          </div>
        </div>

        {/* Selected Node Inspector */}
        <div className="glass-subcard rounded-xl p-4 flex flex-col justify-between space-y-3 text-xs">
          {selectedNode ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="rounded px-2 py-0.5 font-mono text-[10px] font-semibold uppercase"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: nodeColor(selectedNode, false),
                      border: `1px solid ${palette.border}`,
                    }}
                  >
                    {pageTypeLabel(selectedNode.pageType)}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: palette.textSecondary }}>
                    Depth {selectedNode.crawlDepth} · HTTP {selectedNode.statusCode ?? 'N/A'}
                  </span>
                </div>

                <div className="font-mono text-[11px] break-all" style={{ color: palette.cyan }}>
                  {selectedNode.url}
                </div>

                {selectedNode.title && (
                  <div className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    {selectedNode.title}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <div>Discovery: <span style={{ color: 'var(--text-primary)' }}>{selectedNode.discoveryMethod}</span></div>
                  <div>Response: <span style={{ color: 'var(--text-primary)' }}>{selectedNode.responseTimeMs !== null ? `${selectedNode.responseTimeMs} ms` : 'N/A'}</span></div>
                </div>

                {selectedNode.errorMessage && (
                  <div className="flex items-start gap-1.5 rounded-lg border p-2 text-[11px]" style={{ borderColor: palette.red, color: palette.red }}>
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="break-all">{selectedNode.errorMessage}</span>
                  </div>
                )}
              </div>

              {/* Connected Inbound & Outbound Node Links */}
              <div className="space-y-2 border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <div className="flex items-center gap-1 font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                    <ArrowDownLeft className="h-3.5 w-3.5" style={{ color: palette.green }} aria-hidden="true" />
                    Incoming Links ({incomingRoutes.length})
                  </div>
                  <div className="max-h-24 overflow-y-auto space-y-1">
                    {incomingRoutes.slice(0, 8).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          onSelectRoute(r, r.sourceUrl);
                        }}
                        className="block w-full truncate rounded-lg border border-white/10 px-2.5 py-1 text-left font-mono text-[11px] hover:border-[var(--accent-cyan)] hover:bg-white/5 transition"
                        style={{ color: palette.cyan }}
                      >
                        ← {r.sourceLabel}
                      </button>
                    ))}
                    {incomingRoutes.length === 0 && (
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        No recorded inbound links in sample.
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-1 font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                    <ArrowUpRight className="h-3.5 w-3.5" style={{ color: palette.blue }} aria-hidden="true" />
                    Outgoing Links ({outgoingRoutes.length})
                  </div>
                  <div className="max-h-24 overflow-y-auto space-y-1">
                    {outgoingRoutes.slice(0, 8).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          onSelectRoute(r, r.destinationUrl);
                        }}
                        className="block w-full truncate rounded-lg border border-white/10 px-2.5 py-1 text-left font-mono text-[11px] hover:border-[var(--accent-blue)] hover:bg-white/5 transition"
                        style={{ color: palette.blue }}
                      >
                        → {r.destinationLabel}
                      </button>
                    ))}
                    {outgoingRoutes.length === 0 && (
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        No recorded outbound links in sample.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-8" style={{ color: 'var(--text-secondary)' }}>
              Awaiting crawled topology nodes.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
