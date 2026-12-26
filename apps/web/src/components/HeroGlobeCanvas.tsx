'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Bot, Move } from 'lucide-react';
import { useTheme } from '@/components/Providers';
import { buildAmbientStarfield, buildOrbitingDataArcs } from '@/lib/threeEarth';
import {
  buildAscendingGrowthStreams,
  buildFloatingDataCubes,
  buildRankingIndicatorLines,
  buildSeonexaBrandCore,
  buildTelemetryRings,
} from '@/lib/threeOrbitalCore';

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
    const cameraDistance = variant === 'hero' ? 5.9 : 5.5;
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.08, cameraDistance);

    // Controlled UnrealBloomPass in dark mode for metallic cyan (#00E5FF) & emerald (#00FF87) glow
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (darkMode) {
      try {
        const renderTarget = new THREE.WebGLRenderTarget(width * dpr, height * dpr, {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
        });
        composer = new EffectComposer(renderer, renderTarget);
        const renderPass = new RenderPass(scene, camera);
        renderPass.clearAlpha = 0;
        composer.addPass(renderPass);
        bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.36, 0.44);
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
      } catch {
        composer = null;
      }
    }

    // Studio & Cyber Lighting for volumetric metallic 'S' Brand Core
    const ambientLight = new THREE.AmbientLight(darkMode ? 0x1e3a5f : 0xcbe4f9, darkMode ? 1.4 : 1.8);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, darkMode ? 1.9 : 2.1);
    keyLight.position.set(3.5, 4.5, 5.0);
    scene.add(keyLight);

    const cyanRimLight = new THREE.PointLight(0x00e5ff, darkMode ? 4.5 : 2.2, 12);
    cyanRimLight.position.set(-2.5, 1.5, 2.5);
    scene.add(cyanRimLight);

    const emeraldRimLight = new THREE.PointLight(0x00ff87, darkMode ? 3.8 : 1.8, 12);
    emeraldRimLight.position.set(2.4, -1.8, 2.2);
    scene.add(emeraldRimLight);

    const masterGroup = new THREE.Group();
    if (variant === 'hero') {
      masterGroup.position.set(-0.04, 0.12, 0);
    }
    scene.add(masterGroup);

    // 1. Central Volumetric SEONEXA 'S' / Upward-Growth Brand Core
    const brandCore = buildSeonexaBrandCore(darkMode);
    masterGroup.add(brandCore.group);

    // 2. Multi-layered Tilted 3D Concentric Telemetry Rings, Radar Ticks & Orbit Nodes
    const telemetry = buildTelemetryRings(darkMode);
    masterGroup.add(telemetry.root);

    // 3. Small Floating Data Cubes
    const dataCubes = buildFloatingDataCubes(darkMode);
    masterGroup.add(dataCubes.group);

    // 4. Upward Ranking Indicator Lines
    const rankingLines = buildRankingIndicatorLines(darkMode);
    masterGroup.add(rankingLines.group);

    // 5. Ascending Growth Signal Streams
    const growthStreams = buildAscendingGrowthStreams(darkMode, dpr);
    masterGroup.add(growthStreams.points);

    // 6. Orbiting Satellite Particles & Data Arcs
    const { group: arcsGroup, orbiters } = buildOrbitingDataArcs(
      1.36,
      darkMode ? 0x008b99 : 0x0284c7,
      darkMode ? 0x00ff87 : 0x059669,
      darkMode,
    );
    masterGroup.add(arcsGroup);

    // 7. Deep-Space Micro-Particle Starfield
    const starfield = buildAmbientStarfield(
      1.32,
      darkMode ? 0x38bdf8 : 0x0284c7,
      darkMode,
      dpr,
    );
    scene.add(starfield.points);

    // Interactive Pointer Drag with Spring Inertia & Hover Tilt
    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    let velY = 0;
    let velX = 0;
    let hoverTargetX = 0;
    let hoverTargetY = 0;

    const onDown = (e: PointerEvent) => {
      dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      dom.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect();
      hoverTargetY = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 0.22;
      hoverTargetX = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 0.16;
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      velY = dx * 0.009;
      velX = dy * 0.007;
      masterGroup.rotation.y += velY;
      masterGroup.rotation.x = Math.max(-0.75, Math.min(0.75, masterGroup.rotation.x + velX));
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
      composer?.setSize(w, h);
      bloomPass?.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(container);

    let raf = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const animate = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      if (!prefersReducedMotion) {
        elapsed += dt;

        if (!dragRef.current.active) {
          // Smooth master rotation + mouse-orbit spring inertia
          masterGroup.rotation.y += dt * 0.18 + velY;
          masterGroup.rotation.x = Math.max(
            -0.75,
            Math.min(0.75, masterGroup.rotation.x + velX + (hoverTargetX - masterGroup.rotation.x) * 0.045),
          );
          masterGroup.rotation.y += (hoverTargetY - masterGroup.rotation.y * 0.02) * 0.015;

          velY *= 0.93;
          velX *= 0.92;
        }

        // Gentle breathing & levitation on the SEONEXA Brand Core
        brandCore.group.position.y = Math.sin(elapsed * 1.4) * 0.045;

        // Multi-layered concentric telemetry rings counter-rotate
        for (const ring of telemetry.rings) {
          ring.group.rotation.y += dt * ring.speedY;
          ring.group.rotation.z += dt * ring.speedZ;
        }

        // Orbit & tumble floating data cubes
        for (const cube of dataCubes.cubes) {
          const a = cube.angle + elapsed * cube.orbitSpeed;
          cube.mesh.position.set(
            Math.cos(a) * cube.baseRadius,
            cube.baseY + Math.sin(elapsed * 1.6 + cube.bobOffset) * 0.08,
            Math.sin(a) * cube.baseRadius,
          );
          cube.mesh.rotation.x += dt * 0.65;
          cube.mesh.rotation.y += dt * 0.85;
        }

        // Pulse upward ranking indicator bars
        for (const bar of rankingLines.bars) {
          bar.mesh.scale.y = bar.baseScaleY * (0.78 + 0.35 * Math.sin(elapsed * 2.2 + bar.phase));
        }

        // Ascend emerald & cyan growth signal particles
        const gPos = growthStreams.points.geometry.getAttribute('position') as THREE.BufferAttribute;
        const gArr = gPos.array as Float32Array;
        for (let i = 0; i < growthStreams.velocities.length; i++) {
          let y = gArr[i * 3 + 1]! + dt * growthStreams.velocities[i]!;
          if (y > 1.45) y = -1.45;
          gArr[i * 3 + 1] = y;
        }
        gPos.needsUpdate = true;

        // Ambient starfield drift
        starfield.points.rotation.y -= dt * 0.02;
      }

      for (const orb of orbiters) {
        const rawT = (((elapsed * orb.speed + orb.offset) % 1) + 1) % 1;
        orb.curve.getPointAt(Math.min(0.9999, rawT), orb.mesh.position);
      }

      if (composer) {
        composer.render();
      } else {
        renderer?.render(scene, camera);
      }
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
      resizeObserver?.disconnect();
      growthStreams.points.geometry.dispose();
      growthStreams.material.dispose();
      starfield.points.geometry.dispose();
      starfield.material.dispose();
      composer?.dispose();
      renderer?.dispose();
    };
  }, [theme, prefersReducedMotion, variant]);

  return (
    <div
      className={`relative flex items-center justify-center w-full ${
        variant === 'hero' ? 'h-[400px] sm:h-[480px] md:h-[540px] lg:h-[580px]' : 'h-[240px] sm:h-[270px]'
      }`}
    >
      {/* Rich dark-space radial backdrop in dark mode */}
      {theme === 'dark' && (
        <div
          className="pointer-events-none absolute inset-0 rounded-3xl"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(3,9,20,0.96) 0%, rgba(3,9,20,0.82) 56%, transparent 78%)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Subtle cyan/emerald ambient core aura */}
      <div
        className="pointer-events-none absolute inset-16 rounded-full blur-2xl opacity-25"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle, rgba(0,229,255,0.14) 0%, rgba(0,255,135,0.08) 45%, transparent 72%)'
              : 'radial-gradient(circle, rgba(2,132,199,0.12) 0%, rgba(5,150,105,0.08) 45%, transparent 72%)',
        }}
        aria-hidden="true"
      />

      {/* WebGL 3D Orbital Telemetry & Brand Core Mount */}
      <div
        ref={mountRef}
        className="relative z-10 w-full h-full"
        role="img"
        aria-label="Interactive 3D SEONEXA Orbital Telemetry and Brand Core visualization"
      />

      {/* Bottom UI Bar: "Move pointer to orbit" */}
      {variant === 'hero' && (
        <div
          className="seonexa-subcard pointer-events-none absolute bottom-3 left-3 sm:left-4 z-20 inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-mono tracking-wide backdrop-blur-md"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <Move className="h-3.5 w-3.5" style={{ color: palette.cyan }} aria-hidden="true" />
          <span>Move pointer to orbit</span>
        </div>
      )}

      {variant === 'hero' && (
        <div
          className="seonexa-card pointer-events-none absolute bottom-2 right-2 sm:bottom-3 sm:right-4 z-20 flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl"
          style={{ borderColor: 'var(--border-strong)' }}
        >
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{
              borderColor: 'rgba(0,217,255,0.4)',
              background: 'linear-gradient(135deg, rgba(0,229,255,0.18), rgba(0,255,135,0.16))',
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
