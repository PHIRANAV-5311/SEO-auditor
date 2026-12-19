'use client';

import { motion } from 'framer-motion';

interface ScoreGaugeProps {
  score: number | null;
  label: string;
  subtitle?: string;
  accentColor?: string;
  size?: number;
  textColor?: string;
  trackColor?: string;
}

export function ScoreGauge({
  score,
  label,
  subtitle,
  accentColor,
  size = 128,
  textColor,
  trackColor,
}: ScoreGaugeProps) {
  const strokeWidth = size <= 115 ? 8 : 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const validScore = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const offset = circumference - (validScore / 100) * circumference;

  const resolvedColor =
    accentColor ??
    (score === null
      ? '#91A5C2'
      : score >= 80
        ? '#16E6A0'
        : score >= 55
          ? '#00D9FF'
          : '#FF4D65');

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={trackColor ?? 'var(--gauge-track)'}
            strokeWidth={strokeWidth}
          />
          {score !== null && (
            <motion.circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={resolvedColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              style={{ filter: `drop-shadow(0 0 8px ${resolvedColor}55)` }}
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className="font-display text-2xl sm:text-3xl font-bold tabular-nums leading-none"
            style={{ color: textColor ?? 'var(--text-primary)' }}
          >
            {score !== null ? Math.round(score) : '—'}
          </span>
          <span className="mt-0.5 text-[10px] font-medium" style={{ color: textColor ?? 'var(--text-secondary)' }}>
            {label}
          </span>
          {subtitle && (
            <span className="mt-0.5 text-[10px] font-mono font-semibold" style={{ color: resolvedColor }}>
              {subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
