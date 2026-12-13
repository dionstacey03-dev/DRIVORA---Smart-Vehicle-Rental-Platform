import { Monitor, Moon, Sun } from 'lucide-react';
import { getThemeTransitionOriginFromElement, useTheme } from '../lib/themeContext.tsx';
import type { ThemePreference } from '../lib/theme.ts';
import { useI18n } from '../lib/i18n.tsx';

interface ThemePreferenceControlProps {
  compact?: boolean;
}

export function ThemePreferenceControl({ compact = false }: ThemePreferenceControlProps) {
  const { preference, systemTheme, setThemePreference } = useTheme();
  const { t } = useI18n();

  const options: ReadonlyArray<{
    value: ThemePreference;
    label: string;
    subtitle: string;
    icon: typeof Monitor;
  }> = [
    {
      value: 'system',
      label: t('theme.system', 'System default'),
      subtitle: `Follows device (${systemTheme === 'dark' ? 'Dark' : 'Light'})`,
      icon: Monitor,
    },
    {
      value: 'light',
      label: t('theme.light', 'Light'),
      subtitle: 'Warm daylight surfaces',
      icon: Sun,
    },
    {
      value: 'dark',
      label: t('theme.dark', 'Dark'),
      subtitle: 'Low-glare obsidian',
      icon: Moon,
    },
  ];

  return (
    <div
      role="radiogroup"
      aria-label="Theme preference"
      className={`grid gap-2.5 ${compact ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-3'}`}
    >
      {options.map((opt) => {
        const Icon = opt.icon;
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={(e) =>
              setThemePreference(opt.value, getThemeTransitionOriginFromElement(e.currentTarget))
            }
            className={`group flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D] dark:focus-visible:outline-[#34C69F] ${
              active
                ? 'border-[#0F5E4D] bg-[#F2F8F6] shadow-sm dark:border-[#34C69F] dark:bg-[#122621]'
                : 'border-[#E5E5E0] bg-[#F8F8F6] hover:border-[#C7C7BF] hover:bg-white dark:border-[#262C33] dark:bg-[#1B2025] dark:hover:border-[#3A434D] dark:hover:bg-[#1F252B]'
            }`}
          >
            <span
              className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 ${
                active
                  ? 'bg-[#0F5E4D] text-white dark:bg-[#34C69F] dark:text-[#0D1012]'
                  : 'bg-white text-[#525860] border border-[#E5E5E0] dark:bg-[#15191C] dark:text-[#A3AAB2] dark:border-[#323A44]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
                {opt.label}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-[#525860] dark:text-[#A3AAB2]">
                {opt.subtitle}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
