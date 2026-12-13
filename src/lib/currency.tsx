import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api.ts';
import { formatLkr } from './format.ts';
import type { CurrencyDisplayConfig } from '../server/types.ts';

export type DisplayCurrencyCode = 'LKR' | 'USD' | 'EUR' | 'GBP';

interface CurrencyContextValue {
  config: CurrencyDisplayConfig;
  selectedCurrency: DisplayCurrencyCode;
  setSelectedCurrency: (code: DisplayCurrencyCode) => void;
  formatDisplayAmount: (amountLkr: number) => {
    primary: string;
    estimateSubtext: string | null;
  };
}

const DEFAULT_CONFIG: CurrencyDisplayConfig = {
  baseCurrency: 'LKR',
  ratesConfigured: false,
  providerName: 'Unconfigured',
  updatedAt: null,
  ratesFromLkr: {},
};

const CurrencyContext = createContext<CurrencyContextValue>({
  config: DEFAULT_CONFIG,
  selectedCurrency: 'LKR',
  setSelectedCurrency: () => {},
  formatDisplayAmount: (amountLkr) => ({
    primary: formatLkr(amountLkr),
    estimateSubtext: null,
  }),
});

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<CurrencyDisplayConfig>(DEFAULT_CONFIG);
  const [selectedCurrency, setSelectedCurrency] = useState<DisplayCurrencyCode>('LKR');

  useEffect(() => {
    api
      .getCurrencyConfig()
      .then((res) => {
        setConfig(res);
        if (!res.ratesConfigured) {
          setSelectedCurrency('LKR');
        }
      })
      .catch(() => undefined);
  }, []);

  function formatDisplayAmount(amountLkr: number) {
    const lkrText = formatLkr(amountLkr);
    if (!config.ratesConfigured || selectedCurrency === 'LKR') {
      return { primary: lkrText, estimateSubtext: null };
    }
    const rate = config.ratesFromLkr[selectedCurrency];
    if (!rate || rate <= 0) {
      return { primary: lkrText, estimateSubtext: null };
    }
    const converted = (amountLkr * rate).toFixed(2);
    return {
      primary: `${selectedCurrency} ${converted}`,
      estimateSubtext: `Estimate (${lkrText} authoritative)`,
    };
  }

  return (
    <CurrencyContext.Provider
      value={{
        config,
        selectedCurrency: config.ratesConfigured ? selectedCurrency : 'LKR',
        setSelectedCurrency: (code) => {
          if (code === 'LKR' || config.ratesConfigured) {
            setSelectedCurrency(code);
          }
        },
        formatDisplayAmount,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  return useContext(CurrencyContext);
}
