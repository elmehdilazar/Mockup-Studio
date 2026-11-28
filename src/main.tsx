import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __MOCKUP_STUDIO_MOUNTED__?: boolean;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element #root was not found in index.html.');
}

createRoot(rootElement).render(
  <AppErrorBoundary scopeLabel="Mockup Studio">
    <App />
  </AppErrorBoundary>
);

window.__MOCKUP_STUDIO_MOUNTED__ = true;
const bootOverlay = document.getElementById('boot-recovery-overlay');
if (bootOverlay) {
  bootOverlay.remove();
}
