import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  applyThemeToDom,
  getInitialThemePreference,
  getSystemTheme,
  resolveTheme,
  runSmoothThemeTransition,
  type ThemeMode,
  type ThemePreference,
  type ThemeTransitionOrigin,
} from './theme.ts';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ThemeMode;
  systemTheme: ThemeMode;
  setThemePreference: (next: ThemePreference, origin?: ThemeTransitionOrigin | null) => void;
  toggleTheme: (origin?: ThemeTransitionOrigin | null) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  resolvedTheme: 'light',
  systemTheme: 'light',
  setThemePreference: () => {},
  toggleTheme: () => {},
});

export function getThemeTransitionOriginFromElement(el: EventTarget | null | undefined): ThemeTransitionOrigin | null {
  if (!el || typeof (el as HTMLElement).getBoundingClientRect !== 'function') {
    return null;
  }
  const rect = (el as HTMLElement).getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => getInitialThemePreference());
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(() => getSystemTheme());

  const resolvedTheme = resolveTheme(preference, systemTheme);

  // Ensure initial DOM alignment on mount & preference sync
  useEffect(() => {
    applyThemeToDom(preference, systemTheme);
  }, [preference, systemTheme]);

  // Subscribe to OS color scheme changes so 'system' preference updates live
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const handleChange = (event?: MediaQueryListEvent) => {
      const nextSys: ThemeMode = (event ? event.matches : mq.matches) ? 'dark' : 'light';
      if (preference === 'system') {
        runSmoothThemeTransition(() => {
          flushSync(() => {
            setSystemTheme(nextSys);
          });
          applyThemeToDom('system', nextSys);
        }, null);
      } else {
        setSystemTheme(nextSys);
      }
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }

    // Legacy Safari fallback
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, [preference]);

  function setThemePreference(next: ThemePreference, origin?: ThemeTransitionOrigin | null) {
    const nextResolved = resolveTheme(next, systemTheme);
    if (nextResolved === resolvedTheme) {
      setPreferenceState(next);
      applyThemeToDom(next, systemTheme);
      return;
    }

    runSmoothThemeTransition(() => {
      flushSync(() => {
        setPreferenceState(next);
      });
      applyThemeToDom(next, systemTheme);
    }, origin);
  }

  function toggleTheme(origin?: ThemeTransitionOrigin | null) {
    const nextPref: ThemePreference = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemePreference(nextPref, origin);
  }

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        systemTheme,
        setThemePreference,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
