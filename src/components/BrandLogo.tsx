import type { ThemeMode } from '../lib/theme.ts';

interface BrandLogoProps {
  theme: ThemeMode;
  size?: 'md' | 'sm';
  className?: string;
}

/**
 * Dynamic DRIVORA brand mark + wordmark that adapts its geometric SVG palette
 * and typographic optical compensation across light and dark surfaces.
 */
export function BrandLogo({ theme, size = 'md', className = '' }: BrandLogoProps) {
  const isDark = theme === 'dark';
  const iconSize = size === 'sm' ? 'h-6 w-6' : 'h-7 w-7';
  const wordmarkSize = size === 'sm' ? 'text-sm' : 'text-lg';

  // Explicit high-contrast palettes per theme variant (in addition to dark:* utilities)
  const frameFill = isDark ? '#142E27' : '#0F5E4D';
  const frameStroke = isDark ? '#34C69F' : '#0A4538';
  const roadStroke = isDark ? '#34C69F' : '#FFFFFF';
  const apexFill = isDark ? '#F3F4F2' : '#D1FAE5';

  return (
    <span
      data-logo-variant={theme}
      className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none ${className}`.trim()}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className={`${iconSize} shrink-0 transition-colors duration-200`}
      >
        <rect
          x="1.5"
          y="1.5"
          width="29"
          height="29"
          rx="7.5"
          fill={frameFill}
          stroke={frameStroke}
          strokeWidth="1.5"
        />
        {/* Architectural D-curve & directional highway ribbon */}
        <path
          d="M10 9.5H15.5C19.6421 9.5 23 12.4101 23 16C23 19.5899 19.6421 22.5 15.5 22.5H10V9.5Z"
          stroke={roadStroke}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M13.5 16H17.75"
          stroke={apexFill}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>

      <span
        className={`font-display ${wordmarkSize} font-bold tracking-tight dark:tracking-[0.01em] text-[#111315] dark:text-[#F3F4F2] transition-colors duration-200`}
      >
        DRIVORA
      </span>
    </span>
  );
}
