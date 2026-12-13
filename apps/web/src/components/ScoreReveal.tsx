'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { CrawlCoverageSummary } from '@seo-auditor/shared';
import type { PillarRow } from '@/components/PillarCards';
import { useTheme } from '@/components/Providers';

interface ScoreRingProps {
  score: number | null;
  displayValue: number | null;
  stage: 1 | 2 | 3 | 4 | 5;
  paused: boolean;
  grade: string;
}

export function ScoreRing({ score, displayValue, stage, paused, grade }: ScoreRingProps) {
  const { palette, prefersReducedMotion, theme } = useTheme();
  const animate = !paused && !prefersReducedMotion;

  const mainColor =
    score === null
      ? palette.textSecondary
      : score >= 80
        ? palette.green
        : score >= 55
          ? palette.cyan
          : palette.red;

  const size = 224;
  const center = size / 2;
  const rOuter = 100;
  const rMid = 84;
  const rInner = 68;
  const circumference = 2 * Math.PI * rMid;
  const pct = displayValue !== null ? Math.max(0, Math.min(100, displayValue)) : 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  const speedClassSlow = animate ? (stage === 4 ? 'animate-[spin_6s_linear_infinite]' : 'animate-[spin_18s_linear_infinite]') : '';
  const speedClassRev = animate ? (stage === 4 ? 'animate-[spin_4s_linear_infinite_reverse]' : 'animate-[spin_14s_linear_infinite_reverse]') : '';

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`SEONEXA Intelligence Score: ${score !== null ? Math.round(score) : 'Unavailable'} out of 100`}
        className="overflow-visible"
      >
        <defs>
          <radialGradient id="coreHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={mainColor} stopOpacity={theme === 'dark' ? 0.2 : 0.12} />
            <stop offset="70%" stopColor={palette.blue} stopOpacity={theme === 'dark' ? 0.08 : 0.05} />
            <stop offset="100%" stopColor={palette.background} stopOpacity={0} />
          </radialGradient>
          <linearGradient id="sweepCone" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={palette.cyan} stopOpacity="0" />
            <stop offset="100%" stopColor={palette.cyan} stopOpacity="0.45" />
          </linearGradient>
        </defs>

        {/* Holographic core ambient halo */}
        <circle cx={center} cy={center} r={rOuter + 10} fill="url(#coreHalo)" />

        {/* Outer rotating telemetry ring */}
        <g style={{ transformOrigin: `${center}px ${center}px` }} className={speedClassSlow}>
          <circle
            cx={center}
            cy={center}
            r={rOuter}
            fill="none"
            stroke={palette.blue}
            strokeOpacity={0.35}
            strokeWidth={1.2}
            strokeDasharray="6 6"
          />
          {[0, 90, 180, 270].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <circle
                key={deg}
                cx={center + Math.cos(rad) * rOuter}
                cy={center + Math.sin(rad) * rOuter}
                r={2.5}
                fill={deg % 180 === 0 ? palette.cyan : palette.violet}
              />
            );
          })}
        </g>

        {/* Track circle */}
        <circle
          cx={center}
          cy={center}
          r={rMid}
          fill="none"
          stroke="var(--gauge-track)"
          strokeWidth={10}
        />

        {/* Actual score arc */}
        {displayValue !== null && (
          <circle
            cx={center}
            cy={center}
            r={rMid}
            fill="none"
            stroke={mainColor}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${center} ${center})`}
            style={{ transition: 'stroke-dashoffset 180ms ease-out, stroke 200ms ease' }}
          />
        )}

        {/* Inner counter-rotating segmented ring & particles */}
        <g style={{ transformOrigin: `${center}px ${center}px` }} className={speedClassRev}>
          <circle
            cx={center}
            cy={center}
            r={rInner}
            fill="none"
            stroke={palette.violet}
            strokeOpacity={0.4}
            strokeWidth={1.5}
            strokeDasharray="18 10 4 10"
          />
          {stage <= 4 && (
            <path
              d={`M ${center} ${center} L ${center + rInner} ${center} A ${rInner} ${rInner} 0 0 0 ${center + rInner * 0.7} ${center - rInner * 0.7} Z`}
              fill="url(#sweepCone)"
            />
          )}
        </g>
      </svg>

      {/* Central Digital Score Counter */}
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: palette.cyan }}>
          {stage < 5 ? `STAGE 0${stage}` : `GRADE ${grade}`}
        </span>
        <span
          className="mt-0.5 font-display text-5xl font-bold tabular-nums tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          {displayValue !== null ? Math.round(displayValue) : 'N/A'}
        </span>
        <span className="font-mono text-[11px] uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
          {score !== null ? '/ 100 SEO SCORE' : 'SUPPRESSED'}
        </span>
      </div>
    </div>
  );
}

interface ScoreRevealProps {
  auditStatus: string;
  seoHealthScore: number | null;
  measurementCoverage: number;
  scoreStatus: string;
  suppressedReason: string | null;
  rubricVersion: string;
  aeoScore: number;
  pillars: PillarRow[];
  coverage: CrawlCoverageSummary | null;
  issueCounts?: {
    critical: number;
    high: number;
    medium: number;
    passedChecks: number;
  };
  onViewDetails?: () => void;
}

const STAGE_TITLES: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'SEONEXA INTELLIGENCE CORE INITIALIZING',
  2: 'ANALYZING WEBSITE STRUCTURE',
  3: 'EVALUATING SEO SIGNALS',
  4: 'CALCULATING SEO INTELLIGENCE SCORE',
  5: 'SEO AUDIT COMPLETE',
};

function computeGrade(score: number | null): string {
  if (score === null) return 'N/A';
  if (score >= 92) return 'A+';
  if (score >= 85) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 45) return 'D';
  return 'F';
}

export function ScoreReveal({
  auditStatus,
  seoHealthScore,
  measurementCoverage,
  scoreStatus,
  suppressedReason,
  rubricVersion,
  aeoScore,
  pillars,
  coverage,
  issueCounts,
  onViewDetails,
}: ScoreRevealProps) {
  const { palette, prefersReducedMotion } = useTheme();
  const isCompleted = auditStatus === 'completed';

  const [stage, setStage] = useState<1 | 2 | 3 | 4 | 5>(prefersReducedMotion ? 5 : 1);
  const [paused, setPaused] = useState(false);
  const [animatedScore, setAnimatedScore] = useState<number | null>(
    prefersReducedMotion ? seoHealthScore : seoHealthScore !== null ? 0 : null,
  );
  const [revealedSignals, setRevealedSignals] = useState<number>(prefersReducedMotion ? 6 : 0);

  // Skip directly to final state if user enables reduced motion
  useEffect(() => {
    if (prefersReducedMotion) {
      setStage(5);
      setAnimatedScore(seoHealthScore);
      setRevealedSignals(6);
    }
  }, [prefersReducedMotion, seoHealthScore]);

  // Sequence progression when not paused and not reduced motion
  useEffect(() => {
    if (!isCompleted || paused || prefersReducedMotion) return;

    if (stage === 1) {
      const t = setTimeout(() => setStage(2), 750);
      return () => clearTimeout(t);
    }
    if (stage === 2) {
      const t = setTimeout(() => {
        setStage(3);
        setRevealedSignals(1);
      }, 900);
      return () => clearTimeout(t);
    }
    if (stage === 3) {
      if (revealedSignals < 6) {
        const t = setTimeout(() => setRevealedSignals((n) => n + 1), 260);
        return () => clearTimeout(t);
      }
      const t = setTimeout(() => setStage(4), 650);
      return () => clearTimeout(t);
    }
    if (stage === 4) {
      if (seoHealthScore === null) {
        const t = setTimeout(() => {
          setAnimatedScore(null);
          setStage(5);
        }, 700);
        return () => clearTimeout(t);
      }

      const start = performance.now();
      const duration = 950;
      let raf = 0;
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setAnimatedScore(Math.round(seoHealthScore * eased));
        if (progress < 1) {
          raf = requestAnimationFrame(tick);
        } else {
          setAnimatedScore(seoHealthScore);
          setStage(5);
        }
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
  }, [isCompleted, paused, prefersReducedMotion, stage, revealedSignals, seoHealthScore]);

  const handleReplay = () => {
    if (prefersReducedMotion) {
      setStage(5);
      setAnimatedScore(seoHealthScore);
      setRevealedSignals(6);
      return;
    }
    setPaused(false);
    setRevealedSignals(0);
    setAnimatedScore(seoHealthScore !== null ? 0 : null);
    setStage(1);
  };

  const handleSkip = () => {
    setPaused(false);
    setRevealedSignals(6);
    setAnimatedScore(seoHealthScore);
    setStage(5);
  };

  const signals = useMemo(() => {
    const tech = pillars.find((p) => p.pillar === 'technical');
    const onpage = pillars.find((p) => p.pillar === 'onpage');
    const speed = pillars.find((p) => p.pillar === 'speed');
    const offpage = pillars.find((p) => p.pillar === 'offpage');

    return [
      {
        label: 'Technical SEO',
        value: tech?.available && tech.score !== null ? `${tech.score}/100` : 'UNAVAILABLE',
        ok: tech?.available ? (tech.score ?? 0) >= 75 : null,
      },
      {
        label: 'On-Page SEO',
        value: onpage?.available && onpage.score !== null ? `${onpage.score}/100` : 'UNAVAILABLE',
        ok: onpage?.available ? (onpage.score ?? 0) >= 75 : null,
      },
      {
        label: 'Performance (CWV)',
        value: speed?.available && speed.score !== null ? `${speed.score}/100` : 'UNAVAILABLE',
        ok: speed?.available ? (speed.score ?? 0) >= 75 : null,
      },
      {
        label: 'Off-Page Backlinks',
        value: offpage?.available && offpage.score !== null ? `${offpage.score}/100` : 'UNAVAILABLE',
        ok: offpage?.available ? (offpage.score ?? 0) >= 75 : null,
      },
      {
        label: 'AEO Readiness',
        value: `${Math.round(aeoScore)}/100`,
        ok: aeoScore >= 70,
      },
      {
        label: 'Crawl Coverage',
        value: coverage ? `${coverage.coveragePercentage}%` : 'N/A',
        ok: coverage ? coverage.coveragePercentage >= 80 : null,
      },
    ];
  }, [pillars, aeoScore, coverage]);

  const grade = computeGrade(seoHealthScore);
  const warnings = (issueCounts?.medium ?? 0);

  return (
    <section
      aria-label="SEONEXA Intelligence Core Score Reveal"
      className="glass-card relative overflow-hidden rounded-2xl p-6"
    >
      {/* Subtle HUD header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg border"
            style={{ borderColor: palette.cyan, color: palette.cyan, backgroundColor: 'rgba(0,230,255,0.1)' }}
          >
            <Cpu className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="font-mono text-[11px] font-semibold tracking-wider uppercase" style={{ color: palette.cyan }} aria-live="polite">
              {STAGE_TITLES[stage]}
            </div>
            <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Deterministic Scoring Engine · Rubric v{rubricVersion} (Internal audit metric, not official Google score)
            </div>
          </div>
        </div>

        {/* Replay / Pause / Skip / View Details */}
        <div className="flex flex-wrap items-center gap-1.5">
          {stage < 5 && (
            <>
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-subtle)', color: palette.cyan }}
              >
                <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                Skip Animation
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleReplay}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-90"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-secondary)', color: 'var(--text-primary)' }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Replay
          </button>
          {onViewDetails && (
            <button
              type="button"
              onClick={onViewDetails}
              className="inline-flex items-center gap-1 rounded-lg bg-[#00E6FF] px-3 py-1.5 text-xs font-semibold text-[#050A15] transition hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              View Detailed Results
            </button>
          )}
        </div>
      </div>

      {/* Main Core Body */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5 flex flex-col items-center justify-center">
          <ScoreRing
            score={seoHealthScore}
            displayValue={stage === 5 ? seoHealthScore : animatedScore}
            stage={stage}
            paused={paused}
            grade={grade}
          />
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs">
            <span
              className="rounded-full border px-2.5 py-0.5 font-mono text-[11px]"
              style={{
                borderColor: measurementCoverage >= 75 ? palette.green : palette.gold,
                color: measurementCoverage >= 75 ? palette.green : palette.gold,
              }}
            >
              Coverage: {measurementCoverage}%
            </span>
            <span
              className="rounded-full border px-2.5 py-0.5 font-mono text-[11px]"
              style={{
                borderColor: scoreStatus === 'verified' ? palette.cyan : palette.gold,
                color: scoreStatus === 'verified' ? palette.cyan : palette.gold,
              }}
            >
              Confidence: {scoreStatus.toUpperCase()}
            </span>
          </div>
          {suppressedReason && (
            <div className="mt-2 text-center text-xs" style={{ color: palette.gold }}>
              {suppressedReason}
            </div>
          )}
        </div>

        {/* Signal Breakdown + Final Summary */}
        <div className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {signals.map((sig, idx) => {
              const revealed = stage >= 4 || (stage === 3 && idx < revealedSignals);
              const color = !revealed
                ? palette.textSecondary
                : sig.ok === null
                  ? palette.gold
                  : sig.ok
                    ? palette.green
                    : palette.red;

              return (
                <div
                  key={sig.label}
                  className="glass-subcard rounded-xl p-3 transition-opacity duration-200"
                  style={{ opacity: revealed ? 1 : 0.45 }}
                >
                  <div className="text-[11px]" style={{ color: palette.textSecondary }}>
                    {sig.label}
                  </div>
                  <div className="mt-1 font-display text-lg font-bold tabular-nums" style={{ color }}>
                    {revealed ? sig.value : 'SCANNING...'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Issue Severity & Passed Checks Summary */}
          <div className="glass-subcard rounded-xl p-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div>
              <div className="flex items-center gap-1" style={{ color: palette.red }}>
                <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
                Critical
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {issueCounts?.critical ?? 0}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1" style={{ color: palette.gold }}>
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                High Priority
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {issueCounts?.high ?? 0}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1" style={{ color: palette.blue }}>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Medium / Warn
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {warnings}
              </div>
            </div>
            <div>
              <div className="flex items-center gap-1" style={{ color: palette.green }}>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                HTML Analyzed
              </div>
              <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {coverage?.detailed?.htmlAnalysis.analyzedHtmlPages ?? coverage?.fetchedCount ?? 0}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
