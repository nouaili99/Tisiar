import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SettingsProvider } from './context/SettingsContext.tsx';
import './index.css';

// Ensure service worker is immediately active for instant native PWA installability
registerSW({ immediate: true });

// Early capture for PWA install prompt so it is never missed
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as unknown as { __deferredPWAInstallPrompt?: Event }).__deferredPWAInstallPrompt = e;
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <SettingsProvider>
      <App />
    </SettingsProvider>
  </ErrorBoundary>
);
