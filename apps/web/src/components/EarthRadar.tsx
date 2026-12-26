'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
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
import {
  buildDottedEarthBuffers,
  buildGeodesicConstellation,
  createFresnelRimMesh,
  createHologramDotsMaterial,
  latLonToVector3,
} from '@/lib/threeEarth';

interface EarthRadarProps {
  telemetry: AuditTelemetryResponse;
  isRunning: boolean;
  selectedRouteId: string | null;
  onSelectRoute: (route: CrawlerTopologyRoute) => void;
  highlightedRouteIds?: Set<string>;
  compactView?: boolean;
}

const MAX_ACTIVE_ARCS = 32;

export function EarthRadar({
  telemetry,
  isRunning,
  selectedRouteId,
  onSelectRoute,
  highlightedRouteIds,
  compactView = false,
}: EarthRadarProps) {
  const { palette, theme, prefersReducedMotion } = useTheme();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<0.5 | 1 | 2>(1);
  const [zoom, setZoom] = useState(1);
  const [resetSeed, setResetSeed] = useState(0);

  const nodeMap = useMemo(() => {
    const map = new Map<string, { crawlDepth: number; isHome: boolean }>();
    for (const n of telemetry.nodes) {
      map.set(n.url, { crawlDepth: n.crawlDepth, isHome: n.pageType === 'homepage' || n.crawlDepth === 0 });
    }
    return map;
  }, [telemetry.nodes]);

  const connections = useMemo(() => {
    const prioritized = [...telemetry.routes].sort((a, b) => {
      if (a.id === selectedRouteId) return -1;
      if (b.id === selectedRouteId) return 1;
      const aHigh = highlightedRouteIds?.has(a.id) ? 1 : 0;
      const bHigh = highlightedRouteIds?.has(b.id) ? 1 : 0;
      return bHigh - aHigh;
    });

    return prioritized.slice(0, MAX_ACTIVE_ARCS).map((route, idx) => {
      const srcMeta = nodeMap.get(route.sourceUrl);
      const dstMeta = nodeMap.get(route.destinationUrl);
      const src = urlToSphereCoord(route.sourceUrl, srcMeta?.crawlDepth ?? route.crawlDepth, srcMeta?.isHome ?? route.crawlDepth <= 1);
      const dst = urlToSphereCoord(route.destinationUrl, dstMeta?.crawlDepth ?? route.crawlDepth, dstMeta?.isHome ?? false);

      const isSelected = route.id === selectedRouteId || highlightedRouteIds?.has(route.id);
      const colorHex = isSelected
        ? 0xffaa35
        : route.state === 'error'
          ? 0xff4d65
          : route.state === 'redirect'
            ? 0xffaa35
            : !route.isInternal
              ? 0x8657ff
              : idx % 3 === 0
                ? 0x168bff
                : 0x00d9ff;

      return {
        route,
        srcLat: src.latDeg,
        srcLon: src.lonDeg,
        dstLat: dst.latDeg,
        dstLon: dst.lonDeg,
        colorHex,
      };
    });
  }, [telemetry.routes, nodeMap, selectedRouteId, highlightedRouteIds]);

  const effectivePaused = paused || prefersReducedMotion;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const darkMode = theme === 'dark';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(300, container.clientWidth);
    const height = Math.max(320, container.clientHeight);

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.08, 4.85 / zoom);

    const masterGroup = new THREE.Group();
    scene.add(masterGroup);

    const sphereRadius = 1.18;

    // 1. Dark Deep-Teal Translucent Ocean Core
    const coreGeo = new THREE.SphereGeometry(sphereRadius * 0.992, 64, 64);
    const coreMat = new THREE.MeshBasicMaterial({
      color: darkMode ? 0x020c14 : 0xe0f0fc,
      transparent: true,
      opacity: darkMode ? 0.68 : 0.72,
      depthWrite: false,
    });
    masterGroup.add(new THREE.Mesh(coreGeo, coreMat));

    // 2. Crisp Tight FrontSide Fresnel Cyan Rim
    const rimMesh = createFresnelRimMesh(sphereRadius, darkMode ? 0x00eeff : 0x007f9e, darkMode ? 1.05 : 0.62);
    masterGroup.add(rimMesh);

    const limbGeo = new THREE.RingGeometry(sphereRadius * 0.995, sphereRadius * 1.008, 128);
    const limbMat = new THREE.MeshBasicMaterial({
      color: darkMode ? 0x00eaff : 0x007f9e,
      transparent: true,
      opacity: darkMode ? 0.5 : 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(limbGeo, limbMat));

    // 3. Rotating Halftone Dotted Continents + Coastal Dotted Outlines + Live Crawler Arcs
    const globeSpinGroup = new THREE.Group();
    masterGroup.add(globeSpinGroup);

    const { landPositions, coastPositions, oceanPositions } = buildDottedEarthBuffers(sphereRadius);
    const oceanGeo = new THREE.BufferGeometry();
    oceanGeo.setAttribute('position', new THREE.BufferAttribute(oceanPositions, 3));
    const oceanMat = createHologramDotsMaterial(darkMode ? 0x0099b8 : 0x4b8ec2, 2.2, darkMode ? 0.16 : 0.14, 0.04, dpr);
    globeSpinGroup.add(new THREE.Points(oceanGeo, oceanMat));

    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute('position', new THREE.BufferAttribute(landPositions, 3));
    const landMat = createHologramDotsMaterial(darkMode ? 0x00e8ff : 0x007f9e, 3.3, darkMode ? 0.88 : 0.84, 0.12, dpr);
    globeSpinGroup.add(new THREE.Points(landGeo, landMat));

    const coastGeo = new THREE.BufferGeometry();
    coastGeo.setAttribute('position', new THREE.BufferAttribute(coastPositions, 3));
    const coastMat = createHologramDotsMaterial(darkMode ? 0x5dfbff : 0x168bff, 3.9, darkMode ? 0.98 : 0.9, 0.16, dpr);
    globeSpinGroup.add(new THREE.Points(coastGeo, coastMat));

    // 4. External Geodesic Constellation Cage
    const { group: cageGroup, edgeSegments, packets: cagePackets } = buildGeodesicConstellation(
      sphereRadius,
      darkMode ? 0xe0fcff : 0x1d63d8,
      darkMode ? 0x5be8ff : 0x007f9e,
      darkMode,
    );
    masterGroup.add(cageGroup);

    // 5. Real Audited Route Arcs & Travelling Telemetry Packets attached to Globe
    const curves: Array<{ curve: THREE.QuadraticBezierCurve3; route: CrawlerTopologyRoute }> = [];
    const clickableEndpoints: Array<{ mesh: THREE.Mesh; route: CrawlerTopologyRoute }> = [];
    const routePackets: Array<{ mesh: THREE.Mesh; curveIdx: number; speed: number; offset: number }> = [];

    connections.forEach((conn, idx) => {
      const vSrc = latLonToVector3(conn.srcLat, conn.srcLon, sphereRadius * 1.015);
      const vDst = latLonToVector3(conn.dstLat, conn.dstLon, sphereRadius * 1.015);
      const mid = vSrc.clone().add(vDst).multiplyScalar(0.5);
      const dist = vSrc.distanceTo(vDst);
      mid.normalize().multiplyScalar(sphereRadius * (1.16 + Math.min(0.32, dist * 0.14)));

      const curve = new THREE.QuadraticBezierCurve3(vSrc, mid, vDst);
      const pts = curve.getPoints(36);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: conn.colorHex,
        transparent: true,
        opacity: conn.route.id === selectedRouteId ? 1 : 0.78,
      });
      globeSpinGroup.add(new THREE.Line(lineGeo, lineMat));

      const endGeo = new THREE.SphereGeometry(conn.route.id === selectedRouteId ? 0.044 : 0.028, 10, 10);
      const endMat = new THREE.MeshBasicMaterial({ color: conn.colorHex });
      const endMesh = new THREE.Mesh(endGeo, endMat);
      endMesh.position.copy(vDst);
      globeSpinGroup.add(endMesh);
      clickableEndpoints.push({ mesh: endMesh, route: conn.route });

      const curveIdx = curves.length;
      curves.push({ curve, route: conn.route });

      const packetCount = conn.route.id === selectedRouteId ? 3 : 2;
      for (let p = 0; p < packetCount; p++) {
        const pGeo = new THREE.SphereGeometry(0.024, 8, 8);
        const pMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
        const pMesh = new THREE.Mesh(pGeo, pMat);
        globeSpinGroup.add(pMesh);
        routePackets.push({
          mesh: pMesh,
          curveIdx,
          speed: 0.25 + ((idx + p) % 4) * 0.07,
          offset: (p / packetCount + idx * 0.13) % 1,
        });
      }
    });

    globeSpinGroup.rotation.set(0.2, -3.65, 0.04);

    // Drag to orbit + click endpoint raycasting
    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let moved = 0;
    let lastX = 0;
    let lastY = 0;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      dom.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      moved += Math.abs(dx) + Math.abs(dy);
      lastX = e.clientX;
      lastY = e.clientY;
      globeSpinGroup.rotation.y += dx * 0.008;
      cageGroup.rotation.y += dx * 0.005;
      masterGroup.rotation.x = Math.max(-0.9, Math.min(0.9, masterGroup.rotation.x + dy * 0.006));
    };
    const onUp = (e: PointerEvent) => {
      const wasClick = moved < 6;
      dragging = false;
      dom.style.cursor = 'grab';
      if (wasClick && clickableEndpoints.length > 0) {
        const rect = dom.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(clickableEndpoints.map((c) => c.mesh));
        if (hits[0]) {
          const matched = clickableEndpoints.find((c) => c.mesh === hits[0]!.object);
          if (matched) onSelectRoute(matched.route);
        }
      }
    };

    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const onResize = () => {
      if (!container || !renderer) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(320, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const renderLoop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!effectivePaused) {
        if (!dragging) {
          globeSpinGroup.rotation.y += dt * 0.14 * speedMultiplier;
          cageGroup.rotation.y += dt * 0.08 * speedMultiplier;
        }
        elapsed += dt * speedMultiplier;
      }

      for (const p of cagePackets) {
        const seg = edgeSegments[p.segIdx];
        if (seg) {
          const t = (elapsed * p.speed + p.offset) % 1;
          p.mesh.position.lerpVectors(seg[0], seg[1], t);
        }
      }

      for (const p of routePackets) {
        const t = (elapsed * p.speed + p.offset) % 1;
        const pos = curves[p.curveIdx]?.curve.getPoint(t);
        if (pos) p.mesh.position.copy(pos);
      }

      renderer?.render(scene, camera);
      raf = requestAnimationFrame(renderLoop);
    };
    raf = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(raf);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('resize', onResize);
      coreGeo.dispose();
      coreMat.dispose();
      limbGeo.dispose();
      limbMat.dispose();
      oceanGeo.dispose();
      oceanMat.dispose();
      landGeo.dispose();
      landMat.dispose();
      coastGeo.dispose();
      coastMat.dispose();
      renderer?.dispose();
    };
  }, [connections, theme, zoom, effectivePaused, speedMultiplier, selectedRouteId, resetSeed, onSelectRoute]);

  const selectedRoute = telemetry.routes.find((r) => r.id === selectedRouteId) ?? null;

  return (
    <section aria-label="Spherical Earth Crawler Radar" className="seonexa-card rounded-2xl p-4 sm:p-5 space-y-3">
      {!compactView && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4" style={{ color: palette.cyan }} aria-hidden="true" />
              <h3 className="font-display text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                CERBOVANT Planetary Earth Radar
              </h3>
              <span
                className="rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase"
                style={{
                  borderColor: isRunning ? palette.green : 'var(--border-subtle)',
                  color: isRunning ? palette.green : 'var(--text-secondary)',
                }}
              >
                {isRunning ? 'Live Scan Active' : connections.length > 0 ? 'Telemetry Ready' : 'Idle'}
              </span>
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Drag to orbit the holographic dotted 3D Earth or click any destination endpoint to inspect its route.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Earth radar controls">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
            {([0.5, 1, 2] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setSpeedMultiplier(spd)}
                className="rounded-lg border px-2 py-1.5 font-mono text-[11px]"
                style={{
                  borderColor: speedMultiplier === spd ? palette.cyan : 'var(--border-subtle)',
                  color: speedMultiplier === spd ? palette.cyan : 'var(--text-secondary)',
                  backgroundColor: speedMultiplier === spd ? 'rgba(0,217,255,0.12)' : 'var(--bg-elevated)',
                }}
              >
                {spd}x
              </button>
            ))}
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
              aria-label="Zoom in Earth radar"
              className="rounded-lg border p-1.5"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
              aria-label="Zoom out Earth radar"
              className="rounded-lg border p-1.5"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setResetSeed((s) => s + 1);
              }}
              aria-label="Reset radar camera"
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>
      )}

      <div className={compactView ? 'grid grid-cols-1' : 'grid grid-cols-1 gap-4 lg:grid-cols-3'}>
        <div
          className={`relative ${compactView ? '' : 'lg:col-span-2'} rounded-xl border overflow-hidden min-h-[380px]`}
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: theme === 'dark' ? '#040B12' : '#EAF1FA' }}
        >
          <div ref={mountRef} className={`${compactView ? 'h-[410px]' : 'h-[380px]'} w-full`} />

          {/* Top-left Legend */}
          <div
            className="absolute top-3 left-3 flex flex-wrap items-center gap-2.5 rounded-lg border px-2.5 py-1 text-[10px] backdrop-blur-md"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-secondary)' }}
          >
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.cyan }} /> Internal</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.violet }} /> External</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.orange }} /> Redirect</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.red }} /> Error</span>
          </div>

          {compactView && (
            <div className="absolute top-3 right-3 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.45, +(z + 0.15).toFixed(2)))}
                aria-label="Zoom in radar"
                className="rounded-lg border p-1.5 backdrop-blur-md"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-primary)' }}
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                aria-label="Zoom out radar"
                className="rounded-lg border p-1.5 backdrop-blur-md"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-primary)' }}
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => { setZoom(1); setResetSeed((s) => s + 1); }}
                aria-label="Reset camera"
                className="rounded-lg border p-1.5 backdrop-blur-md"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-secondary)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {compactView && (
            <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2">
              <div
                className="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 backdrop-blur-xl"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)' }}
              >
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
                >
                  {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  {paused ? 'Resume' : 'Pause'}
                </button>
                {([0.5, 1, 2] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeedMultiplier(spd)}
                    className="rounded-lg border px-2 py-1 font-mono text-[11px]"
                    style={{
                      borderColor: speedMultiplier === spd ? palette.cyan : 'var(--border-subtle)',
                      color: speedMultiplier === spd ? palette.cyan : 'var(--text-secondary)',
                      backgroundColor: speedMultiplier === spd ? 'rgba(0,217,255,0.14)' : 'transparent',
                    }}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <div
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] backdrop-blur-xl"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-glass)', color: 'var(--text-secondary)' }}
              >
                <Activity className="h-3 w-3" style={{ color: palette.green }} />
                <span>Global Routes:</span>
                <strong style={{ color: 'var(--text-primary)' }}>{telemetry.summary.routeCount.toLocaleString()}</strong>
              </div>
            </div>
          )}
        </div>

        {!compactView && (
          <div className="flex flex-col justify-between gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="seonexa-subcard rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>URLs Discovered</div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {telemetry.summary.totalDiscovered.toLocaleString()}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Global Routes</div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.cyan }}>
                  {telemetry.summary.routeCount.toLocaleString()}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3">
                <div className="text-[11px] flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                  <Zap className="h-3 w-3" style={{ color: palette.cyan }} /> Active Packets
                </div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.blue }}>
                  {effectivePaused ? 0 : connections.length * 2 + 18}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Successful (2xx)</div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.green }}>
                  {telemetry.summary.successfulCount.toLocaleString()}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Redirected (3xx)</div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.orange }}>
                  {telemetry.summary.redirectedCount.toLocaleString()}
                </div>
              </div>
              <div className="seonexa-subcard rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Failed URLs</div>
                <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: palette.red }}>
                  {telemetry.summary.failedCount.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="seonexa-subcard rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
                  <Compass className="h-3.5 w-3.5" style={{ color: palette.violet }} />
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
                  <div className="flex flex-wrap gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <span>HTTP {selectedRoute.httpStatus ?? 'Pending'}</span>
                    <span>· Depth {selectedRoute.crawlDepth}</span>
                    {selectedRoute.responseTimeMs !== null && <span>· {selectedRoute.responseTimeMs} ms</span>}
                  </div>
                </div>
              ) : (
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Click a route endpoint on the 3D Earth sphere or a row in Route Telemetry to inspect.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
