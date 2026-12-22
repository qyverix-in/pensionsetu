import { ApiError } from '@/lib/api';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import '@fontsource/noto-sans-telugu/400.css';
import '@fontsource/noto-sans-telugu/600.css';
import '@fontsource/noto-sans-telugu/700.css';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/600.css';
import '@fontsource/noto-sans-devanagari/700.css';
import './i18n';
import './lib/installPrompt';
import './index.css';
import { App } from './App';
import { AuthProvider } from './contexts/AuthContext';
import { AccessibilityProvider } from './contexts/AccessibilityContext';
import { NetworkProvider } from './contexts/NetworkContext';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Run even without a network: the API layer answers the citizen's own screens from the
      // encrypted copy on this device, so pages open offline instead of waiting forever.
      networkMode: 'always',
      retry: (count, err) => count < 1 && !(err instanceof ApiError && err.isNetworkError),
      staleTime: 15_000,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AccessibilityProvider>
          <NetworkProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </NetworkProvider>
        </AccessibilityProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
