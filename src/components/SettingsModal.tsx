import { Globe, Monitor, X } from 'lucide-react';
import { useI18n, type SupportedLanguage } from '../lib/i18n.tsx';
import { useCurrency, type DisplayCurrencyCode } from '../lib/currency.tsx';
import { ThemePreferenceControl } from './ThemePreferenceControl.tsx';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const { language, setLanguage, t } = useI18n();
  const { config: currencyConfig, selectedCurrency, setSelectedCurrency } = useCurrency();

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title', 'Display & Interface Settings')}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 dark:bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-2xl dark:border-[#262C33] dark:bg-[#15191C] space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#EFEFEA] pb-4 dark:border-[#20262C]">
          <div>
            <h2 className="font-display text-lg font-bold text-[#111315] dark:text-[#F3F4F2]">
              {t('settings.title', 'Display & Interface Settings')}
            </h2>
            <p className="mt-1 text-xs text-[#525860] dark:text-[#A3AAB2]">
              Customize appearance theme, language, and regional display preferences on this browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D4CE] text-[#525860] hover:bg-[#F3F3EF] hover:text-[#111315] dark:border-[#323A44] dark:text-[#A3AAB2] dark:hover:bg-[#1E242A] dark:hover:text-[#F3F4F2] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Appearance / Theme preference */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111315] dark:text-[#F3F4F2]">
            <Monitor className="h-4 w-4 text-[#0F5E4D] dark:text-[#34C69F]" aria-hidden="true" />
            <span>Appearance Theme</span>
          </div>
          <ThemePreferenceControl compact />
        </div>

        {/* Language & Currency preferences */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-[#EFEFEA] pt-4 dark:border-[#20262C]">
          <div>
            <label
              htmlFor="settings-language-select"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#111315] dark:text-[#F3F4F2] mb-1.5"
            >
              <Globe className="h-3.5 w-3.5 text-[#0F5E4D] dark:text-[#34C69F]" aria-hidden="true" />
              <span>Interface Language</span>
            </label>
            <select
              id="settings-language-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs font-medium text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] cursor-pointer"
            >
              <option value="en">English (EN)</option>
              <option value="si">සිංහල (SI)</option>
              <option value="ta">தமிழ் (TA)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-currency-select"
              className="block text-xs font-semibold text-[#111315] dark:text-[#F3F4F2] mb-1.5"
            >
              Display Currency
            </label>
            {currencyConfig.ratesConfigured ? (
              <select
                id="settings-currency-select"
                value={selectedCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value as DisplayCurrencyCode)}
                className="w-full min-h-[40px] rounded-lg border border-[#D4D4CE] bg-[#F8F8F6] px-3 py-2 text-xs font-mono font-medium text-[#111315] dark:border-[#323A44] dark:bg-[#1B2025] dark:text-[#F3F4F2] cursor-pointer"
              >
                <option value="LKR">LKR (Authoritative)</option>
                {Object.keys(currencyConfig.ratesFromLkr).map((code) => (
                  <option key={code} value={code}>
                    {code} (Estimate Only)
                  </option>
                ))}
              </select>
            ) : (
              <div className="min-h-[40px] flex items-center rounded-lg border border-[#E5E5E0] bg-[#F8F8F6] px-3 py-2 text-xs font-mono text-[#525860] dark:border-[#262C33] dark:bg-[#1B2025] dark:text-[#A3AAB2]">
                LKR only (FX estimates disabled)
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end border-t border-[#EFEFEA] pt-4 dark:border-[#20262C]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-[#0F5E4D] px-5 py-2 text-xs font-medium text-white hover:bg-[#0A4538] dark:bg-[#147A64] dark:hover:bg-[#199379] transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
