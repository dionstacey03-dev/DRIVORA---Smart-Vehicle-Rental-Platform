import { api } from './api.ts';
import { getInitialTheme, type ThemeMode } from './theme.ts';

export type ClientErrorSource = 'react-error-boundary' | 'window-error' | 'unhandled-rejection';

interface NormalizedError {
  name: string;
  message: string;
  stack?: string;
}

const DEDUPE_WINDOW_MS = 10_000;
const MAX_REPORTS_PER_SESSION = 15;

const recentErrorFingerprints = new Map<string, number>();
let sessionReportCount = 0;
let globalHandlersInstalled = false;

function normalizeUnknownError(error: unknown): NormalizedError {
  if (error instanceof Error) {
    return {
      name: (error.name || 'Error').slice(0, 120),
      message: (error.message || 'Unexpected JavaScript error').slice(0, 1000),
      stack: error.stack ? error.stack.slice(0, 8000) : undefined,
    };
  }

  if (typeof error === 'string') {
    return {
      name: 'Error',
      message: (error || 'Unexpected JavaScript error').slice(0, 1000),
    };
  }

  if (error && typeof error === 'object') {
    const maybeErr = error as { name?: unknown; message?: unknown; stack?: unknown };
    return {
      name: typeof maybeErr.name === 'string' && maybeErr.name.trim() ? maybeErr.name.slice(0, 120) : 'Error',
      message:
        typeof maybeErr.message === 'string' && maybeErr.message.trim()
          ? maybeErr.message.slice(0, 1000)
          : 'Unexpected non-Error exception thrown',
      stack: typeof maybeErr.stack === 'string' ? maybeErr.stack.slice(0, 8000) : undefined,
    };
  }

  return {
    name: 'Error',
    message: 'Unexpected JavaScript error',
  };
}

function getSafeLocationUrl(): { url?: string; route?: string } {
  if (typeof window === 'undefined') return {};
  try {
    const { origin, pathname } = window.location;
    return {
      url: `${origin}${pathname}`.slice(0, 2000),
      route: pathname.slice(0, 500),
    };
  } catch {
    return {};
  }
}

export function getActiveThemeMode(): ThemeMode {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')) {
    return 'dark';
  }
  return getInitialTheme();
}

export async function reportClientError(params: {
  source: ClientErrorSource;
  error: unknown;
  componentStack?: string | null;
}): Promise<{ logged: boolean; eventId?: string } | null> {
  if (sessionReportCount >= MAX_REPORTS_PER_SESSION) {
    return null;
  }

  const normalized = normalizeUnknownError(params.error);

  // Guard against reporting failures originating from the error logging call itself
  if (normalized.message.includes('/api/logs/client-error')) {
    return null;
  }

  const fingerprint = `${params.source}:${normalized.name}:${normalized.message}`;
  const now = Date.now();
  const lastSeen = recentErrorFingerprints.get(fingerprint);
  if (lastSeen && now - lastSeen < DEDUPE_WINDOW_MS) {
    return null;
  }

  recentErrorFingerprints.set(fingerprint, now);
  sessionReportCount += 1;

  const { url, route } = getSafeLocationUrl();
  const viewport =
    typeof window !== 'undefined'
      ? {
          width: Math.max(0, Math.round(window.innerWidth || 0)),
          height: Math.max(0, Math.round(window.innerHeight || 0)),
        }
      : undefined;

  return api.reportClientError({
    source: params.source,
    name: normalized.name,
    message: normalized.message,
    stack: normalized.stack,
    componentStack: params.componentStack ? params.componentStack.slice(0, 8000) : undefined,
    url,
    route,
    theme: getActiveThemeMode(),
    viewport,
    timestamp: new Date(now).toISOString(),
  });
}

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (event) => {
    const err =
      event.error ??
      new Error(event.message || 'Uncaught window error');
    void reportClientError({
      source: 'window-error',
      error: err,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    void reportClientError({
      source: 'unhandled-rejection',
      error: event.reason ?? new Error('Unhandled promise rejection'),
    });
  });
}
