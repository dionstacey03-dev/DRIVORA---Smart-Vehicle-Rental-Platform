export type ThemeMode = 'light' | 'dark';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface ThemeTransitionOrigin {
  x: number;
  y: number;
}

export const THEME_STORAGE_KEY = 'drivora_theme';

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function getSystemTheme(): ThemeMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function getInitialThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemePreference(stored)) {
      return stored;
    }
  } catch {
    // Ignore storage access failures in sandboxed contexts
  }
  return 'system';
}

export function resolveTheme(preference: ThemePreference, systemTheme?: ThemeMode): ThemeMode {
  if (preference === 'system') {
    return systemTheme ?? getSystemTheme();
  }
  return preference;
}

export function getInitialTheme(): ThemeMode {
  return resolveTheme(getInitialThemePreference());
}

export function persistThemePreference(preference: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Ignore storage access failures
  }
}

export function applyThemeToDom(preference: ThemePreference, systemTheme?: ThemeMode): ThemeMode {
  const resolved = resolveTheme(preference, systemTheme);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.style.colorScheme = resolved;
    root.dataset.themePreference = preference;
  }
  persistThemePreference(preference);
  return resolved;
}

export function applyTheme(theme: ThemePreference): ThemeMode {
  return applyThemeToDom(theme);
}

let transitionCleanupTimer: ReturnType<typeof setTimeout> | null = null;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Triggers a smooth theme transition using the View Transitions API when available
 * (radial reveal from toggle coordinates, or crossfade without origin), and falls back
 * to a synchronized temporary CSS transition class (`theme-transitioning`).
 */
export function runSmoothThemeTransition(
  updateDom: () => void,
  origin?: ThemeTransitionOrigin | null
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    updateDom();
    return;
  }

  if (prefersReducedMotion()) {
    updateDom();
    return;
  }

  const root = document.documentElement;
  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  };

  if (typeof docWithVT.startViewTransition === 'function') {
    try {
      if (origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)) {
        const maxRadius = Math.hypot(
          Math.max(origin.x, window.innerWidth - origin.x),
          Math.max(origin.y, window.innerHeight - origin.y)
        );
        root.style.setProperty('--theme-tx', `${Math.round(origin.x)}px`);
        root.style.setProperty('--theme-ty', `${Math.round(origin.y)}px`);
        root.style.setProperty('--theme-tr', `${Math.ceil(maxRadius)}px`);
        root.dataset.themeAnim = 'radial';
      } else {
        root.dataset.themeAnim = 'fade';
      }

      const vt = docWithVT.startViewTransition(() => {
        updateDom();
      });
      void vt.finished
        .catch(() => undefined)
        .finally(() => {
          delete root.dataset.themeAnim;
        });
      return;
    } catch {
      delete root.dataset.themeAnim;
    }
  }

  // Fallback synchronized CSS transition
  if (transitionCleanupTimer) {
    clearTimeout(transitionCleanupTimer);
  }
  root.classList.add('theme-transitioning');
  updateDom();
  transitionCleanupTimer = setTimeout(() => {
    root.classList.remove('theme-transitioning');
    transitionCleanupTimer = null;
  }, 400);
}
