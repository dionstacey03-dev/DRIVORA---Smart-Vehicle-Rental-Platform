import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { installGlobalErrorHandlers } from './lib/clientErrorReporter.ts';
import { LanguageProvider } from './lib/i18n.tsx';
import { CurrencyProvider } from './lib/currency.tsx';
import { ThemeProvider } from './lib/themeContext.tsx';
import './index.css';

installGlobalErrorHandlers();

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <CurrencyProvider>
          <App />
        </CurrencyProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>
);
