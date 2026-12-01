// Client entrypoint. Mounts the app shell and registers the PWA service worker
// in production builds only (the SW caches the shell; dev keeps Vite HMR clean).
import { render } from 'preact';
import App from './App';
// Self-hosted fonts (bundled + hashed by Vite) so the CSP can stay 'self'-only: no third-party font hosts.
import './fonts';
import './tokens.css';
import './screens/kid/kid.css';
import './ui/v2.css';

const root = document.getElementById('app');
if (!root) throw new Error('#app mount point is missing from index.html');

render(<App />, root);

const env = (import.meta as unknown as { env?: { PROD?: boolean } }).env;

if (env?.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      // A failed SW registration must never block the app.
      console.warn('[pwa] service worker registration failed', err);
    });
  });
}
