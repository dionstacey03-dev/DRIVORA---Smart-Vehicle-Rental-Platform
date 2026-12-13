import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  applyThemeToDom,
  getInitialThemePreference,
  getSystemTheme,
  isThemePreference,
  resolveTheme,
  runSmoothThemeTransition,
} from '../src/lib/theme.ts';

function createMockWindow(options: {
  stored?: string | null;
  prefersDark?: boolean;
  prefersReducedMotion?: boolean;
} = {}) {
  const storage = new Map<string, string>();
  if (options.stored !== undefined && options.stored !== null) {
    storage.set(THEME_STORAGE_KEY, options.stored);
  }

  return {
    innerWidth: 1280,
    innerHeight: 800,
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storage.set(k, v);
      },
    },
    matchMedia: (query: string) => ({
      matches:
        query === '(prefers-color-scheme: dark)'
          ? Boolean(options.prefersDark)
          : query === '(prefers-reduced-motion: reduce)'
            ? Boolean(options.prefersReducedMotion)
            : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
    _storage: storage,
  };
}

function createMockDocument(withViewTransition = false) {
  const classSet = new Set<string>();
  const styleProps = new Map<string, string>();
  const style = {
    colorScheme: '',
    setProperty: (k: string, v: string) => {
      styleProps.set(k, v);
    },
  };
  const dataset: Record<string, string> = {};

  const doc: {
    documentElement: {
      classList: {
        toggle: (name: string, force?: boolean) => void;
        add: (name: string) => void;
        remove: (name: string) => void;
        contains: (name: string) => boolean;
      };
      style: { colorScheme: string; setProperty: (k: string, v: string) => void };
      dataset: Record<string, string>;
    };
    _classSet: Set<string>;
    _styleProps: Map<string, string>;
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  } = {
    documentElement: {
      classList: {
        toggle: (name: string, force?: boolean) => {
          if (force === undefined) {
            if (classSet.has(name)) classSet.delete(name);
            else classSet.add(name);
          } else if (force) {
            classSet.add(name);
          } else {
            classSet.delete(name);
          }
        },
        add: (name: string) => classSet.add(name),
        remove: (name: string) => classSet.delete(name),
        contains: (name: string) => classSet.has(name),
      },
      style,
      dataset,
    },
    _classSet: classSet,
    _styleProps: styleProps,
  };

  if (withViewTransition) {
    doc.startViewTransition = (cb: () => void) => {
      cb();
      return { finished: Promise.resolve() };
    };
  }

  return doc;
}

describe('Theme preference & smooth transition utilities', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;

  beforeEach(() => {
    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { document?: unknown }).document;
  });

  afterEach(() => {
    if (origWindow !== undefined) globalThis.window = origWindow;
    else delete (globalThis as { window?: unknown }).window;

    if (origDocument !== undefined) globalThis.document = origDocument;
    else delete (globalThis as { document?: unknown }).document;
  });

  it('defaults to system preference when no saved theme exists', () => {
    (globalThis as { window?: unknown }).window = createMockWindow({ stored: null, prefersDark: true });
    assert.equal(getInitialThemePreference(), 'system');
    assert.equal(getSystemTheme(), 'dark');
    assert.equal(resolveTheme('system'), 'dark');
  });

  it('recognizes explicit light, dark, and system preferences and resolves accurately', () => {
    assert.equal(isThemePreference('system'), true);
    assert.equal(isThemePreference('light'), true);
    assert.equal(isThemePreference('dark'), true);
    assert.equal(isThemePreference('sepia'), false);

    (globalThis as { window?: unknown }).window = createMockWindow({ stored: 'system', prefersDark: false });
    assert.equal(getInitialThemePreference(), 'system');
    assert.equal(resolveTheme('system', 'dark'), 'dark');
    assert.equal(resolveTheme('light', 'dark'), 'light');
    assert.equal(resolveTheme('dark', 'light'), 'dark');
  });

  it('persists preference and applies dark class & colorScheme to documentElement', () => {
    const win = createMockWindow({ prefersDark: true });
    const doc = createMockDocument(false);
    (globalThis as { window?: unknown }).window = win;
    (globalThis as { document?: unknown }).document = doc;

    const resolved = applyThemeToDom('system');
    assert.equal(resolved, 'dark');
    assert.equal(win._storage.get(THEME_STORAGE_KEY), 'system');
    assert.equal(doc._classSet.has('dark'), true);
    assert.equal(doc.documentElement.style.colorScheme, 'dark');
    assert.equal(doc.documentElement.dataset.themePreference, 'system');

    const resolvedLight = applyThemeToDom('light');
    assert.equal(resolvedLight, 'light');
    assert.equal(doc._classSet.has('dark'), false);
    assert.equal(doc.documentElement.style.colorScheme, 'light');
  });

  it('uses View Transitions API with radial coordinates when available and respects reduced motion', async () => {
    const win = createMockWindow({ prefersReducedMotion: false });
    const doc = createMockDocument(true);
    (globalThis as { window?: unknown }).window = win;
    (globalThis as { document?: unknown }).document = doc;

    let ran = false;
    runSmoothThemeTransition(
      () => {
        ran = true;
      },
      { x: 1000, y: 36 }
    );
    assert.equal(ran, true);
    assert.equal((doc.documentElement as { dataset: Record<string, string> }).dataset.themeAnim, 'radial');
    assert.equal(doc._styleProps.get('--theme-tx'), '1000px');
    assert.equal(doc._styleProps.get('--theme-ty'), '36px');
    await Promise.resolve();

    // Reduced motion skips animation classes/attributes cleanly
    (globalThis as { window?: unknown }).window = createMockWindow({ prefersReducedMotion: true });
    const docReduced = createMockDocument(true);
    (globalThis as { document?: unknown }).document = docReduced;
    let ranReduced = false;
    runSmoothThemeTransition(
      () => {
        ranReduced = true;
      },
      { x: 100, y: 20 }
    );
    assert.equal(ranReduced, true);
    assert.equal((docReduced.documentElement as { dataset: Record<string, string> }).dataset.themeAnim, undefined);
  });

  it('activates theme-transitioning CSS fallback when View Transitions API is absent', () => {
    const win = createMockWindow({ prefersReducedMotion: false });
    const doc = createMockDocument(false);
    (globalThis as { window?: unknown }).window = win;
    (globalThis as { document?: unknown }).document = doc;

    let updated = false;
    runSmoothThemeTransition(() => {
      updated = true;
    });

    assert.equal(updated, true);
    assert.equal(doc._classSet.has('theme-transitioning'), true);
  });
});
