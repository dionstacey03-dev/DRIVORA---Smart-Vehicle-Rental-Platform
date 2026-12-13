import type { ReactNode } from 'react';

interface SkeletonPulseProps {
  className?: string;
  tone?: 'subtle' | 'strong';
}

/**
 * Base animated pulse primitive respecting reduced-motion preferences.
 */
export function SkeletonPulse({ className = '', tone = 'subtle' }: SkeletonPulseProps) {
  const toneClass =
    tone === 'strong' ? 'bg-[#E2E2DC] dark:bg-[#2B323A]' : 'bg-[#EAEAE4] dark:bg-[#22282E]';
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse motion-reduce:animate-none rounded ${toneClass} ${className}`.trim()}
    />
  );
}

interface SkeletonBlockProps {
  children?: ReactNode;
  className?: string;
  lines?: number;
  lineClassName?: string;
}

/**
 * Structured skeleton container for cards, rows, or multi-line text blocks.
 */
export function SkeletonBlock({
  children,
  className = '',
  lines,
  lineClassName = 'h-3.5',
}: SkeletonBlockProps) {
  if (children) {
    return (
      <div aria-hidden="true" className={className}>
        {children}
      </div>
    );
  }

  const count = lines ?? 2;
  return (
    <div aria-hidden="true" className={`space-y-1.5 ${className}`.trim()}>
      {Array.from({ length: count }).map((_, idx) => (
        <SkeletonPulse
          key={idx}
          className={`${lineClassName} ${idx === count - 1 && count > 1 ? 'w-4/5' : 'w-full'}`}
        />
      ))}
    </div>
  );
}

export const Skeleton = {
  Pulse: SkeletonPulse,
  Block: SkeletonBlock,
};
