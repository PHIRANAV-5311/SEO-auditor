'use client';

import { CheckCircle2, Clock, Info, XCircle } from 'lucide-react';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_STYLES: Record<BadgeTone, { bg: string; fg: string; border: string }> = {
  success: {
    bg: 'var(--status-success-bg)',
    fg: 'var(--status-success-fg)',
    border: 'var(--status-success-border)',
  },
  warning: {
    bg: 'var(--status-warning-bg)',
    fg: 'var(--status-warning-fg)',
    border: 'var(--status-warning-border)',
  },
  danger: {
    bg: 'var(--status-danger-bg)',
    fg: 'var(--status-danger-fg)',
    border: 'var(--status-danger-border)',
  },
  info: {
    bg: 'var(--status-info-bg)',
    fg: 'var(--status-info-fg)',
    border: 'var(--status-info-border)',
  },
  neutral: {
    bg: 'var(--bg-elevated)',
    fg: 'var(--text-secondary)',
    border: 'var(--border-default)',
  },
};

export function inferStatusTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (s === 'completed' || s === 'complete' || s === 'connected' || s === 'verified' || s === 'pass') return 'success';
  if (s === 'failed' || s === 'cancelled' || s === 'critical' || s === 'high' || s === 'error') return 'danger';
  if (s === 'medium' || s === 'provisional' || s === 'warning' || s === 'pending') return 'warning';
  if (s === 'low' || s === 'informational' || s === 'neutral') return 'neutral';
  return 'info';
}

export function StatusBadge({
  status,
  tone,
  showIcon = true,
  className = '',
}: {
  status: string;
  tone?: BadgeTone;
  showIcon?: boolean;
  className?: string;
}) {
  const resolved = tone ?? inferStatusTone(status);
  const style = TONE_STYLES[resolved];
  const Icon =
    resolved === 'success'
      ? CheckCircle2
      : resolved === 'danger'
        ? XCircle
        : resolved === 'warning'
          ? Clock
          : Info;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap ${className}`}
      style={{
        backgroundColor: style.bg,
        color: style.fg,
        borderColor: style.border,
      }}
    >
      {showIcon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
      <span>{status}</span>
    </span>
  );
}
