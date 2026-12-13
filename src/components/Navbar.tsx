import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import type { ThemeMode, ThemeTransitionOrigin } from '../lib/theme.ts';
import { getThemeTransitionOriginFromElement, useTheme } from '../lib/themeContext.tsx';
import { useI18n, type SupportedLanguage } from '../lib/i18n.tsx';
import { useCurrency, type DisplayCurrencyCode } from '../lib/currency.tsx';
import type { AuthUser } from '../server/types.ts';
import { BrandLogo } from './BrandLogo.tsx';

export type AppView = 'discover' | 'trips' | 'partner' | 'admin';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView, anchorId?: string) => void;
  user: AuthUser | null;
  unreadNotificationCount?: number;
  onOpenAuth: () => void;
  onLogout: () => void;
  theme: ThemeMode;
  onToggleTheme: (origin?: ThemeTransitionOrigin | null) => void;
  onOpenSettings: () => void;
}

export function Navbar({
  currentView,
  onNavigate,
  user,
  unreadNotificationCount = 0,
  onOpenAuth,
  onLogout,
  theme,
  onToggleTheme,
  onOpenSettings,
}: NavbarProps) {
  const { language, setLanguage, t } = useI18n();
  const { preference } = useTheme();
  const { config: currencyConfig, selectedCurrency, setSelectedCurrency } = useCurrency();
  const isDark = theme === 'dark';
  const isSystemTheme = preference === 'system';
  const baseTripsLabel = t('nav.trips', 'My Trips');
  const tripsLabel = user && unreadNotificationCount > 0 ? `${baseTripsLabel} (${unreadNotificationCount})` : baseTripsLabel;

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[#E5E5E0] bg-[#F8F8F6]/95 dark:border-[#262C33] dark:bg-[#0D1012]/95 backdrop-blur-sm transition-colors duration-200">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-6 py-4">
        {/* Zone 1: Dynamic theme-aware brand lockup */}
        <button
          type="button"
          onClick={() => onNavigate('discover')}
          aria-label="DRIVORA home"
          className="rounded whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D] dark:focus-visible:outline-[#34C69F]"
        >
          <BrandLogo theme={theme} size="md" />
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#4A5058] dark:text-[#B4BCC4]">
          <button
            type="button"
            onClick={() => onNavigate('discover', 'fleet-section')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#111315] dark:hover:text-[#F3F4F2] hover:underline underline-offset-4 decoration-[#0F5E4D] dark:decoration-[#34C69F] ${
              currentView === 'discover' ? 'text-[#111315] dark:text-[#F3F4F2]' : ''
            }`}
          >
            {t('nav.fleet', 'Fleet')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('discover', 'concierge-section')}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#111315] dark:hover:text-[#F3F4F2] hover:underline underline-offset-4 decoration-[#0F5E4D] dark:decoration-[#34C69F]"
          >
            {t('nav.concierge', 'Concierge')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('discover', 'locations-section')}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#111315] dark:hover:text-[#F3F4F2] hover:underline underline-offset-4 decoration-[#0F5E4D] dark:decoration-[#34C69F]"
          >
            {t('nav.locations', 'Locations')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('trips')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#111315] dark:hover:text-[#F3F4F2] hover:underline underline-offset-4 decoration-[#0F5E4D] dark:decoration-[#34C69F] ${
              currentView === 'trips' ? 'text-[#111315] dark:text-[#F3F4F2] underline' : ''
            }`}
          >
            {tripsLabel}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('partner')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#111315] dark:hover:text-[#F3F4F2] hover:underline underline-offset-4 decoration-[#0F5E4D] dark:decoration-[#34C69F] ${
              currentView === 'partner' ? 'text-[#111315] dark:text-[#F3F4F2] underline' : ''
            }`}
          >
            {t('nav.partner', 'Partners')}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#111315] dark:hover:text-[#F3F4F2] hover:underline underline-offset-4 decoration-[#0F5E4D] dark:decoration-[#34C69F] ${
              currentView === 'admin' ? 'text-[#111315] dark:text-[#F3F4F2] underline' : ''
            }`}
          >
            {t('nav.operations', 'Operations')}
          </button>
        </nav>

        {/* Zone 3: Language / Currency (if configured) + Theme switcher + primary account action */}
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Select display language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
            className="h-9 rounded-lg border border-[#D4D4CE] bg-white px-2 text-xs font-medium text-[#111315] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] cursor-pointer"
          >
            <option value="en">EN</option>
            <option value="si">සිං</option>
            <option value="ta">த</option>
          </select>

          {currencyConfig.ratesConfigured && (
            <select
              aria-label="Select display currency estimate"
              value={selectedCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value as DisplayCurrencyCode)}
              className="h-9 rounded-lg border border-[#D4D4CE] bg-white px-2 text-xs font-mono font-medium text-[#111315] dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#F3F4F2] cursor-pointer"
              title="LKR remains authoritative; other currencies are estimates only"
            >
              <option value="LKR">LKR</option>
              {Object.keys(currencyConfig.ratesFromLkr).map((code) => (
                <option key={code} value={code}>
                  {code} (Est.)
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={(e) => onToggleTheme(getThemeTransitionOriginFromElement(e.currentTarget))}
            aria-label={
              isSystemTheme
                ? `Theme: System default (${isDark ? 'Dark' : 'Light'}). Switch to ${isDark ? 'light' : 'dark'} mode`
                : isDark
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
            }
            aria-pressed={isDark}
            title={
              isSystemTheme
                ? `System default (${isDark ? 'Dark' : 'Light'}) — click to switch`
                : isDark
                  ? 'Switch to light mode'
                  : 'Switch to dark mode'
            }
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D4CE] bg-white text-[#111315] hover:bg-[#EFEFEA] active:scale-95 dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#FBBF24] dark:hover:bg-[#1E242A] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D] dark:focus-visible:outline-[#34C69F]"
          >
            <span className="relative h-4 w-4 overflow-hidden">
              <Sun
                aria-hidden="true"
                className={`absolute inset-0 h-4 w-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isDark ? 'opacity-100 rotate-0 scale-100' : 'opacity-0 rotate-90 scale-50'
                }`}
              />
              <Moon
                aria-hidden="true"
                className={`absolute inset-0 h-4 w-4 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isDark ? 'opacity-0 -rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100'
                }`}
              />
            </span>
            {isSystemTheme && (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#0F5E4D] ring-2 ring-[#F8F8F6] dark:bg-[#34C69F] dark:ring-[#0D1012]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={t('nav.settings', 'Settings')}
            title={t('settings.title', 'Display & Interface Settings')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D4CE] bg-white text-[#4A5058] hover:text-[#111315] hover:bg-[#EFEFEA] active:scale-95 dark:border-[#323A44] dark:bg-[#15191C] dark:text-[#B4BCC4] dark:hover:text-[#F3F4F2] dark:hover:bg-[#1E242A] transition-all duration-200 shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5E4D] dark:focus-visible:outline-[#34C69F]"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>

          {user ? (
            <button
              type="button"
              onClick={onLogout}
              title={`Signed in as ${user.email}`}
              className="px-3.5 py-2 text-xs font-medium text-[#111315] border border-[#D4D4CE] bg-white rounded-lg hover:bg-[#EFEFEA] dark:text-[#F3F4F2] dark:border-[#323A44] dark:bg-[#15191C] dark:hover:bg-[#1E242A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.signOut', 'Sign Out')} · {user.fullName.split(' ')[0]}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F5E4D] rounded-lg hover:bg-[#0A4538] dark:bg-[#147A64] dark:hover:bg-[#199379] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('nav.signIn', 'Sign In')}
            </button>
          )}
        </div>
      </div>

      {/* Mobile / tablet compact secondary nav */}
      <div className="flex lg:hidden items-center justify-between gap-4 border-t border-[#E5E5E0] dark:border-[#262C33] px-6 py-2 text-xs font-medium text-[#4A5058] dark:text-[#B4BCC4] overflow-x-auto">
        <button
          type="button"
          onClick={() => onNavigate('discover', 'fleet-section')}
          className={`whitespace-nowrap shrink-0 hover:text-[#111315] dark:hover:text-[#F3F4F2] ${
            currentView === 'discover' ? 'text-[#111315] dark:text-[#F3F4F2]' : ''
          }`}
        >
          {t('nav.fleet', 'Fleet')}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('discover', 'concierge-section')}
          className="whitespace-nowrap shrink-0 hover:text-[#111315] dark:hover:text-[#F3F4F2]"
        >
          {t('nav.concierge', 'Concierge')}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('discover', 'locations-section')}
          className="whitespace-nowrap shrink-0 hover:text-[#111315] dark:hover:text-[#F3F4F2]"
        >
          {t('nav.locations', 'Locations')}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('trips')}
          className={`whitespace-nowrap shrink-0 hover:text-[#111315] dark:hover:text-[#F3F4F2] ${
            currentView === 'trips' ? 'text-[#111315] dark:text-[#F3F4F2] underline' : ''
          }`}
        >
          {tripsLabel}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('partner')}
          className={`whitespace-nowrap shrink-0 hover:text-[#111315] dark:hover:text-[#F3F4F2] ${
            currentView === 'partner' ? 'text-[#111315] dark:text-[#F3F4F2] underline' : ''
          }`}
        >
          {t('nav.partner', 'Partners')}
        </button>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          className={`whitespace-nowrap shrink-0 hover:text-[#111315] dark:hover:text-[#F3F4F2] ${
            currentView === 'admin' ? 'text-[#111315] dark:text-[#F3F4F2] underline' : ''
          }`}
        >
          {t('nav.operations', 'Operations')}
        </button>
      </div>
    </header>
  );
}
