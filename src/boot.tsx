import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { AppProvider } from './ui/state';
import { registerServiceWorker } from './pwa';
import { tr } from './i18n';

/** Il resto dell'app: si carica dopo le traduzioni, così ogni testo nasce già nella lingua scelta. */
registerServiceWorker();
document
  .querySelector('meta[name="description"]')
  ?.setAttribute('content', tr('PianPiano: imparare tastiera e pianoforte con la tua tastiera o il tuo pianoforte, col cavo o con il microfono. Lezioni, brani, allenamento e un viaggio a tappe per i bambini. I dati restano su questo dispositivo.'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
