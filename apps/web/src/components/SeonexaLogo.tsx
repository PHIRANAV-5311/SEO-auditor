'use client';

/**
 * Official CERBOVANT Logo Mark
 * Renders the exact brand/cerbovant-logo.png inside a #01122D tile
 * without redrawing, recolouring, or distorting it.
 */
export function SeonexaCubeMark({ size = 32 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border"
      style={{
        width: size,
        height: size,
        backgroundColor: '#01122D',
        borderColor: 'rgba(205, 205, 204, 0.25)',
      }}
    >
      <img
        src="/brand/cerbovant-logo.png"
        alt="CERBOVANT Shield"
        className="h-full w-full object-contain"
        draggable={false}
      />
    </span>
  );
}

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <SeonexaCubeMark size={compact ? 28 : 34} />
      <span
        className={`font-display font-bold uppercase tracking-[0.10em] ${compact ? 'text-base' : 'text-lg'}`}
        style={{ color: 'var(--text-primary)' }}
      >
        CERBOVANT
      </span>
    </span>
  );
}
