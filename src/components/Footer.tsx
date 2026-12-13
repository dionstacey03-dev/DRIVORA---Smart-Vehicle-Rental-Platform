import type { ThemeMode } from '../lib/theme.ts';
import { useI18n } from '../lib/i18n.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import type { AppView } from './Navbar.tsx';

interface FooterProps {
  theme: ThemeMode;
  databaseMode?: string;
  onNavigate: (view: AppView, anchorId?: string) => void;
  onOpenSettings?: () => void;
}

export function Footer({ theme, databaseMode, onNavigate, onOpenSettings }: FooterProps) {
  const { t } = useI18n();
  return (
    <footer className="no-print border-t border-[#E5E5E0] bg-white dark:border-[#262C33] dark:bg-[#15191C] transition-colors duration-200">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-6 py-8 text-xs text-[#4A5058] dark:text-[#B4BCC4] sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D] dark:focus-visible:outline-[#34C69F]"
            aria-label="DRIVORA home"
          >
            <BrandLogo theme={theme} size="sm" />
          </button>
          <span className="text-[#4A5058] dark:text-[#B4BCC4]">
            Sri Lanka Smart Mobility · {t('hero.tagline', 'Your Journey. Your Way.')} · LKR
          </span>
          {databaseMode === 'local-preview-store' && (
            <span className="font-mono text-[11px] text-[#92400E] dark:text-[#FCD34D]">
              [Local Preview Data]
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={() => onNavigate('discover', 'fleet-section')}
            className="font-medium text-[#4A5058] hover:text-[#111315] dark:text-[#B4BCC4] dark:hover:text-[#F3F4F2] transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('nav.fleet', 'Fleet')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('trips')}
            className="font-medium text-[#4A5058] hover:text-[#111315] dark:text-[#B4BCC4] dark:hover:text-[#F3F4F2] transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('nav.trips', 'My Trips')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('partner')}
            className="font-medium text-[#4A5058] hover:text-[#111315] dark:text-[#B4BCC4] dark:hover:text-[#F3F4F2] transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('nav.partner', 'Partners')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="font-medium text-[#4A5058] hover:text-[#111315] dark:text-[#B4BCC4] dark:hover:text-[#F3F4F2] transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('nav.operations', 'Operations')}
          </button>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="font-medium text-[#4A5058] hover:text-[#111315] dark:text-[#B4BCC4] dark:hover:text-[#F3F4F2] transition-colors cursor-pointer whitespace-nowrap"
            >
              {t('nav.settings', 'Settings')}
            </button>
          )}
          <span className="text-[#525860] dark:text-[#949DA8]">
            © {new Date().getFullYear()} DRIVORA Mobility (Pvt) Ltd
          </span>
        </div>
      </div>
    </footer>
  );
}
