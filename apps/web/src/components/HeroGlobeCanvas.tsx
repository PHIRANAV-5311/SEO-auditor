'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Bot } from 'lucide-react';
import { useTheme } from '@/components/Providers';
import {
  buildDottedEarthBuffers,
  buildGeodesicConstellation,
  createFresnelRimMesh,
  createHologramDotsMaterial,
} from '@/lib/threeEarth';

export function HeroGlobeCanvas({
  variant = 'hero',
}: {
  variant?: 'hero' | 'pedestal';
}) {
  const { palette, theme, prefersReducedMotion } = useTheme();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const darkMode = theme === 'dark';
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(280, container.clientWidth);
    const height = Math.max(260, container.clientHeight);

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
    // Slightly farther camera gives full clearance for outer constellation vertices top/bottom
    camera.position.set(0, 0.04, variant === 'hero' ? 4.85 : 4.65);

    const masterGroup = new THREE.Group();
    scene.add(masterGroup);

    const sphereRadius = 1.18;

    // 1. Dark Deep-Teal Translucent Ocean Core (center stays dark & high-contrast!)
    const coreGeo = new THREE.SphereGeometry(sphereRadius * 0.992, 64, 64);
    const coreMat = new THREE.MeshBasicMaterial({
      color: darkMode ? 0x020c14 : 0xe0f0fc,
      transparent: true,
      opacity: darkMode ? 0.68 : 0.72,
      depthWrite: false,
    });
    masterGroup.add(new THREE.Mesh(coreGeo, coreMat));

    // 2. Crisp Tight FrontSide Fresnel Cyan Rim (no center washout!)
    const rimMesh = createFresnelRimMesh(
      sphereRadius,
      darkMode ? 0x00eeff : 0x007f9e,
      darkMode ? 1.05 : 0.65,
    );
    masterGroup.add(rimMesh);

    // Subtle crisp hairline sphere limb ring facing camera
    const limbGeo = new THREE.RingGeometry(sphereRadius * 0.995, sphereRadius * 1.008, 128);
    const limbMat = new THREE.MeshBasicMaterial({
      color: darkMode ? 0x00eaff : 0x007f9e,
      transparent: true,
      opacity: darkMode ? 0.52 : 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    scene.add(new THREE.Mesh(limbGeo, limbMat));

    // 3. Rotating Halftone Dotted Continents + Coastal Dotted Outlines + Sparse Ocean Grid
    const globeSpinGroup = new THREE.Group();
    masterGroup.add(globeSpinGroup);

    const { landPositions, coastPositions, oceanPositions } = buildDottedEarthBuffers(sphereRadius);

    const oceanGeo = new THREE.BufferGeometry();
    oceanGeo.setAttribute('position', new THREE.BufferAttribute(oceanPositions, 3));
    const oceanMat = createHologramDotsMaterial(
      darkMode ? 0x0099b8 : 0x4b8ec2,
      2.2,
      darkMode ? 0.16 : 0.14,
      0.04,
      dpr,
    );
    globeSpinGroup.add(new THREE.Points(oceanGeo, oceanMat));

    const landGeo = new THREE.BufferGeometry();
    landGeo.setAttribute('position', new THREE.BufferAttribute(landPositions, 3));
    const landMat = createHologramDotsMaterial(
      darkMode ? 0x00e8ff : 0x007f9e,
      3.4,
      darkMode ? 0.88 : 0.84,
      darkMode ? 0.12 : 0.10,
      dpr,
    );
    globeSpinGroup.add(new THREE.Points(landGeo, landMat));

    const coastGeo = new THREE.BufferGeometry();
    coastGeo.setAttribute('position', new THREE.BufferAttribute(coastPositions, 3));
    const coastMat = createHologramDotsMaterial(
      darkMode ? 0x5dfbff : 0x168bff,
      4.0,
      darkMode ? 0.98 : 0.9,
      darkMode ? 0.16 : 0.12,
      dpr,
    );
    globeSpinGroup.add(new THREE.Points(coastGeo, coastMat));

    // Start showing SE Asia / India / Australia hemisphere facing viewer cleanly
    globeSpinGroup.rotation.set(0.16, -3.72, 0.04);

    // 4. Delicate External Geodesic Network Cage
    const { group: cageGroup, edgeSegments, packets } = buildGeodesicConstellation(
      sphereRadius,
      darkMode ? 0xd8fcff : 0x1d63d8,
      darkMode ? 0x52e0ff : 0x007f9e,
      darkMode,
    );
    masterGroup.add(cageGroup);

    // Interactive Pointer Drag
    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    const onDown = (e: PointerEvent) => {
      dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      dom.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      globeSpinGroup.rotation.y += dx * 0.007;
      cageGroup.rotation.y += dx * 0.005;
      masterGroup.rotation.x = Math.max(-0.75, Math.min(0.75, masterGroup.rotation.x + dy * 0.005));
    };
    const onUp = () => {
      dragRef.current.active = false;
      dom.style.cursor = 'grab';
    };
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const onResize = () => {
      if (!container || !renderer) return;
      const w = Math.max(280, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!prefersReducedMotion) {
        if (!dragRef.current.active) {
          globeSpinGroup.rotation.y += dt * 0.16;
          cageGroup.rotation.y += dt * 0.09;
          cageGroup.rotation.x = Math.sin(elapsed * 0.25) * 0.08;
        }
        elapsed += dt;
      }

      for (const p of packets) {
        const seg = edgeSegments[p.segIdx];
        if (!seg) continue;
        const t = (elapsed * p.speed + p.offset) % 1;
        p.mesh.position.lerpVectors(seg[0], seg[1], t);
      }

      renderer?.render(scene, camera);
      if (!prefersReducedMotion) {
        raf = requestAnimationFrame(animate);
      }
    };

    raf = requestAnimationFrame(animate);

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
  }, [theme, prefersReducedMotion, variant]);

  return (
    <div
      className={`relative flex items-center justify-center w-full ${
        variant === 'hero' ? 'h-[400px] sm:h-[480px] md:h-[540px] lg:h-[580px]' : 'h-[240px] sm:h-[270px]'
      }`}
    >
      {/* Ring Halo Aura only around exterior perimeter (leaves interior deep-space dark!) */}
      <div
        className="pointer-events-none absolute inset-12 rounded-full blur-2xl opacity-55"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle, rgba(2,12,20,0) 42%, rgba(0,225,255,0.22) 60%, transparent 74%)'
              : 'radial-gradient(circle, transparent 42%, rgba(0,127,158,0.16) 60%, transparent 74%)',
        }}
        aria-hidden="true"
      />

      {/* WebGL Holographic Earth Mount */}
      <div
        ref={mountRef}
        className="relative z-10 w-full h-full"
        role="img"
        aria-label="Animated halftone dotted 3D Earth sphere with geodesic network constellation"
      />

      {variant === 'hero' && (
        <div
          className="seonexa-card pointer-events-none absolute bottom-10 right-3 sm:right-6 z-20 flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{
              borderColor: 'rgba(0,217,255,0.4)',
              background: 'linear-gradient(135deg, rgba(0,217,255,0.2), rgba(22,139,255,0.2))',
              color: palette.cyan,
            }}
          >
            <Bot className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="text-left">
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Be Ready for
            </div>
            <div className="font-display text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              AI Search
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
