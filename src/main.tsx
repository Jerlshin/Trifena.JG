import { watchForMissingCode } from '@core/recovery';
import { keepCurrent } from '@core/recovery/renewal';
import { applyRememberedTheme } from '@core/theme/boot';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/index.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

watchForMissingCode();
keepCurrent();
// The way back from the note in `index.html`. The address should not keep it.
if (location.search === '?fresh') history.replaceState(history.state, '', location.pathname);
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
