'use client';

export function SeonexaCubeMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="snxCubeTop" x1="6" y1="3" x2="30" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00D9FF" />
          <stop offset="100%" stopColor="#168BFF" />
        </linearGradient>
        <linearGradient id="snxCubeLeft" x1="6" y1="11" x2="18" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#168BFF" />
          <stop offset="100%" stopColor="#8657FF" />
        </linearGradient>
        <linearGradient id="snxCubeRight" x1="18" y1="18" x2="30" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00D9FF" />
          <stop offset="100%" stopColor="#16E6A0" />
        </linearGradient>
      </defs>
      <polygon points="18,3 31,10.5 18,18 5,10.5" fill="url(#snxCubeTop)" />
      <polygon points="5,10.5 18,18 18,33 5,25.5" fill="url(#snxCubeLeft)" opacity="0.92" />
      <polygon points="31,10.5 18,18 18,33 31,25.5" fill="url(#snxCubeRight)" opacity="0.88" />
      <path
        d="M12.5 15L18 11.8L23.5 15M12.5 21.2L18 24.4L23.5 21.2"
        stroke="#F4F8FF"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <SeonexaCubeMark size={compact ? 24 : 30} />
      <span
        className={`font-display font-bold tracking-[0.06em] ${compact ? 'text-base' : 'text-lg'}`}
        style={{ color: 'var(--text-primary)' }}
      >
        SEONEXA
      </span>
    </span>
  );
}
