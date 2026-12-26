'use client';

import { Bot, CheckCircle2, Gauge, ShieldCheck } from 'lucide-react';
import { useTheme } from '@/components/Providers';

export function HeroGlobeCanvas({
  variant = 'hero',
}: {
  variant?: 'hero' | 'pedestal';
}) {
  const { palette } = useTheme();

  if (variant === 'pedestal') {
    return (
      <div className="relative flex h-[220px] sm:h-[250px] w-full items-center justify-center">
        <div
          className="seonexa-card flex flex-col items-center justify-center gap-3 rounded-2xl px-8 py-6"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div
            className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border"
            style={{ backgroundColor: '#01122D', borderColor: 'var(--border-default)' }}
          >
            <img
              src="/brand/cerbovant-logo.png"
              alt="CERBOVANT Shield"
              className="h-full w-full object-contain"
              draggable={false}
            />
          </div>
          <span
            className="font-display text-sm font-bold uppercase tracking-[0.12em]"
            style={{ color: 'var(--text-primary)' }}
          >
            CERBOVANT
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex items-center justify-center w-full py-6 lg:py-10">
      <div
        className="seonexa-card relative w-full max-w-md rounded-2xl p-6 sm:p-8 space-y-6"
        style={{ borderColor: 'var(--border-default)' }}
      >
        {/* Official CERBOVANT Logo on #01122D Tile */}
        <div className="flex flex-col items-center text-center space-y-4">
          <div
            className="flex h-40 w-40 sm:h-44 sm:w-44 items-center justify-center overflow-hidden rounded-2xl border p-2"
            style={{
              backgroundColor: '#01122D',
              borderColor: 'var(--border-default)',
            }}
          >
            <img
              src="/brand/cerbovant-logo.png"
              alt="CERBOVANT Three-Headed Guardian Shield"
              className="h-full w-full object-contain"
              draggable={false}
            />
          </div>

          <div className="space-y-1">
            <div
              className="font-display text-xl font-bold uppercase tracking-[0.12em]"
              style={{ color: 'var(--text-primary)' }}
            >
              CERBOVANT
            </div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Evidence-First SEO, AEO &amp; Performance Intelligence
            </p>
          </div>
        </div>

        {/* Clean Enterprise Engine Summary Rows (static, no 3D motion) */}
        <div className="grid grid-cols-3 gap-2.5 text-center text-[11px]">
          {[
            { icon: ShieldCheck, label: 'Technical SEO', value: 'Deterministic' },
            { icon: Gauge, label: 'Core Vitals', value: 'Lab + CrUX' },
            { icon: CheckCircle2, label: 'AEO Readiness', value: 'Bot & Schema' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.label} className="seonexa-subcard rounded-xl p-2.5 space-y-1">
                <Icon className="mx-auto h-4 w-4" style={{ color: 'var(--accent-cyan)' }} aria-hidden="true" />
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {item.label}
                </div>
                <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  {item.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* Static AI Search Readiness Indicator */}
        <div
          className="seonexa-subcard flex items-center justify-between gap-3 rounded-xl px-4 py-3"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
              style={{
                borderColor: 'var(--border-strong)',
                backgroundColor: 'var(--accent-primary-soft)',
                color: 'var(--accent-cyan)',
              }}
            >
              <Bot className="h-4 w-4" aria-hidden="true" />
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
          <span
            className="rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase"
            style={{
              borderColor: 'var(--status-success-border)',
              backgroundColor: 'var(--status-success-bg)',
              color: palette.green,
            }}
          >
            Verified
          </span>
        </div>
      </div>
    </div>
  );
}
