'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Compass,
  Pause,
  Play,
  Radio,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Zap,
} from 'lucide-react';
import type { AuditTelemetryResponse, CrawlerTopologyRoute } from '@seo-auditor/shared';
import { useTheme } from '@/components/Providers';
import { urlToSphereCoord } from '@/lib/telemetry';

export interface RadarConnection {
  route: CrawlerTopologyRoute;
  srcLat: number;
  srcLon: number;
  dstLat: number;
  dstLon: number;
  color: string;
}

export interface TravellingPacket {
  connectionIdx: number;
  t: number; // 0..1 progress along arc
  speed: number;
  size: number;
  brightness: number;
}

interface EarthRadarProps {
  telemetry: AuditTelemetryResponse;
  isRunning: boolean;
  selectedRouteId: string | null;
  onSelectRoute: (route: CrawlerTopologyRoute) => void;
  highlightedRouteIds?: Set<string>;
}

const MAX_ACTIVE_ARCS = 28;

// Faint continental anchor points for authentic 3D planetary wireframe feel
const LAND_MASS_POINTS: Array<[number, number]> = [
  // North America
  [48, -122], [45, -93], [40, -74], [34, -118], [29, -95], [19, -99], [55, -106], [62, -135], [44, -66],
  // South America
  [4, -74], [-12, -77], [-23, -46], [-34, -58], [-15, -47], [-41, -72], [10, -67],
  // Europe
  [51, 0], [48, 2], [52, 13], [41, 12], [40, -3], [59, 18], [55, 37], [50, 30], [38, 23],
  // Africa
  [30, 31], [33, -7], [14, -17], [6, 3], [0, 32], [-18, 25], [-33, 18], [9, 38],
  // Asia
  [55, 73], [43, 76], [35, 51], [24, 55], [28, 77], [19, 72], [13, 80], [39, 116], [31, 121], [22, 114], [35, 139], [37, 127], [13, 100], [1, 103],
  // Oceania
  [-33, 151], [-37, 144], [-27, 153], [-31, 115], [-41, 174],
];

function latLonToVec3(latDeg: number, lonDeg: number, radius: number) {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return {
    x: radius * cosLat * Math.sin(lon),
    y: -radius * Math.sin(lat),
    z: radius * cosLat * Math.cos(lon),
  };
}

function rotatePoint(p: { x: number; y: number; z: number }, yaw: number, pitch: number) {
  // Rotate around Y (yaw)
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const x1 = p.x * cosY + p.z * sinY;
  const z1 = -p.x * sinY + p.z * cosY;

  // Rotate around X (pitch)
  const cosX = Math.cos(pitch);
  const sinX = Math.sin(pitch);
  const y2 = p.y * cosX - z1 * sinX;
  const z2 = p.y * sinX + z1 * cosX;

  return { x: x1, y: y2, z: z2 };
}

export function EarthRadar({
  telemetry,
  isRunning,
  selectedRouteId,
  onSelectRoute,
  highlightedRouteIds,
}: EarthRadarProps) {
  const { palette, theme, prefersReducedMotion } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [paused, setPaused] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<0.5 | 1 | 2>(1);
  const [zoom, setZoom] = useState(1);
  const [isVisible, setIsVisible] = useState(true);

  const rotationRef = useRef({ yaw: 0.35, pitch: 0.28 });
  const dragRef = useRef<{ dragging: boolean; lastX: number; lastY: number }>({
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const screenTargetsRef = useRef<Array<{ x: number; y: number; route: CrawlerTopologyRoute }>>([]);

  // Pause animation automatically when scrolled offscreen for CPU/GPU efficiency
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries[0]?.isIntersecting ?? true);
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Build RadarConnections directly from live/persisted routes
  const connections = useMemo<RadarConnection[]>(() => {
    const slice = telemetry.routes.slice(0, MAX_ACTIVE_ARCS);
    return slice.map((route, idx) => {
      const src = urlToSphereCoord(route.sourceUrl, Math.max(0, route.crawlDepth - 1), route.crawlDepth <= 1);
      const dst = urlToSphereCoord(route.destinationUrl, route.crawlDepth, false);
      const isSelected = route.id === selectedRouteId || highlightedRouteIds?.has(route.id);
      const color = isSelected
        ? palette.gold
        : route.state === 'error'
          ? palette.red
          : route.state === 'redirect'
            ? palette.gold
            : !route.isInternal
              ? palette.violet
              : idx % 3 === 0
                ? palette.blue
                : palette.cyan;

      return {
        route,
        srcLat: src.latDeg,
        srcLon: src.lonDeg,
        dstLat: dst.latDeg,
        dstLon: dst.lonDeg,
        color,
      };
    });
  }, [telemetry.routes, selectedRouteId, highlightedRouteIds, palette]);

  // Spawn multiple simultaneous travelling packets per active connection
  const packetsRef = useRef<TravellingPacket[]>([]);
  useEffect(() => {
    const nextPackets: TravellingPacket[] = [];
    connections.forEach((conn, cIdx) => {
      const count = conn.route.id === selectedRouteId ? 4 : conn.route.state === 'active' ? 3 : 2;
      for (let k = 0; k < count; k++) {
        const seed = (cIdx * 31 + k * 17) % 100;
        nextPackets.push({
          connectionIdx: cIdx,
          t: (k / count + seed / 250) % 1,
          speed: (0.16 + ((cIdx + k) % 5) * 0.055) * (conn.route.id === selectedRouteId ? 1.35 : 1),
          size: k === 0 ? 3.2 : 2.1 + (k % 2) * 0.6,
          brightness: 0.72 + ((cIdx + k) % 3) * 0.14,
        });
      }
    });
    packetsRef.current = nextPackets;
  }, [connections, selectedRouteId]);

  const effectivePaused = paused || !isVisible || prefersReducedMotion;

  // Main Canvas animation loop (single RAF loop, disposes cleanly on unmount)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animFrame = 0;
    let lastTime = performance.now();
    let sweepAngle = 0;

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width));
      const height = Math.max(280, Math.round(rect.height));

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      if (!effectivePaused) {
        rotationRef.current.yaw += dt * 0.14 * speedMultiplier;
        sweepAngle = (sweepAngle + dt * 0.9 * speedMultiplier) % (Math.PI * 2);
      }

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.34 * zoom;
      const fov = radius * 3.1;
      const { yaw, pitch } = rotationRef.current;

      const project = (p: { x: number; y: number; z: number }) => {
        const scale = fov / (fov - p.z);
        return {
          x: cx + p.x * scale,
          y: cy + p.y * scale,
          z: p.z,
          scale,
        };
      };

      // 1. Outer atmospheric holographic halo
      const haloGrad = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.48);
      if (theme === 'dark') {
        haloGrad.addColorStop(0, 'rgba(0, 230, 255, 0.12)');
        haloGrad.addColorStop(0.55, 'rgba(67, 141, 255, 0.08)');
        haloGrad.addColorStop(1, 'rgba(5, 10, 21, 0)');
      } else {
        haloGrad.addColorStop(0, 'rgba(0, 127, 158, 0.10)');
        haloGrad.addColorStop(0.55, 'rgba(35, 105, 207, 0.06)');
        haloGrad.addColorStop(1, 'rgba(243, 247, 252, 0)');
      }
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.48, 0, Math.PI * 2);
      ctx.fill();

      // 2. Outer orbital telemetry rings
      ctx.save();
      ctx.strokeStyle = theme === 'dark' ? 'rgba(67, 141, 255, 0.25)' : 'rgba(35, 105, 207, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.19, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = theme === 'dark' ? 'rgba(167, 122, 255, 0.22)' : 'rgba(116, 72, 199, 0.18)';
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, radius * 1.32, radius * 0.48, -0.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // 3. Sphere interior shading
      const sphereGrad = ctx.createRadialGradient(cx - radius * 0.28, cy - radius * 0.28, radius * 0.1, cx, cy, radius);
      if (theme === 'dark') {
        sphereGrad.addColorStop(0, 'rgba(16, 31, 53, 0.92)');
        sphereGrad.addColorStop(0.7, 'rgba(11, 21, 39, 0.96)');
        sphereGrad.addColorStop(1, 'rgba(5, 10, 21, 0.98)');
      } else {
        sphereGrad.addColorStop(0, '#FFFFFF');
        sphereGrad.addColorStop(0.65, '#EAF1FA');
        sphereGrad.addColorStop(1, '#D3E1F2');
      }
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = theme === 'dark' ? 'rgba(0, 230, 255, 0.35)' : 'rgba(0, 127, 158, 0.38)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      // 4. Latitude & longitude wireframe (depth-culled front/back alpha)
      ctx.lineWidth = 0.75;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 10) {
          const r = rotatePoint(latLonToVec3(lat, lon, radius), yaw, pitch);
          const pr = project(r);
          if (r.z < -radius * 0.08) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(pr.x, pr.y);
            started = true;
          } else {
            ctx.lineTo(pr.x, pr.y);
          }
        }
        ctx.strokeStyle =
          lat === 0
            ? theme === 'dark'
              ? 'rgba(0, 230, 255, 0.24)'
              : 'rgba(0, 127, 158, 0.22)'
            : theme === 'dark'
              ? 'rgba(146, 168, 196, 0.14)'
              : 'rgba(80, 103, 131, 0.16)';
        ctx.stroke();
      }

      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -85; lat <= 85; lat += 8) {
          const r = rotatePoint(latLonToVec3(lat, lon, radius), yaw, pitch);
          const pr = project(r);
          if (r.z < -radius * 0.08) {
            started = false;
            continue;
          }
          if (!started) {
            ctx.moveTo(pr.x, pr.y);
            started = true;
          } else {
            ctx.lineTo(pr.x, pr.y);
          }
        }
        ctx.strokeStyle = theme === 'dark' ? 'rgba(146, 168, 196, 0.13)' : 'rgba(80, 103, 131, 0.15)';
        ctx.stroke();
      }

      // 5. Rotating radar scan sweep sector clipped to globe sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      const sweepSpan = isRunning ? 0.65 : 0.42;
      const sweepGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      sweepGrad.addColorStop(0, theme === 'dark' ? 'rgba(0, 230, 255, 0.03)' : 'rgba(0, 127, 158, 0.04)');
      sweepGrad.addColorStop(1, theme === 'dark' ? 'rgba(0, 230, 255, 0.18)' : 'rgba(0, 127, 158, 0.14)');
      ctx.fillStyle = sweepGrad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, sweepAngle - sweepSpan, sweepAngle);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = palette.cyan;
      ctx.globalAlpha = isRunning ? 0.55 : 0.25;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(sweepAngle) * radius, cy + Math.sin(sweepAngle) * radius);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // 6. Planetary network constellation points
      for (const [lat, lon] of LAND_MASS_POINTS) {
        const r = rotatePoint(latLonToVec3(lat, lon, radius * 1.002), yaw, pitch);
        if (r.z < 0) continue;
        const pr = project(r);
        ctx.fillStyle = theme === 'dark' ? 'rgba(0, 230, 255, 0.38)' : 'rgba(35, 105, 207, 0.36)';
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 1.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 7. Curved 3D transmission arcs and endpoints for active routes
      const hitTargets: Array<{ x: number; y: number; route: CrawlerTopologyRoute }> = [];

      const arcPointAt = (conn: RadarConnection, t: number) => {
        const p0 = latLonToVec3(conn.srcLat, conn.srcLon, radius * 1.01);
        const p2 = latLonToVec3(conn.dstLat, conn.dstLon, radius * 1.01);
        const midX = (p0.x + p2.x) * 0.5;
        const midY = (p0.y + p2.y) * 0.5;
        const midZ = (p0.z + p2.z) * 0.5;
        const midLen = Math.hypot(midX, midY, midZ) || 1;
        const chordDist = Math.hypot(p2.x - p0.x, p2.y - p0.y, p2.z - p0.z);
        const archHeight = radius * 1.12 + chordDist * 0.36;
        const ctrl = {
          x: (midX / midLen) * archHeight,
          y: (midY / midLen) * archHeight,
          z: (midZ / midLen) * archHeight,
        };
        const inv = 1 - t;
        const world = {
          x: inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x,
          y: inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y,
          z: inv * inv * p0.z + 2 * inv * t * ctrl.z + t * t * p2.z,
        };
        const rot = rotatePoint(world, yaw, pitch);
        return { rot, screen: project(rot) };
      };

      connections.forEach((conn) => {
        const isSel = conn.route.id === selectedRouteId || highlightedRouteIds?.has(conn.route.id);
        const steps = 24;
        ctx.save();
        ctx.strokeStyle = conn.color;
        ctx.lineWidth = isSel ? 2.2 : 1.15;
        for (let s = 0; s < steps; s++) {
          const a = arcPointAt(conn, s / steps);
          const b = arcPointAt(conn, (s + 1) / steps);
          const visible = a.rot.z > -radius * 0.2 || b.rot.z > -radius * 0.2;
          ctx.globalAlpha = visible ? (isSel ? 0.92 : 0.48) : 0.1;
          ctx.beginPath();
          ctx.moveTo(a.screen.x, a.screen.y);
          ctx.lineTo(b.screen.x, b.screen.y);
          ctx.stroke();
        }

        // Source & Destination glowing nodes
        const dst = arcPointAt(conn, 1);
        if (dst.rot.z > -radius * 0.35) {
          hitTargets.push({ x: dst.screen.x, y: dst.screen.y, route: conn.route });
          ctx.globalAlpha = dst.rot.z > 0 ? 0.95 : 0.35;
          ctx.fillStyle = conn.color;
          ctx.beginPath();
          ctx.arc(dst.screen.x, dst.screen.y, isSel ? 4.8 : 3.1, 0, Math.PI * 2);
          ctx.fill();

          if (isSel) {
            ctx.strokeStyle = palette.gold;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(dst.screen.x, dst.screen.y, 8.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      });

      // 8. Multiple simultaneously travelling light packets
      if (!effectivePaused) {
        packetsRef.current.forEach((pkt) => {
          pkt.t = (pkt.t + dt * pkt.speed * speedMultiplier) % 1;
        });
      }

      packetsRef.current.forEach((pkt) => {
        const conn = connections[pkt.connectionIdx];
        if (!conn) return;
        const pos = arcPointAt(conn, pkt.t);
        if (pos.rot.z < -radius * 0.25) return;

        const prevPos = arcPointAt(conn, Math.max(0, pkt.t - 0.055));
        const frontAlpha = pos.rot.z > 0 ? pkt.brightness : pkt.brightness * 0.32;

        ctx.save();
        // Luminous tail
        ctx.strokeStyle = conn.color;
        ctx.globalAlpha = frontAlpha * 0.65;
        ctx.lineWidth = Math.max(1.2, pkt.size * 0.75);
        ctx.beginPath();
        ctx.moveTo(prevPos.screen.x, prevPos.screen.y);
        ctx.lineTo(pos.screen.x, pos.screen.y);
        ctx.stroke();

        // Packet head glow
        ctx.globalAlpha = frontAlpha * 0.35;
        ctx.fillStyle = conn.color;
        ctx.beginPath();
        ctx.arc(pos.screen.x, pos.screen.y, pkt.size * 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Bright core
        ctx.globalAlpha = Math.min(1, frontAlpha + 0.15);
        ctx.fillStyle = theme === 'dark' ? '#EAF4FF' : conn.color;
        ctx.beginPath();
        ctx.arc(pos.screen.x, pos.screen.y, pkt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      screenTargetsRef.current = hitTargets;
      ctx.restore();

      animFrame = window.requestAnimationFrame(renderFrame);
    };

    animFrame = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(animFrame);
    };
  }, [connections, effectivePaused, speedMultiplier, zoom, isRunning, selectedRouteId, highlightedRouteIds, palette, theme]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { dragging: true, lastX: e.clientX, lastY: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    rotationRef.current.yaw += dx * 0.008;
    rotationRef.current.pitch = Math.max(-1.1, Math.min(1.1, rotationRef.current.pitch + dy * 0.008));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const moved = Math.abs(e.clientX - dragRef.current.lastX) + Math.abs(e.clientY - dragRef.current.lastY);
    dragRef.current.dragging = false;
    if (moved < 6 && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      let closest: { dist: number; route: CrawlerTopologyRoute } | null = null;
      for (const target of screenTargetsRef.current) {
        const d = Math.hypot(target.x - px, target.y - py);
        if (d < 16 && (!closest || d < closest.dist)) {
          closest = { dist: d, route: target.route };
        }
      }
      if (closest) {
        onSelectRoute(closest.route);
      }
    }
  };

  const packetsInTransit = effectivePaused ? 0 : packetsRef.current.length || connections.length * 2;
  const selectedRoute = telemetry.routes.find((r) => r.id === selectedRouteId) ?? null;

  return (
    <section
      ref={containerRef}
      aria-label="Spherical Earth Crawler Radar"
      className="glass-card rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-[var(--accent-cyan)]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              SEONEXA Planetary Crawler Radar
            </h3>
            <span
              className="rounded-full border px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider"
              style={{
                borderColor: isRunning ? palette.green : palette.border,
                color: isRunning ? palette.green : palette.textSecondary,
                backgroundColor: isRunning ? 'rgba(50,229,160,0.1)' : 'var(--bg-surface-secondary)',
              }}
            >
              {isRunning ? 'Live Scan Active' : connections.length > 0 ? 'Telemetry Ready' : 'Idle'}
            </span>
          </div>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Real crawler routes projected onto spherical topology coordinates. Drag to orbit or click any endpoint node to inspect its route.
          </p>
        </div>

        {/* Radar Controls */}
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Earth radar controls">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Resume radar animation' : 'Pause radar animation'}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-secondary)',
              color: 'var(--text-primary)',
            }}
          >
            {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
            {paused ? 'Resume' : 'Pause'}
          </button>

          {([0.5, 1, 2] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setSpeedMultiplier(spd)}
              aria-pressed={speedMultiplier === spd}
              className="rounded-lg border px-2 py-1.5 font-mono text-[11px] transition"
              style={{
                borderColor: speedMultiplier === spd ? palette.cyan : 'var(--border-subtle)',
                color: speedMultiplier === spd ? palette.cyan : 'var(--text-secondary)',
                backgroundColor: speedMultiplier === spd ? 'rgba(0,230,255,0.1)' : 'var(--bg-surface-secondary)',
              }}
            >
              {spd}x
            </button>
          ))}

          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
            aria-label="Zoom in radar"
            className="rounded-lg border p-1.5 transition"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
            aria-label="Zoom out radar"
            className="rounded-lg border p-1.5 transition"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              rotationRef.current = { yaw: 0.35, pitch: 0.28 };
              setZoom(1);
            }}
            aria-label="Reset radar view"
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs transition"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* 3D Spherical Canvas */}
        <div
          className="relative lg:col-span-2 rounded-xl border overflow-hidden min-h-[340px]"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: theme === 'dark' ? '#050A15' : '#EAF1FA',
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              dragRef.current.dragging = false;
            }}
            className="h-[340px] sm:h-[380px] w-full cursor-grab active:cursor-grabbing block touch-none"
            role="img"
            aria-label={`Interactive 3D spherical Earth radar visualizing ${connections.length} crawler transmission paths`}
          />

          {connections.length === 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
              <div
                className="rounded-lg border px-3 py-1.5 text-xs backdrop-blur-md"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-glass)',
                  color: 'var(--text-secondary)',
                }}
              >
                {isRunning
                  ? 'Awaiting first discovered routes from backend crawler...'
                  : 'No link routes recorded in this audit session.'}
              </div>
            </div>
          )}

          {/* Legend */}
          <div
            className="absolute top-3 left-3 flex flex-wrap items-center gap-2.5 rounded-lg border px-2.5 py-1 text-[10px] backdrop-blur-md"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-glass)',
              color: 'var(--text-secondary)',
            }}
          >
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.cyan }} /> Internal
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.violet }} /> External
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.gold }} /> Redirect / Selected
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.red }} /> Error
            </span>
          </div>
        </div>

        {/* Radar Information Panel */}
        <div className="flex flex-col justify-between gap-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="glass-subcard rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Total URLs Discovered
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {telemetry.summary.totalDiscovered}
              </div>
            </div>
            <div className="glass-subcard rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Active Radar Routes
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.cyan }}>
                {connections.length}
                <span className="ml-1 text-[11px] font-normal" style={{ color: 'var(--text-secondary)' }}>
                  / {telemetry.summary.routeCount}
                </span>
              </div>
            </div>
            <div className="glass-subcard rounded-xl p-3">
              <div className="text-[11px] flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                <Zap className="h-3 w-3" style={{ color: palette.cyan }} aria-hidden="true" />
                Packets in Transit
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.blue }}>
                {packetsInTransit}
              </div>
            </div>
            <div className="glass-subcard rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Successful (2xx)
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.green }}>
                {telemetry.summary.successfulCount}
              </div>
            </div>
            <div className="glass-subcard rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Redirected (3xx)
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.gold }}>
                {telemetry.summary.redirectedCount}
              </div>
            </div>
            <div className="glass-subcard rounded-xl p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Failed Requests
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.red }}>
                {telemetry.summary.failedCount}
              </div>
            </div>
          </div>

          <div className="glass-subcard rounded-xl p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                <Compass className="h-3.5 w-3.5" style={{ color: palette.violet }} aria-hidden="true" />
                Selected Connection
              </span>
              <span className="font-mono text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {telemetry.status.toUpperCase()}
              </span>
            </div>

            {selectedRoute ? (
              <div className="space-y-1">
                <div className="font-mono text-[11px] truncate" style={{ color: palette.cyan }}>
                  {selectedRoute.sourceLabel} → {selectedRoute.destinationLabel}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <span>Status: {selectedRoute.httpStatus ?? 'Pending'}</span>
                  <span>· Depth: {selectedRoute.crawlDepth}</span>
                  {selectedRoute.responseTimeMs !== null && <span>· {selectedRoute.responseTimeMs} ms</span>}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                Click a node on the globe or a route below to highlight its transmission path.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
