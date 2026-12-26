'use client';

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-md ${className}`}
      style={{ backgroundColor: 'var(--bg-hover)' }}
      aria-hidden="true"
    />
  );
}

export function TableSkeleton({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <tbody className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r}>
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c} className="px-4 py-3.5">
              <Skeleton className={`h-4 ${c === 0 ? 'w-44' : 'w-16'}`} />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}
