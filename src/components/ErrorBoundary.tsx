import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, RefreshCw } from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { getActiveThemeMode, reportClientError } from '../lib/clientErrorReporter.ts';

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  eventId: string | null;
  reporting: boolean;
}

/**
 * Global React Error Boundary capturing uncaught render & lifecycle crashes,
 * reporting them to POST /api/logs/client-error, and presenting a calm dual-theme recovery UI.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  private isComponentMounted = false;

  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    eventId: null,
    reporting: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.',
      reporting: true,
    };
  }

  public componentDidMount(): void {
    this.isComponentMounted = true;
  }

  public componentWillUnmount(): void {
    this.isComponentMounted = false;
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    void reportClientError({
      source: 'react-error-boundary',
      error,
      componentStack: errorInfo.componentStack,
    }).then((result) => {
      if (!this.isComponentMounted) return;
      this.setState({
        eventId: result?.eventId ?? null,
        reporting: false,
      });
    });
  }

  private handleReset = (): void => {
    this.props.onReset?.();
    this.setState({
      hasError: false,
      errorMessage: '',
      eventId: null,
      reporting: false,
    });
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const theme = getActiveThemeMode();

    return (
      <div
        role="alert"
        aria-live="assertive"
        className="min-h-screen bg-[#F8F8F6] text-[#111315] dark:bg-[#0D1012] dark:text-[#F3F4F2] flex flex-col justify-between px-4 py-8 sm:px-6 transition-colors duration-200"
      >
        <header className="max-w-3xl w-full mx-auto flex items-center justify-between">
          <BrandLogo theme={theme} size="md" />
          <span className="text-xs font-medium tracking-wide uppercase text-[#666C73] dark:text-[#9CA3AF]">
            Recovery Mode
          </span>
        </header>

        <main className="max-w-xl w-full mx-auto my-12">
          <div className="rounded-2xl border border-[#E5E4DE] dark:border-[#242B30] bg-white dark:bg-[#15191C] p-6 sm:p-8 shadow-sm">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#FEF2F2] dark:bg-[#2B1719] text-[#B91C1C] dark:text-[#F87171] mb-5">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111315] dark:text-[#F3F4F2]">
              Something interrupted your journey
            </h1>

            <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#4E545C] dark:text-[#A3ABB4]">
              We encountered an unexpected display issue on this page. Our engineering team has been notified automatically so we can resolve it promptly.
            </p>

            {(this.state.reporting || this.state.eventId) && (
              <div className="mt-5 rounded-xl border border-[#E5E4DE] dark:border-[#242B30] bg-[#F8F8F6] dark:bg-[#0D1012] px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#666C73] dark:text-[#9CA3AF]">
                  Incident reference
                </span>
                <span className="font-mono text-xs text-[#111315] dark:text-[#F3F4F2] truncate">
                  {this.state.reporting ? 'Logging diagnostic report…' : this.state.eventId}
                </span>
              </div>
            )}

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0F5E4D] hover:bg-[#0B4A3C] dark:bg-[#147A64] dark:hover:bg-[#189177] px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Try Again</span>
              </button>

              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#D4D3CC] dark:border-[#2D353C] bg-white dark:bg-[#1A1F23] hover:bg-[#F2F1EC] dark:hover:bg-[#22282D] px-5 py-2.5 text-sm font-semibold text-[#111315] dark:text-[#F3F4F2] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Reload Page</span>
              </button>
            </div>
          </div>
        </main>

        <footer className="max-w-3xl w-full mx-auto text-center sm:text-left">
          <p className="text-xs text-[#666C73] dark:text-[#9CA3AF]">
            DRIVORA Smart Mobility · Reservations &amp; account sessions remain preserved safely on the server.
          </p>
        </footer>
      </div>
    );
  }
}
