import { watchForMissingCode } from '@core/recovery';
import { applyRememberedTheme } from '@core/theme/boot';
import { whenIdle } from '@core/ui/idle';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/index.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

watchForMissingCode();
if ('caches' in window) {
  // Earlier releases could keep an error page under the name of a script. Nothing in it is needed.
  whenIdle(() => void caches.delete('enabled-code').catch(() => {}));
}
applyRememberedTheme();

const Entry =
  import.meta.env.DEV && location.pathname === '/design'
    ? lazy(() => import('./app/Workbench'))
    : App;

createRoot(rootEl).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Entry />
    </Suspense>
  </StrictMode>,
);
