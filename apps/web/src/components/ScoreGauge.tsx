'use client';

import { motion } from 'framer-motion';

interface ScoreGaugeProps {
  score: number | null;
  label: string;
  subtitle?: string;
  accentColor?: string;
  size?: number;
}

export function ScoreGauge({
  score,
  label,
  subtitle,
  accentColor,
  size = 152,
}: ScoreGaugeProps) {
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const validScore = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const offset = circumference - (validScore / 100) * circumference;

  const resolvedColor =
    accentColor ??
    (score === null
      ? '#64748B'
      : score >= 80
        ? '#39FF14'
        : score >= 55
          ? '#00F0FF'
          : '#FF00E5');

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" role="img" aria-label={`${label}: ${score ?? 'Unavailable'}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="var(--gauge-track, rgba(255,255,255,0.08))"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          {score !== null && (
            <motion.circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={resolvedColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              fill="transparent"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.85, ease: 'easeOut' }}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-3xl font-bold text-white">
            {score !== null ? Math.round(score) : 'N/A'}
          </span>
          <span className="text-[11px] uppercase tracking-wider text-slate-400">/ 100</span>
        </div>
      </div>
      <div className="mt-2.5 text-center">
        <div className="text-sm font-semibold text-white">{label}</div>
        {subtitle && <div className="text-xs text-slate-400 mt-0.5">{subtitle}</div>}
      </div>
    </div>
  );
}
