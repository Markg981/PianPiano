/**
 * Registra il service worker (solo nella build di produzione) e avvisa quando una versione
 * nuova è pronta. Chi ascolta riceve la funzione che la attiva e ricarica la pagina.
 */
type Listener = (apply: (() => void) | null) => void;

let pending: (() => void) | null = null;
const listeners = new Set<Listener>();

export function onUpdateReady(fn: Listener): () => void {
  listeners.add(fn);
  fn(pending);
  return () => listeners.delete(fn);
}

function announce(worker: ServiceWorker): void {
  pending = () => worker.postMessage('aggiorna');
  listeners.forEach((fn) => fn(pending));
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const register = () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registration) => {
        // Una versione già scaricata che aspetta dalla visita precedente.
        if (registration.waiting && navigator.serviceWorker.controller) announce(registration.waiting);
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          worker?.addEventListener('statechange', () => {
            // «installed» con un controllore attivo: è un aggiornamento, non la prima installazione.
            if (worker.state === 'installed' && navigator.serviceWorker.controller) announce(worker);
          });
        });
      })
      .catch(() => {
        // Senza service worker l'app funziona lo stesso, solo non senza rete.
      });
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // La prima volta il controllore arriva senza che nessuno abbia chiesto un aggiornamento.
      if (reloaded || pending === null) return;
      reloaded = true;
      window.location.reload();
    });
  };
  // L'app parte dopo le traduzioni: a quel punto «load» può essere già passato.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
