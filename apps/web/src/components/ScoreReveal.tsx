'use client';

import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart2,
  Calculator,
  CheckCircle2,
  Cpu,
  FastForward,
  Flag,
  Globe,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { CrawlCoverageSummary } from '@seo-auditor/shared';
import { useTheme } from '@/components/Providers';
import { HeroGlobeCanvas } from '@/components/HeroGlobeCanvas';
import { BrandLogo } from '@/components/SeonexaLogo';

interface ScoreRevealProps {
  auditStatus: string;
  currentStage?: string;
  seoHealthScore: number | null;
  measurementCoverage: number;
  scoreStatus: string;
  suppressedReason: string | null;
  rubricVersion: string;
  coverage: CrawlCoverageSummary | null;
  liveDiscovered?: number;
  liveFetched?: number;
  onViewDetails?: () => void;
}

const STEPS = [
  { key: 1, title: 'Initializing', icon: Globe },
  { key: 2, title: 'Analyzing Structure', icon: Cpu },
  { key: 3, title: 'Evaluating Signals', icon: BarChart2 },
  { key: 4, title: 'Calculating Score', icon: Calculator },
  { key: 5, title: 'Audit Complete', icon: Flag },
] as const;

export function ScoreReveal({
  auditStatus,
  currentStage,
  seoHealthScore,
  measurementCoverage,
  scoreStatus,
  suppressedReason,
  rubricVersion,
  coverage,
  liveDiscovered,
  liveFetched,
  onViewDetails,
}: ScoreRevealProps) {
  const { palette, prefersReducedMotion, theme } = useTheme();
  const isCompleted = auditStatus === 'completed';

  const [stage, setStage] = useState<1 | 2 | 3 | 4 | 5>(
    isCompleted && prefersReducedMotion ? 5 : 1,
  );
  const [paused, setPaused] = useState(false);
  const [animatedScore, setAnimatedScore] = useState<number | null>(
    prefersReducedMotion ? seoHealthScore : seoHealthScore !== null ? 0 : null,
  );

  // Sync live backend stage cleanly while running
  useEffect(() => {
    if (isCompleted) return;
    if (currentStage === 'scoring' || currentStage === 'generating_report') setStage(4);
    else if (currentStage === 'analyzing') setStage(3);
    else if (currentStage === 'crawling' || currentStage === 'rendering') setStage(2);
    else setStage(1);
  }, [isCompleted, currentStage]);

  useEffect(() => {
    if (prefersReducedMotion && isCompleted) {
      setStage(5);
      setAnimatedScore(seoHealthScore);
    }
  }, [prefersReducedMotion, isCompleted, seoHealthScore]);

  useEffect(() => {
    if (!isCompleted || paused || prefersReducedMotion) return;
    if (stage === 1) {
      const t = setTimeout(() => setStage(2), 550);
      return () => clearTimeout(t);
    }
    if (stage === 2) {
      const t = setTimeout(() => setStage(3), 600);
      return () => clearTimeout(t);
    }
    if (stage === 3) {
      const t = setTimeout(() => setStage(4), 600);
      return () => clearTimeout(t);
    }
    if (stage === 4) {
      if (seoHealthScore === null) {
        const t = setTimeout(() => {
          setAnimatedScore(null);
          setStage(5);
        }, 450);
        return () => clearTimeout(t);
      }
      const start = performance.now();
      const duration = 850;
      let raf = 0;
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        setAnimatedScore(Math.round(seoHealthScore * eased));
        if (p < 1) raf = requestAnimationFrame(tick);
        else {
          setAnimatedScore(seoHealthScore);
          setStage(5);
        }
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
  }, [isCompleted, paused, prefersReducedMotion, stage, seoHealthScore]);

  const handleReplay = () => {
    if (prefersReducedMotion) {
      setStage(5);
      setAnimatedScore(seoHealthScore);
      return;
    }
    setPaused(false);
    setAnimatedScore(seoHealthScore !== null ? 0 : null);
    setStage(1);
  };

  const handleSkip = () => {
    setPaused(false);
    setAnimatedScore(seoHealthScore);
    setStage(5);
  };

  const crawledCount = coverage?.fetchedCount ?? liveFetched ?? 0;
  const discoveredCount = coverage?.totalDiscovered ?? liveDiscovered ?? 0;
  const crawlPct =
    coverage?.coveragePercentage ??
    (discoveredCount > 0 ? Math.min(100, Math.round((crawledCount / discoveredCount) * 100)) : 0);

  return (
    <section
      aria-label="CERBOVANT Intelligence Core"
      className="seonexa-card relative overflow-hidden rounded-2xl p-6 space-y-6"
      style={{
        background:
          theme === 'dark'
            ? 'radial-gradient(ellipse at 50% 66%, rgba(42, 157, 237, 0.14) 0%, rgba(26, 51, 68, 0.92) 50%, #01122D 100%)'
            : 'radial-gradient(ellipse at 50% 66%, rgba(42, 157, 237, 0.08) 0%, #FFFFFF 55%, #F4F6F8 100%)',
      }}
    >
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandLogo compact />
          <span
            className="hidden sm:inline-block rounded-md border px-2 py-0.5 font-mono text-[10px]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            RUBRIC v{rubricVersion}
          </span>
        </div>

        <span
          className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-semibold"
          style={{
            borderColor: stage === 5 && isCompleted ? palette.green : palette.cyan,
            color: stage === 5 && isCompleted ? palette.green : palette.cyan,
            backgroundColor: theme === 'dark' ? 'rgba(5, 10, 21, 0.65)' : 'var(--bg-elevated)',
          }}
        >
          <span
            className={`h-2 w-2 rounded-full ${isCompleted && stage === 5 ? '' : 'animate-pulse'}`}
            style={{ backgroundColor: stage === 5 && isCompleted ? palette.green : palette.cyan }}
          />
          {stage === 5 && isCompleted ? 'Audit Complete' : 'Audit in Progress'}
        </span>
      </div>

      {/* Centered Headline (Panel 2) */}
      <div className="text-center space-y-1">
        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {stage === 5 && isCompleted ? 'Website Analysis Complete' : 'Analyzing Your Website...'}
        </h2>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {stage === 5 && isCompleted
            ? 'Measured SEO, performance, and AI search signals ready for inspection.'
            : 'Our AI engines are working hard to deliver deep insights'}
        </p>
      </div>

      {/* 5-Step Connected Horizontal Timeline */}
      <div className="mx-auto max-w-4xl">
        <div className="grid grid-cols-5 gap-2 items-start relative">
          {STEPS.map((st, idx) => {
            const Icon = st.icon;
            const done = stage > st.key || (stage === 5 && st.key === 5 && isCompleted);
            const active = stage === st.key && !(stage === 5 && isCompleted);
            const isVioletStep = st.key === 4;
            const nodeColor = done
              ? palette.green
              : active
                ? isVioletStep
                  ? palette.violet
                  : palette.cyan
                : palette.textSecondary;

            return (
              <div key={st.key} className="relative flex flex-col items-center text-center">
                {idx < STEPS.length - 1 && (
                  <div
                    className="hidden sm:block absolute top-6 left-[56%] w-[88%] h-[2px] rounded-full"
                    style={{
                      background:
                        stage > st.key
                          ? `linear-gradient(90deg, ${palette.cyan}, ${st.key === 3 ? palette.violet : palette.blue})`
                          : 'var(--border-subtle)',
                      boxShadow: stage > st.key ? '0 0 10px rgba(0, 217, 255, 0.5)' : 'none',
                    }}
                    aria-hidden="true"
                  />
                )}
                <div
                  className={`relative z-10 flex h-12 w-12 items-center justify-center rounded-full border-2 transition-all ${
                    active ? 'scale-105' : ''
                  }`}
                  style={{
                    borderColor: nodeColor,
                    backgroundColor: theme === 'dark' ? '#071426' : 'var(--bg-surface)',
                    color: nodeColor,
                    boxShadow: active
                      ? `0 0 24px ${isVioletStep ? 'rgba(134,87,255,0.55)' : 'rgba(0,217,255,0.55)'}`
                      : done
                        ? '0 0 14px rgba(22, 230, 160, 0.3)'
                        : 'none',
                  }}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="mt-2.5 text-[11px] sm:text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {st.title}
                </div>
                <div className="mt-0.5 text-[10px] font-mono inline-flex items-center gap-1" style={{ color: nodeColor }}>
                  {done ? (
                    <>
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" /> Complete
                    </>
                  ) : active ? (
                    'In Progress...'
                  ) : (
                    'Pending'
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Central Pedestal Stage: Left Crawling Pod <-- Conduit --> Earth Core + 3-Disc Pedestal <-- Conduit --> Right Processing Pod */}
      <div className="relative grid grid-cols-1 gap-5 lg:grid-cols-12 items-center pt-1">
        {/* Left Pod: Real Crawling Stats + Sparkline */}
        <div className="lg:col-span-3 seonexa-subcard relative rounded-2xl p-4 space-y-2 z-10">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Crawling</span>
            <Activity className="h-3.5 w-3.5" style={{ color: palette.cyan }} aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
              {crawledCount.toLocaleString()}
            </span>
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              pages
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono" style={{ color: palette.cyan }}>
            <span>({crawlPct}%)</span>
            <span>{discoveredCount.toLocaleString()} discovered</span>
          </div>
          <svg viewBox="0 0 180 42" className="w-full h-10 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="snxCrawlSpark" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={palette.cyan} stopOpacity="0.45" />
                <stop offset="100%" stopColor={palette.cyan} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d="M0,36 L26,31 L52,33 L78,24 L106,26 L136,14 L158,16 L180,7 L180,42 L0,42 Z" fill="url(#snxCrawlSpark)" />
            <polyline points="0,36 26,31 52,33 78,24 106,26 136,14 158,16 180,7" fill="none" stroke={palette.cyan} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        {/* Center Pedestal Three.js Earth Core */}
        <div className="lg:col-span-6 relative flex flex-col items-center justify-center min-h-[280px]">
          <div
            className="hidden lg:block pointer-events-none absolute top-[62%] left-0 right-0 h-[2px] -z-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(0,217,255,0.55) 0%, rgba(0,217,255,0.12) 25%, rgba(0,217,255,0.8) 50%, rgba(0,217,255,0.12) 75%, rgba(0,217,255,0.55) 100%)',
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-[300px]">
            <HeroGlobeCanvas variant="pedestal" />
          </div>

          {/* Concentric 3-Disc Holographic Pedestal SVG */}
          <svg
            viewBox="0 0 360 92"
            className="pointer-events-none -mt-10 w-full max-w-[340px] h-[74px]"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="snxPedestalGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor={palette.cyan} stopOpacity="0.45" />
                <stop offset="65%" stopColor={palette.blue} stopOpacity="0.16" />
                <stop offset="100%" stopColor={palette.blue} stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse cx="180" cy="48" rx="168" ry="38" fill="url(#snxPedestalGlow)" />
            <ellipse cx="180" cy="48" rx="160" ry="32" fill="none" stroke={palette.cyan} strokeOpacity="0.45" strokeWidth="1.5" />
            <ellipse cx="180" cy="48" rx="126" ry="24" fill="none" stroke={palette.cyan} strokeOpacity="0.82" strokeWidth="2" strokeDasharray="18 8 42 10" />
            <ellipse cx="180" cy="48" rx="84" ry="15" fill="none" stroke={palette.blue} strokeOpacity="0.9" strokeWidth="2.5" />
            <ellipse cx="180" cy="48" rx="46" ry="8" fill={palette.cyan} fillOpacity="0.28" />
          </svg>

          {isCompleted && (
            <div
              className="seonexa-card relative z-20 -mt-2 inline-flex items-center gap-3 rounded-full px-5 py-1.5"
              style={{ borderColor: palette.cyan }}
            >
              <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                SEO Health Score
              </span>
              <span className="font-display text-xl font-bold tabular-nums" style={{ color: palette.green }}>
                {animatedScore !== null ? `${Math.round(animatedScore)}/100` : 'SUPPRESSED'}
              </span>
            </div>
          )}
        </div>

        {/* Right Pod: Processing Data / Verification Status */}
        <div className="lg:col-span-3 seonexa-subcard relative rounded-2xl p-4 space-y-2.5 z-10">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {isCompleted ? 'Verification Status' : 'Processing Data'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {isCompleted ? `Coverage: ${measurementCoverage}%` : 'Please wait...'}
              </div>
            </div>

            <svg
              viewBox="0 0 44 44"
              className={`h-10 w-10 shrink-0 ${isCompleted && stage === 5 ? '' : 'animate-spin'}`}
              style={{ animationDuration: '2.4s' }}
              aria-hidden="true"
            >
              <circle cx="22" cy="22" r="16" fill="none" stroke="var(--border-subtle)" strokeWidth="3.5" />
              <circle
                cx="22"
                cy="22"
                r="16"
                fill="none"
                stroke={isCompleted && scoreStatus === 'verified' ? palette.green : palette.cyan}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={isCompleted ? '100 0' : '64 36'}
              />
            </svg>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="font-mono uppercase" style={{ color: 'var(--text-secondary)' }}>
              Signal Integrity
            </span>
            <span
              className="font-mono text-[10px] rounded px-1.5 py-0.5 border font-semibold"
              style={{
                borderColor: scoreStatus === 'verified' ? palette.green : palette.orange,
                color: scoreStatus === 'verified' ? palette.green : palette.orange,
              }}
            >
              {scoreStatus.toUpperCase()}
            </span>
          </div>

          {suppressedReason && (
            <div className="text-[11px] leading-snug" style={{ color: palette.orange }}>
              {suppressedReason}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Pill Control Dock */}
      <div className="flex justify-center pt-1">
        <div
          className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border px-3 py-1.5 backdrop-blur-xl"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: theme === 'dark' ? 'rgba(7, 19, 38, 0.86)' : 'var(--bg-surface)',
          }}
        >
          {isCompleted && stage < 5 && (
            <>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
              >
                <FastForward className="h-3.5 w-3.5" />
                Skip Animation
              </button>
            </>
          )}
          {isCompleted && (
            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Replay
            </button>
          )}
          {onViewDetails && (
            <button
              type="button"
              onClick={onViewDetails}
              className="seonexa-cta-gradient inline-flex items-center gap-1.5 rounded-full px-5 py-1.5 text-xs font-semibold transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              View Detailed Results →
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
