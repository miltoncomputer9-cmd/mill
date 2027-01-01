import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for offline shell caching and PWA updates
if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError(error) {
      console.warn('SW registration skipped:', error);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
